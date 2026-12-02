import asyncio, json, logging, time, uuid, os
from contextlib import asynccontextmanager
from typing import Literal
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from .db import Base,engine,DB,User,Account,Simulation,Transaction,Prediction,Alert,Investigation,Audit,ModelVersion
from .detection import Detector,RULES
from .simulator import PROFILES,generate
import networkx as nx

log=logging.getLogger('fraudwatch')
detector=None
tasks={}; subscribers={}; locks={}
class RuleConfig(BaseModel):
    id:str=Field(max_length=40)
    name:str=Field(max_length=120)
    feature:int=Field(ge=0,le=5)
    threshold:float=Field(ge=0,le=100)
    severity:Literal['HIGH','WARNING']
    enabled:bool=True
class Config(BaseModel):
    mode:Literal['normal','mixed','fraud','custom']='mixed'
    speed:Literal[1,5,10,25,50,100]=5
    duration:Literal[0,30,60,300,600]=0
    fraud:float=Field(default=18,ge=0,le=100)
    drift:bool=False
    weights:list[float]=Field(default_factory=lambda:[1]*6,min_length=6,max_length=6)
    rules:list[RuleConfig]=Field(default_factory=lambda:[RuleConfig(**r) for r in RULES],max_length=20)
    @model_validator(mode='after')
    def valid_weights(self):
        if any(x<0 or x>10 for x in self.weights) or sum(self.weights)<=0:raise ValueError('Scenario weights must be 0..10, with positive total')
        return self
class Decision(BaseModel):
    action:Literal['fraud','legitimate','escalated','note']
    note:str=Field(default='',max_length=2000)
class Control(BaseModel):
    action:Literal['start','pause','resume','stop']

@asynccontextmanager
async def lifespan(app):
    global detector
    detector=Detector();Base.metadata.create_all(engine)
    with DB.begin() as db:
        for p in PROFILES:
            if not db.get(User,p['id']):db.add(User(id=p['id'],profile=p))
        db.flush()
        for p in PROFILES:
            if not db.get(Account,p['account']):db.add(Account(id=p['account'],user_id=p['id']))
        if not db.get(ModelVersion,detector.card['version']):db.add(ModelVersion(id=detector.card['version'],metrics=detector.card,artifact_path='ml/artifacts/model.joblib'))
        for s in db.scalars(select(Simulation).where(Simulation.status=='running')):s.status='paused'
    yield
    for task in tasks.values():task.cancel()
    await asyncio.gather(*tasks.values(),return_exceptions=True)
app=FastAPI(title='Fraudwatch Research API',lifespan=lifespan)
app.add_middleware(CORSMiddleware,allow_origins=os.getenv('CORS_ORIGINS','http://localhost:3000').split(','),allow_methods=['GET','POST'],allow_headers=['Content-Type'])

def session_data(s):return dict(id=s.id,started=s.started_at,elapsed=s.elapsed,status=s.status,config=s.configuration)
def get_session(db,sid):
    s=db.get(Simulation,sid)
    if not s:raise HTTPException(404,'Simulation not found')
    return s

@app.get('/health')
def health():return {'status':'ok','model':detector.card['version'],'synthetic_only':True}
@app.get('/model')
def model_card():return detector.card
@app.post('/simulations')
def create(config:Config):
    with DB.begin() as db:
        s=Simulation(id='SIM-'+str(uuid.uuid4()),configuration=config.model_dump(),started_at=time.time()*1000,elapsed=0,status='ready');db.add(s);db.flush();return session_data(s)
@app.get('/simulations')
def sessions():
    with DB() as db:return [session_data(s) for s in db.scalars(select(Simulation).order_by(Simulation.started_at.desc()))]
@app.get('/simulations/{sid}')
def details(sid:str,offset:int=0,limit:int=500):
    with DB() as db:
        s=get_session(db,sid);rows=db.scalars(select(Transaction).where(Transaction.simulation_id==sid).order_by(Transaction.timestamp.desc()).offset(max(0,offset)).limit(min(1000,max(1,limit))))
        audit=db.execute(select(Audit,Alert).join(Investigation,Audit.investigation_id==Investigation.id).join(Alert,Investigation.alert_id==Alert.id).join(Transaction,Alert.transaction_id==Transaction.id).where(Transaction.simulation_id==sid)).all()
        return {**session_data(s),'transactions':[t.payload for t in rows],'audit':[dict(id=a.id,tx=alert.transaction_id,action=a.action,time=a.timestamp,details=a.details) for a,alert in audit]}

@app.post('/simulations/{sid}/config')
async def configure(sid:str,config:Config):
    async with locks.setdefault(sid,asyncio.Lock()):
        with DB.begin() as db:
            s=get_session(db,sid)
            if s.status=='running':raise HTTPException(409,'Pause before changing configuration')
            s.configuration=config.model_dump();return session_data(s)

def process_event(db,sid,event,rules=None):
    # Primary key and per-session producer lock provide idempotence.
    existing=db.get(Transaction,event['id'])
    if existing:return existing.payload
    prediction=detector.predict(event['features'],rules=rules,timestamp=event['time'])
    payload={**event,**prediction,'simulationId':sid}
    db.add(Transaction(id=event['id'],simulation_id=sid,user_id=event['userId'],account_id=event['account'],recipient_id=event['recipient'],timestamp=event['time'],amount=event['amount'],ground_truth=event['truth'],fraud_scenario=event['scenario'],payload=payload));db.flush()
    db.add(Prediction(transaction_id=event['id'],model_version=prediction['model_version'],fraud_probability=prediction['probability'],anomaly_score=prediction['anomaly'],risk_score=prediction['risk'],decision=prediction['decision'],explanation=prediction['shap']))
    if prediction['risk']>=30:db.add(Alert(id='ALT-'+str(uuid.uuid4()),transaction_id=event['id'],severity='CRITICAL' if prediction['risk']>=80 else 'HIGH' if prediction['risk']>=60 else 'WARNING',triggered_rules=prediction['rules']))
    return payload

def produce(sid):
    with DB.begin() as db:
        s=get_session(db,sid)
        if s.status!='running':return None
        now=time.time()*1000
        history=[t.payload for t in db.scalars(select(Transaction).where(Transaction.simulation_id==sid,Transaction.timestamp>now-300000))]
        batch=[]
        for i in range(s.configuration['speed']):
            event=generate(s.configuration,history,now+i/s.configuration['speed'],s.elapsed)
            payload=process_event(db,sid,event,s.configuration.get('rules'));batch.append(payload);history.append(payload)
        s.elapsed+=1
        if s.configuration['duration'] and s.elapsed>=s.configuration['duration']:s.status='stopped'
        return {'type':'batch','session':session_data(s),'transactions':batch}

async def broadcast(sid,event):
    for ws in list(subscribers.get(sid,set())):
        try:await asyncio.wait_for(ws.send_json(event),timeout=2)
        except Exception:subscribers.get(sid,set()).discard(ws)
async def run(sid):
    try:
        while True:
            started=time.monotonic()
            async with locks.setdefault(sid,asyncio.Lock()):event=await asyncio.to_thread(produce,sid)
            if not event:break
            await broadcast(sid,event)
            if event['session']['status']!='running':break
            await asyncio.sleep(max(0,1-(time.monotonic()-started)))
    except asyncio.CancelledError:raise
    except Exception:
        log.exception('Simulation %s failed',sid)
        with DB.begin() as db:get_session(db,sid).status='paused'
        await broadcast(sid,{'type':'error','message':'Processing failed; simulation paused. Inspect server logs.'})

@app.post('/simulations/{sid}/control')
async def control(sid:str,command:Control):
    async with locks.setdefault(sid,asyncio.Lock()):
        with DB.begin() as db:
            s=get_session(db,sid)
            allowed={'start':['ready'],'resume':['paused'],'pause':['running'],'stop':['ready','running','paused']}
            if s.status not in allowed[command.action]:raise HTTPException(409,'Invalid state transition')
            s.status={'start':'running','resume':'running','pause':'paused','stop':'stopped'}[command.action];result=session_data(s)
        if result['status']=='running':
            previous=tasks.get(sid)
            if previous and not previous.done():previous.cancel();await asyncio.gather(previous,return_exceptions=True)
            tasks[sid]=asyncio.create_task(run(sid))
    await broadcast(sid,{'type':'state','session':result});return result

@app.websocket('/ws/{sid}')
async def stream(ws:WebSocket,sid:str):
    # Local development API: reject cross-origin websocket requests.
    origins=os.getenv('CORS_ORIGINS','http://localhost:3000').split(',')
    if ws.headers.get('origin') and ws.headers['origin'] not in origins:await ws.close(code=1008);return
    with DB() as db:
        if not db.get(Simulation,sid):await ws.close(code=1008);return
    await ws.accept();subscribers.setdefault(sid,set()).add(ws)
    try:
        while True:await ws.receive_text()
    except WebSocketDisconnect:pass
    finally:subscribers.get(sid,set()).discard(ws)

@app.post('/transactions/{tid}/investigate')
def investigate(tid:str,decision:Decision):
    with DB.begin() as db:
        t=db.get(Transaction,tid)
        if not t:raise HTTPException(404,'Transaction not found')
        alert=db.scalar(select(Alert).where(Alert.transaction_id==tid))
        if not alert:raise HTTPException(409,'Transaction has no alert')
        investigation=db.scalar(select(Investigation).where(Investigation.alert_id==alert.id))
        now=time.time()*1000
        if not investigation:investigation=Investigation(id=str(uuid.uuid4()),alert_id=alert.id,notes=[],updated_at=now);db.add(investigation);db.flush()
        if decision.action=='note':
            if not decision.note.strip():raise HTTPException(422,'Note cannot be empty')
            investigation.notes=[*investigation.notes,dict(text=decision.note.strip(),time=now)]
        else:investigation.analyst_decision=decision.action;alert.status='reviewed'
        investigation.updated_at=now
        db.add(Audit(id=str(uuid.uuid4()),investigation_id=investigation.id,action=decision.action,timestamp=now,details=decision.note))
        t.payload={**t.payload,'notes':investigation.notes,**({'analyst':investigation.analyst_decision} if investigation.analyst_decision else {})}
        return t.payload
@app.get('/simulations/{sid}/network')
def network(sid:str):
    graph=nx.DiGraph()
    with DB() as db:
        get_session(db,sid)
        for t in db.scalars(select(Transaction).where(Transaction.simulation_id==sid)):
            if t.payload['type']!='Перевод':continue
            old=graph.get_edge_data(t.account_id,t.recipient_id,default={'weight':0,'amount':0})
            graph.add_edge(t.account_id,t.recipient_id,weight=old['weight']+1,amount=old['amount']+t.amount)
    communities=list(nx.weakly_connected_components(graph))
    return {'nodes':[{'id':n,'degree':graph.degree(n)} for n in graph.nodes], 'edges':[{'source':a,'target':b,**d} for a,b,d in graph.edges(data=True)],'density':nx.density(graph),'components':[sorted(c) for c in communities],'cycles':list(nx.simple_cycles(graph,length_bound=4))[:100]}

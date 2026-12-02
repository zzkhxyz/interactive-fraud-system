import os,tempfile,random,time
from pathlib import Path
os.environ['DATABASE_URL']='sqlite:///'+str(Path(tempfile.mkdtemp())/'test.db')
from fastapi.testclient import TestClient
from sqlalchemy import select,func
from backend.main import app,process_event
from backend.db import DB,Transaction,Prediction,Alert,Investigation,Audit
from backend.simulator import generate
from backend.detection import Detector

def test_detection_has_no_ground_truth_input():
    d=Detector();features=[1,2,0,0,0,0]
    assert d.predict(features)['probability']<.5
    assert d.predict([18,25,1,1,1,1])['probability']>.9

def test_complete_pipeline_idempotence_and_investigation():
    with TestClient(app) as client:
        assert client.get('/health').status_code==200
        config={'mode':'fraud','speed':1,'fraud':100,'duration':30}
        response=client.post('/simulations',json=config);assert response.status_code==200
        sid=response.json()['id']
        event=generate({**config,'weights':[1]*6},[],time.time()*1000,0,random.Random(42))
        event['features']=[18,25,1,1,1,1]
        event['type']='Перевод'
        with DB.begin() as db:
            first=process_event(db,sid,event)
            duplicate=process_event(db,sid,event)
            assert first==duplicate
        with DB() as db:
            assert db.scalar(select(func.count()).select_from(Transaction))==1
            assert db.scalar(select(func.count()).select_from(Prediction))==1
            assert db.scalar(select(func.count()).select_from(Alert))==1
        tx=client.get('/simulations/'+sid).json()['transactions'][0]
        assert tx['risk']>=80
        response=client.post('/transactions/'+tx['id']+'/investigate',json={'action':'legitimate'})
        assert response.status_code==200
        response=client.post('/transactions/'+tx['id']+'/investigate',json={'action':'note','note':'Checked synthetic case'})
        assert len(response.json()['notes'])==1
        with DB() as db:
            stored=db.get(Transaction,tx['id']);assert stored.ground_truth is True
            assert db.scalar(select(func.count()).select_from(Audit))==2
        graph=client.get('/simulations/'+sid+'/network').json();assert len(graph['edges'])==1

def test_config_validation_and_state_transitions():
    with TestClient(app) as client:
        assert client.post('/simulations',json={'speed':10000}).status_code==422
        assert client.post('/simulations',json={'weights':[0]*6}).status_code==422
        sid=client.post('/simulations',json={}).json()['id']
        assert client.post(f'/simulations/{sid}/control',json={'action':'pause'}).status_code==409
        assert client.post(f'/simulations/{sid}/control',json={'action':'stop'}).status_code==200
        assert client.post(f'/simulations/{sid}/control',json={'action':'start'}).status_code==409

def test_websocket_receives_persisted_processed_transaction():
    with TestClient(app) as client:
        sid=client.post('/simulations',json={'speed':1}).json()['id']
        with client.websocket_connect('/ws/'+sid) as ws:
            assert client.post(f'/simulations/{sid}/control',json={'action':'start'}).status_code==200
            data=ws.receive_json()
            if data['type']=='state':data=ws.receive_json()
            assert data['type']=='batch'
            tid=data['transactions'][0]['id']
            assert 'shap' in data['transactions'][0]
            assert client.post(f'/simulations/{sid}/control',json={'action':'pause'}).status_code==200
            with DB() as db:assert db.get(Transaction,tid) is not None

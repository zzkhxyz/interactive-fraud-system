"""Profile-based event generator. Ground truth is kept outside detection features."""
import math, random, uuid
from datetime import datetime, timezone
CITIES=['Алматы','Астана','Лондон','Берлин','Сингапур','Торонто']
SCENARIOS=['Всплеск активности','Аномальная сумма','Географическая аномалия','Смена поведения','Захват аккаунта','Сеть переводов']
PROFILES=[dict(id=f'USR-{1000+i}',account=f'ACC-{2000+i}',city=CITIES[i%6],typical=[65,180,42,390,95,28][i%6],kind=['regular','high_spending','low_activity','frequent','new','inactive'][i%6],device=f'DEV-{300+i}',registered=f'202{3+i%3}-01-12',preferred_start=(1000+i)%12,age_group=['18-24','25-34','35-44','45-54'][i%4],frequency=[2,3,1,8,2,1][i%6]) for i in range(48)]

def generate(config,history,now,elapsed,rng=random):
    truth=rng.random()<config['fraud']/100
    weights=config.get('weights',[1]*6) if config['mode']=='custom' else [1]*6
    scenario=rng.choices(range(6),weights=weights)[0] if truth else -1
    pool=PROFILES[:2] if scenario==0 else PROFILES[2:8] if scenario==5 else PROFILES
    user=rng.choice(pool)
    recent=sum(t['userId']==user['id'] and now-300000<t['time']<now for t in history)
    ratio=math.exp(rng.gauss(0,.5));geo=int(rng.random()<.07);device=int(rng.random()<.08);merchant=int(rng.random()<.1)
    hour=int((datetime.fromtimestamp(now/1000,timezone.utc).hour-user['preferred_start']+24)%24>19)
    if scenario==1:ratio*=rng.uniform(4,18)
    if scenario==2:geo=1;ratio*=rng.uniform(1,3)
    if scenario==3:device=1;merchant=1;ratio*=rng.uniform(2,7)
    if scenario==4:geo=1;device=1;ratio*=rng.uniform(2,9)
    if scenario==5:merchant=1;ratio*=rng.uniform(1,4)
    if not truth and rng.random()<.035:ratio*=rng.uniform(3,9);device=int(rng.random()<.4)
    if config.get('drift') and not truth:ratio*=1+min(elapsed/300,2)
    recipient=PROFILES[2+(int(user['id'][4:])-1001)%6] if scenario==5 else rng.choice([p for p in PROFILES if p['id']!=user['id']])
    return dict(id='TX-'+str(uuid.uuid4()),userId=user['id'],account=user['account'],recipient=recipient['account'],amount=round(user['typical']*ratio,2),currency='USD',time=now,merchant=f'MRC-{rng.randint(100,179)}',category='Digital services' if merchant else rng.choice(['Retail','Travel','Groceries','Dining']),type='Перевод' if scenario==5 else rng.choice(['Покупка','Перевод','Онлайн-оплата']),city=rng.choice([c for c in CITIES if c!=user['city']]) if geo else user['city'],device='DEV-NEW-'+str(rng.randint(0,999)) if device else user['device'],channel='Web' if device else 'Mobile',features=[ratio,recent,geo,device,hour,merchant],truth=truth,scenario=SCENARIOS[scenario] if scenario>=0 else 'Обычная операция',notes=[])

"""Detection API deliberately accepts ONLY features and rule configuration."""
from pathlib import Path
import json
import joblib
import numpy as np
import shap
ROOT=Path(__file__).resolve().parents[1]
FEATURES=['amount_ratio','velocity_5m','location_novelty','device_novelty','hour_deviation','merchant_novelty']
RULES=[dict(id='R-01',name='Сумма выше привычной',feature=0,threshold=5,severity='HIGH',enabled=True),dict(id='R-02',name='Высокая частота операций',feature=1,threshold=10,severity='HIGH',enabled=True),dict(id='R-03',name='Новая география',feature=2,threshold=.5,severity='WARNING',enabled=True),dict(id='R-04',name='Неизвестное устройство',feature=3,threshold=.5,severity='WARNING',enabled=True)]

class Detector:
    def __init__(self):
        self.artifact=joblib.load(ROOT/'ml'/'artifacts'/'model.joblib')
        self.model=self.artifact['classifier']
        self.anomaly=self.artifact['anomaly']
        self.explainer=shap.TreeExplainer(self.model)
        self.card=json.loads((ROOT/'ml'/'model-card.json').read_text(encoding='utf-8'))
    def predict(self,features,rules=None,timestamp=0):
        if len(features)!=6 or not np.isfinite(features).all(): raise ValueError('Six finite features required')
        x=np.array([features],dtype=np.float32)
        probability=float(self.model.predict_proba(x)[0,1])
        anomaly=float(-self.anomaly.score_samples(x)[0])
        triggered=[dict(id=r['id'],name=r['name'],value=features[r['feature']],threshold=r['threshold'],severity=r['severity'],time=timestamp) for r in (RULES if rules is None else rules) if r['enabled'] and features[r['feature']]>r['threshold']]
        rule_score=min(1,sum(.4 if r['severity']=='HIGH' else .2 for r in triggered))
        risk=min(100,round(100*(.78*probability+.16*rule_score+.06*max(0,(anomaly-.4)/.4))))
        sv=self.explainer(x)
        return dict(probability=probability,anomaly=anomaly,risk=risk,decision='block' if risk>=80 else 'review' if risk>=30 else 'allow',rules=triggered,shap={'values':sv.values[0].tolist(),'base_value':float(sv.base_values[0]),'space':'log_odds'},model_version=self.card['version'])

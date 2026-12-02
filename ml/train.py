"""Reproducible synthetic benchmark. Labels/scenario never enter the feature matrix."""
from pathlib import Path
import json, math
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.metrics import average_precision_score, roc_auc_score, precision_recall_fscore_support, confusion_matrix
from xgboost import XGBClassifier
import joblib
import shap

ROOT = Path(__file__).resolve().parents[1]
FEATURES = ['amount_ratio', 'velocity_5m', 'location_novelty', 'device_novelty', 'hour_deviation', 'merchant_novelty']

def dataset(n=18000, seed=42):
    rng = np.random.default_rng(seed)
    x, y = [], []
    for i in range(n):
        fraud = rng.random() < .18
        a = [float(rng.lognormal(0, .5)), float(rng.poisson(2)), float(rng.random()<.07), float(rng.random()<.08), float(rng.random()<.12), float(rng.random()<.1)]
        if fraud:
            scenario = rng.integers(6)
            if scenario == 0: a[1] += rng.integers(7, 26)
            if scenario == 1: a[0] *= rng.uniform(4, 18)
            if scenario == 2: a[2] = 1; a[4] = 1; a[0] *= rng.uniform(1, 3)
            if scenario == 3: a[3] = 1; a[5] = 1; a[0] *= rng.uniform(2, 7)
            if scenario == 4: a[2] = 1; a[3] = 1; a[0] *= rng.uniform(2, 9)
            if scenario == 5: a[1] += rng.integers(5, 15); a[5] = 1; a[0] *= rng.uniform(1, 4)
        # Legitimate outliers create a non-trivial false-positive population.
        elif rng.random()<.035: a[0] *= rng.uniform(3, 9); a[3] = float(rng.random()<.4)
        x.append(a); y.append(int(fraud))
    return np.array(x), np.array(y)

def metrics(y, p, threshold):
    pred = p >= threshold
    precision, recall, f1, _ = precision_recall_fscore_support(y,pred,average='binary',zero_division=0)
    tn, fp, fn, tp = confusion_matrix(y,pred).ravel()
    return dict(precision=float(precision), recall=float(recall), f1=float(f1), roc_auc=float(roc_auc_score(y,p)), pr_auc=float(average_precision_score(y,p)), fpr=float(fp/(tn+fp)), confusion=[int(tn),int(fp),int(fn),int(tp)], samples=len(y))

def export_if(tree):
    t = tree.tree_
    return {'feature':t.feature.tolist(),'threshold':t.threshold.tolist(),'left':t.children_left.tolist(),'right':t.children_right.tolist(),'samples':t.n_node_samples.tolist()}

def main():
    x,y = dataset()
    # Order represents event time; no shuffling across boundaries.
    train, valid, test = slice(0,10800), slice(10800,14400), slice(14400,18000)
    model = XGBClassifier(n_estimators=36,max_depth=3,learning_rate=.16,base_score=.5,random_state=42,n_jobs=2,eval_metric='logloss')
    model.fit(x[train],y[train])
    anomaly = IsolationForest(n_estimators=32,max_samples=256,random_state=42,n_jobs=2).fit(x[train][y[train]==0])
    val_p=model.predict_proba(x[valid])[:,1]
    # Tune the classifier threshold on validation only, report untouched test.
    thresholds=np.linspace(.2,.8,31)
    threshold=float(max(thresholds,key=lambda t:metrics(y[valid],val_p,float(t))['f1']))
    sv=shap.TreeExplainer(model)(x[test][:256]).values
    result={ 'version':'xgb-synthetic-1.0','features':FEATURES,'baseline':np.median(x[train],axis=0).tolist(), 'threshold':threshold,'trees':[json.loads(t) for t in model.get_booster().get_dump(dump_format='json')], 'isolation': [export_if(t) for t in anomaly.estimators_], 'isolation_samples':256, 'validation':metrics(y[valid],val_p,threshold),'test':metrics(y[test],model.predict_proba(x[test])[:,1],threshold),'shap_importance':np.abs(sv).mean(axis=0).tolist(),'split':{'train':10800,'validation':3600,'test':3600},'seed':42 }
    (ROOT/'public'/'model.json').write_text(json.dumps(result,separators=(',',':')),encoding='utf-8')
    artifacts=ROOT/'ml'/'artifacts';artifacts.mkdir(exist_ok=True)
    joblib.dump({'classifier':model,'anomaly':anomaly,'threshold':threshold,'features':FEATURES},artifacts/'model.joblib')
    (ROOT/'ml'/'model-card.json').write_text(json.dumps({k:v for k,v in result.items() if k not in ['trees','isolation']},indent=2),encoding='utf-8')
    fixture_x=x[test][:40]
    fixtures=[{'features':row.tolist(),'probability':float(p),'anomaly':float(a)} for row,p,a in zip(fixture_x,model.predict_proba(fixture_x)[:,1],-anomaly.score_samples(fixture_x))]
    (ROOT/'tests'/'parity.json').write_text(json.dumps(fixtures),encoding='utf-8')
    print(json.dumps({'test':result['test'],'threshold':threshold}))

if __name__=='__main__': main()

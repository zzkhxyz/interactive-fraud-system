import os
from sqlalchemy import create_engine, ForeignKey, String, Float, Integer, Boolean, JSON, event
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

class Base(DeclarativeBase): pass
class User(Base):
    __tablename__='users'
    id:Mapped[str]=mapped_column(String,primary_key=True)
    profile:Mapped[dict]=mapped_column(JSON)
class Account(Base):
    __tablename__='accounts'
    id:Mapped[str]=mapped_column(String,primary_key=True)
    user_id:Mapped[str]=mapped_column(ForeignKey('users.id'))
    status:Mapped[str]=mapped_column(default='active')
class Simulation(Base):
    __tablename__='simulation_sessions'
    id:Mapped[str]=mapped_column(String,primary_key=True)
    configuration:Mapped[dict]=mapped_column(JSON)
    started_at:Mapped[float]=mapped_column(Float)
    elapsed:Mapped[int]=mapped_column(Integer,default=0)
    status:Mapped[str]=mapped_column(default='ready')
class Transaction(Base):
    __tablename__='transactions'
    id:Mapped[str]=mapped_column(String,primary_key=True)
    simulation_id:Mapped[str]=mapped_column(ForeignKey('simulation_sessions.id'),index=True)
    user_id:Mapped[str]=mapped_column(ForeignKey('users.id'),index=True)
    account_id:Mapped[str]=mapped_column(ForeignKey('accounts.id'))
    recipient_id:Mapped[str]=mapped_column(ForeignKey('accounts.id'))
    timestamp:Mapped[float]=mapped_column(Float,index=True)
    amount:Mapped[float]=mapped_column(Float)
    ground_truth:Mapped[bool]=mapped_column(Boolean)
    fraud_scenario:Mapped[str]=mapped_column(String)
    payload:Mapped[dict]=mapped_column(JSON)
class ModelVersion(Base):
    __tablename__='model_versions'
    id:Mapped[str]=mapped_column(String,primary_key=True)
    metrics:Mapped[dict]=mapped_column(JSON)
    artifact_path:Mapped[str]=mapped_column(String)
class Prediction(Base):
    __tablename__='transaction_predictions'
    transaction_id:Mapped[str]=mapped_column(ForeignKey('transactions.id'),primary_key=True)
    model_version:Mapped[str]=mapped_column(ForeignKey('model_versions.id'))
    fraud_probability:Mapped[float]=mapped_column(Float)
    anomaly_score:Mapped[float]=mapped_column(Float)
    risk_score:Mapped[int]=mapped_column(Integer)
    decision:Mapped[str]=mapped_column(String)
    explanation:Mapped[dict]=mapped_column(JSON)
class Alert(Base):
    __tablename__='alerts'
    id:Mapped[str]=mapped_column(String,primary_key=True)
    transaction_id:Mapped[str]=mapped_column(ForeignKey('transactions.id'),unique=True)
    severity:Mapped[str]=mapped_column(String)
    status:Mapped[str]=mapped_column(default='open')
    triggered_rules:Mapped[list]=mapped_column(JSON)
class Investigation(Base):
    __tablename__='investigations'
    id:Mapped[str]=mapped_column(String,primary_key=True)
    alert_id:Mapped[str]=mapped_column(ForeignKey('alerts.id'),unique=True)
    analyst_decision:Mapped[str|None]=mapped_column(String,nullable=True)
    notes:Mapped[list]=mapped_column(JSON,default=list)
    updated_at:Mapped[float]=mapped_column(Float)
class Audit(Base):
    __tablename__='audit_logs'
    id:Mapped[str]=mapped_column(String,primary_key=True)
    investigation_id:Mapped[str]=mapped_column(ForeignKey('investigations.id'))
    action:Mapped[str]=mapped_column(String)
    timestamp:Mapped[float]=mapped_column(Float)
    details:Mapped[str]=mapped_column(String)

url=os.getenv('DATABASE_URL','sqlite:///./work/fraudwatch.db')
if url.startswith('sqlite'):
    from pathlib import Path
    Path('work').mkdir(exist_ok=True)
engine=create_engine(url,connect_args={'check_same_thread':False} if url.startswith('sqlite') else {},pool_pre_ping=True)
if url.startswith('sqlite'):
    @event.listens_for(engine,'connect')
    def foreign_keys(connection,_): connection.execute('PRAGMA foreign_keys=ON')
DB=sessionmaker(engine,expire_on_commit=False)

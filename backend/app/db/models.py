"""Ortak veri modelleri."""
import uuid
from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, Text

from .database import Base


def _uuid() -> str:
    return uuid.uuid4().hex[:12]


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)  # SQLite naive UTC saklar


class User(Base):
    """Uygulama kullanıcısı. MVP'de kimlik = cihazda üretilen kalıcı id."""
    __tablename__ = "users"
    id = Column(String, primary_key=True)
    name = Column(String, nullable=False, default="Kullanıcı")
    phone = Column(String, nullable=True)
    emergency_contact = Column(String, nullable=True)
    last_lat = Column(Float, nullable=True)
    last_lng = Column(Float, nullable=True)
    mode = Column(String, default="idle")  # idle | vision | transit
    last_seen = Column(DateTime, default=utcnow, index=True)
    created_at = Column(DateTime, default=utcnow)


class Risk(Base):
    """Ortak haritadaki birleştirilmiş risk noktası."""
    __tablename__ = "risks"
    id = Column(String, primary_key=True, default=_uuid)
    type = Column(String, index=True, nullable=False)
    label = Column(String, nullable=False)
    severity = Column(String, index=True, nullable=False)  # low|medium|high|critical
    lat = Column(Float, nullable=False, index=True)
    lng = Column(Float, nullable=False, index=True)
    # active: VLM ile tespit, verified: yetkili onayladı, dismissed: yetkili reddetti, expired: süresi doldu
    status = Column(String, index=True, default="active")
    confidence = Column(Float, default=0.5)
    report_count = Column(Integer, default=1)
    source = Column(String, default="vlm")  # vlm | manual
    advice = Column(Text, default="")
    first_seen = Column(DateTime, default=utcnow)
    last_seen = Column(DateTime, default=utcnow)
    expires_at = Column(DateTime, nullable=True, index=True)


class RiskReport(Base):
    """Bir risk noktasına gelen her ham tespit (kim, ne zaman, hangi güvenle)."""
    __tablename__ = "risk_reports"
    id = Column(String, primary_key=True, default=_uuid)
    risk_id = Column(String, ForeignKey("risks.id"), index=True)
    user_id = Column(String, index=True)
    confidence = Column(Float)
    created_at = Column(DateTime, default=utcnow)


class SosCall(Base):
    __tablename__ = "sos_calls"
    id = Column(String, primary_key=True, default=_uuid)
    user_id = Column(String, ForeignKey("users.id"), index=True)
    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)
    note = Column(Text, default="")
    status = Column(String, index=True, default="pending")  # pending | in_progress | resolved
    handled_by = Column(String, nullable=True)
    created_at = Column(DateTime, default=utcnow)
    updated_at = Column(DateTime, default=utcnow)


class Event(Base):
    """Bildirim geçmişi: sistemde olan her önemli olay."""
    __tablename__ = "events"
    id = Column(Integer, primary_key=True, autoincrement=True)
    kind = Column(String, index=True)  # risk.created | risk.merged | risk.status | risk.expired | sos.created | sos.status
    title = Column(String)
    message = Column(Text, default="")
    severity = Column(String, default="low")
    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)
    ref_id = Column(String, nullable=True)
    user_id = Column(String, nullable=True)
    created_at = Column(DateTime, default=utcnow, index=True)

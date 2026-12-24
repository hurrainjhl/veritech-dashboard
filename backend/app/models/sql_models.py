import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    String,
    Integer,
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Text,
    JSON,
    Enum,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from app.core.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    username = Column(String(50), unique=True, nullable=False, index=True)
    email = Column(String(100), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(100), nullable=True)
    role = Column(String(30), default="investigator")
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    cases = relationship("Case", back_populates="owner")


class CaseWorkspace(Base):
    __tablename__ = "case_workspaces"

    case_id = Column(
        String(36),
        ForeignKey("cases.id", ondelete="CASCADE"),
        primary_key=True,
    )
    owner_id = Column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    data = Column(JSON, nullable=False, default=dict)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    case = relationship("Case", back_populates="workspace")
    owner = relationship("User")


class Case(Base):
    __tablename__ = "cases"
    __table_args__ = (
        UniqueConstraint("case_number", name="uq_cases_case_number"),
    )

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    owner_id = Column(
        String(36),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    case_name = Column(String(200), nullable=False, index=True)
    case_number = Column(String(100), nullable=True)
    investigator = Column(String(100), nullable=False, index=True)
    case_type = Column(String(100), nullable=False)  # e.g., Fraud, Cybercrime, Homicide, Narcotics
    status = Column(String(50), default="Active", index=True)  # Active, In Progress, Closed, Cold Case
    priority = Column(String(30), default="medium", nullable=False)
    classification = Column(String(100), nullable=True)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    # Relationships
    owner = relationship("User", back_populates="cases")
    notes = relationship("CaseNote", back_populates="case", cascade="all, delete-orphan")
    evidence_files = relationship("EvidenceFile", back_populates="case", cascade="all, delete-orphan")
    agent_statuses = relationship("AgentStatus", back_populates="case", cascade="all, delete-orphan")
    workspace = relationship(
        "CaseWorkspace",
        back_populates="case",
        cascade="all, delete-orphan",
        uselist=False,
    )


class CaseNote(Base):
    __tablename__ = "case_notes"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    case_id = Column(String(36), ForeignKey("cases.id", ondelete="CASCADE"), nullable=False, index=True)
    author = Column(String(100), nullable=False)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    case = relationship("Case", back_populates="notes")


class EvidenceFile(Base):
    __tablename__ = "evidence_files"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    case_id = Column(String(36), ForeignKey("cases.id", ondelete="CASCADE"), nullable=False, index=True)
    filename = Column(String(255), nullable=False)
    original_filename = Column(String(255), nullable=False)
    file_path = Column(String(500), nullable=False)
    file_size_bytes = Column(BigInteger, nullable=False)
    sha256_hash = Column(String(64), nullable=False, index=True)
    mime_type = Column(String(100), nullable=True)
    detected_format = Column(String(100), nullable=True)
    file_category = Column(String(50), nullable=True)
    validation_status = Column(String(50), nullable=True)
    identification_basis = Column(String(100), nullable=True)
    validation_details = Column(Text, nullable=True)
    uploaded_by_user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    read_only_warning = Column(Text, nullable=True)
    is_read_only = Column(Boolean, default=True)
    analysis_status = Column(String(50), default="pending")  # pending, analyzing, completed, failed
    task_id = Column(String(100), nullable=True, index=True)
    uploaded_at = Column(DateTime(timezone=True), default=utcnow)

    case = relationship("Case", back_populates="evidence_files")


class AgentStatus(Base):
    __tablename__ = "agent_statuses"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    case_id = Column(String(36), ForeignKey("cases.id", ondelete="CASCADE"), nullable=False, index=True)
    agent_name = Column(String(100), nullable=False)  # Entity Extraction, Timeline, Network, Image, etc.
    status = Column(String(50), default="pending")  # pending, running, completed, failed
    details = Column(Text, nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    case = relationship("Case", back_populates="agent_statuses")


class CrossCaseAlert(Base):
    __tablename__ = "cross_case_alerts"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    alert_type = Column(String(100), nullable=False)  # e.g., "Duplicate Entity", "Pattern Match"
    description = Column(Text, nullable=False)
    entity_type = Column(String(50), nullable=False)  # Phone, Email, Person, Device, IP
    entity_value = Column(String(255), nullable=False, index=True)
    matched_case_ids = Column(JSON, nullable=False)  # List of case IDs
    severity = Column(String(20), default="High")  # Low, Medium, High, Critical
    is_dismissed = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    case_id = Column(String(36), nullable=True, index=True)
    user_id = Column(String(36), nullable=True)
    action = Column(String(100), nullable=False)
    details = Column(JSON, nullable=True)
    timestamp = Column(DateTime(timezone=True), default=utcnow)

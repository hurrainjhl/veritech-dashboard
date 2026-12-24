import json
from datetime import datetime
from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field, EmailStr, ConfigDict, field_validator


# ==============================================================================
# Authentication Schemas
# ==============================================================================
class UserLogin(BaseModel):
    username: str
    password: str


class UserRegister(BaseModel):
    username: Optional[str] = Field(None, max_length=50)
    email: EmailStr
    password: str = Field(..., min_length=12, max_length=128)
    full_name: Optional[str] = None
    role: Optional[str] = "investigator"


class UserResponse(BaseModel):
    id: str
    username: str
    email: EmailStr
    full_name: Optional[str] = None
    role: str
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class TokenPayload(BaseModel):
    sub: Optional[str] = None
    exp: Optional[int] = None


# ==============================================================================
# Case Management Schemas
# ==============================================================================
class CaseCreate(BaseModel):
    case_name: str = Field(..., description="Descriptive title of the case")
    investigator: str = Field(..., description="Assigned lead forensic investigator")
    case_type: str = Field(..., description="E.g. Fraud, Homicide, Cybercrime, Narcotics")
    status: Optional[str] = Field("Active", description="Case status: Active, In Progress, Closed")
    priority: str = Field("medium", max_length=30)
    classification: Optional[str] = Field(None, max_length=100)
    description: Optional[str] = Field(None, description="Detailed case notes or brief")


class CaseUpdate(BaseModel):
    case_name: Optional[str] = None
    case_number: Optional[str] = Field(None, max_length=100)
    investigator: Optional[str] = None
    case_type: Optional[str] = None
    status: Optional[str] = None
    priority: Optional[str] = None
    classification: Optional[str] = None
    description: Optional[str] = None


class CaseResponse(BaseModel):
    id: str
    owner_id: Optional[str] = None
    case_name: str
    case_number: Optional[str] = None
    investigator: str
    case_type: str
    status: str
    priority: str = "medium"
    classification: Optional[str] = None
    description: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class CaseWorkspaceUpdate(BaseModel):
    data: Dict[str, Any] = Field(default_factory=dict)

    @field_validator("data")
    @classmethod
    def limit_workspace_size(cls, value: Dict[str, Any]) -> Dict[str, Any]:
        if len(json.dumps(value, ensure_ascii=False, default=str).encode("utf-8")) > 5_000_000:
            raise ValueError("Workspace data must not exceed 5 MB.")
        return value


class CaseWorkspaceResponse(BaseModel):
    case_id: str
    data: Dict[str, Any]
    updated_at: Optional[datetime] = None
    status: str


class CaseNoteCreate(BaseModel):
    author: str
    content: str


class CaseNoteResponse(BaseModel):
    id: str
    case_id: str
    author: str
    content: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ==============================================================================
# Evidence & Task Schemas
# ==============================================================================
class EvidenceFileResponse(BaseModel):
    id: str
    case_id: str
    filename: str
    original_filename: str
    file_size_bytes: int
    sha256_hash: str
    mime_type: Optional[str] = None
    detected_format: Optional[str] = None
    file_category: Optional[str] = None
    validation_status: Optional[str] = None
    identification_basis: Optional[str] = None
    validation_details: Optional[str] = None
    uploaded_by_user_id: Optional[str] = None
    read_only_warning: Optional[str] = None
    is_read_only: bool
    analysis_status: str
    task_id: Optional[str] = None
    uploaded_at: datetime

    model_config = ConfigDict(from_attributes=True)


class EvidenceUploadResponse(BaseModel):
    file_id: str
    case_id: str
    original_filename: str
    sha256_hash: str
    file_size_bytes: int
    task_id: Optional[str] = None
    message: str


class AnalyzeRequest(BaseModel):
    evidence_ids: Optional[List[str]] = None  # None analyzes all pending evidence
    custom_instruction: Optional[str] = None


class AnalyzeResponse(BaseModel):
    case_id: str
    task_id: str
    status: str
    message: str


class TaskStatusResponse(BaseModel):
    task_id: str
    status: str  # PENDING, STARTED, PROGRESS, SUCCESS, FAILURE
    progress: int = 0
    step: Optional[str] = None
    result: Optional[Dict[str, Any]] = None
    error: Optional[str] = None


# ==============================================================================
# React Flow Graph Schemas (For Frontend Graph Visualization)
# ==============================================================================
ReactFlowNodePosition = Dict[str, float]


class ReactFlowNodeData(BaseModel):
    label: Optional[str] = None
    entity_type: Optional[str] = None
    properties: Optional[Dict[str, Any]] = None


class ReactFlowNode(BaseModel):
    id: Optional[str] = None
    type: Optional[str] = None
    data: Optional[ReactFlowNodeData] = None
    position: Optional[Dict[str, float]] = None


class ReactFlowEdge(BaseModel):
    id: Optional[str] = None
    source: Optional[str] = None
    target: Optional[str] = None
    label: Optional[str] = None
    animated: Optional[bool] = False
    data: Optional[Dict[str, Any]] = None


class GraphResponse(BaseModel):
    case_id: str
    nodes: List[ReactFlowNode] = Field(default_factory=list)
    edges: List[ReactFlowEdge] = Field(default_factory=list)
    total_nodes: int = 0
    total_edges: int = 0
    status: str = "available"
    message: Optional[str] = None


# ==============================================================================
# Timeline & Entities Visualizations
# ==============================================================================
class TimelineEvent(BaseModel):
    id: str
    timestamp: datetime
    event_type: str  # Call, SMS, Location, Financial, File Created
    description: str
    source: Optional[str] = None
    entities_involved: List[str] = Field(default_factory=list)
    metadata: Dict[str, Any] = Field(default_factory=dict)


class TimelineResponse(BaseModel):
    case_id: str
    total_events: int
    events: List[TimelineEvent]
    status: str = "available"
    message: Optional[str] = None


class EntityItem(BaseModel):
    id: str
    name: str
    type: str  # Person, Device, Account, Location, IP
    mention_count: int = 1
    source_file: Optional[str] = None
    properties: Dict[str, Any] = Field(default_factory=dict)


class EntitiesResponse(BaseModel):
    case_id: str
    total_entities: int
    entities: List[EntityItem]
    status: str = "available"
    message: Optional[str] = None


class FeedbackCreate(BaseModel):
    entity_type: str = Field(..., description="Entity type (person, device, transaction, location, account)")
    entity_name: str = Field(..., description="Extracted entity name")
    correct_name: Optional[str] = Field(None, description="Corrected entity name if applicable")
    action: str = Field("confirm", description="'confirm' or 'correct'")


class FeedbackResponse(BaseModel):
    status: str
    case_id: str
    entity_type: str
    entity_name: str
    correct_name: Optional[str] = None
    action: str
    message: str


# ==============================================================================
# GPS & Network Visualizations
# ==============================================================================
class GPSCoordinate(BaseModel):
    id: str
    latitude: float
    longitude: float
    timestamp: Optional[datetime] = None
    device_id: Optional[str] = None
    label: Optional[str] = None
    accuracy_meters: Optional[float] = None


class GPSResponse(BaseModel):
    case_id: str
    total_points: int
    points: List[GPSCoordinate]
    status: str = "available"
    message: Optional[str] = None


class NetworkConnection(BaseModel):
    id: str
    source_ip: str
    target_ip: str
    protocol: str  # TCP, UDP, HTTPS, SSH
    port: int
    packets: Optional[int] = 0
    bytes: Optional[int] = 0
    timestamp: Optional[datetime] = None
    threat_level: Optional[str] = None


class NetworkDataResponse(BaseModel):
    case_id: str
    nodes: List[Dict[str, Any]]
    connections: List[NetworkConnection]
    status: str = "available"
    message: Optional[str] = None


# ==============================================================================
# Agent Statuses Schema
# ==============================================================================
class AgentStatusItem(BaseModel):
    agent_name: str
    status: str  # pending, running, completed, failed
    details: Optional[str] = None
    updated_at: Optional[datetime] = None


class AgentsStatusResponse(BaseModel):
    case_id: str
    agents: Dict[str, str]  # e.g. {"Entity Extraction": "completed", "Timeline": "running"}
    details: Optional[List[AgentStatusItem]] = None


# ==============================================================================
# AI Chat & Interaction
# ==============================================================================
class ChatRequest(BaseModel):
    case_id: Optional[str] = Field(None, max_length=100, description="Browser-local case identifier")
    question: str = Field(..., max_length=4000, description="User forensic interrogation query")
    include_context: bool = Field(True, description="Whether to inject graph entities & timeline context")
    evidence_context: Optional[Dict[str, Any]] = Field(
        None,
        description="Optional browser-parsed evidence context for local-only cases",
    )

    @field_validator("evidence_context")
    @classmethod
    def limit_evidence_context_size(
        cls,
        value: Optional[Dict[str, Any]],
    ) -> Optional[Dict[str, Any]]:
        if value is not None and len(json.dumps(value, default=str)) > 32000:
            raise ValueError("evidence_context must not exceed 32 KB.")
        return value


class ChatResponse(BaseModel):
    case_id: str
    question: str
    answer: str
    model_used: str
    sources_cited: List[str] = Field(default_factory=list)


# ==============================================================================
# Cross-Case Intelligence & Alerts
# ==============================================================================
class AlertResponse(BaseModel):
    id: str
    alert_type: str
    description: str
    entity_type: str
    entity_value: str
    matched_case_ids: List[str]
    severity: str
    is_dismissed: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

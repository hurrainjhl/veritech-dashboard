import os
import json
import logging
import math
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.config import settings
from app.core.database import get_db
from app.models.sql_models import AgentStatus, User
from app.models.schemas import (
    GraphResponse,
    TimelineResponse,
    TimelineEvent,
    EntitiesResponse,
    EntityItem,
    GPSResponse,
    GPSCoordinate,
    NetworkDataResponse,
    AgentsStatusResponse,
    AgentStatusItem,
)
from app.services.neo4j_service import neo4j_service
from app.services.agent_registry import DISPLAY_NAME_BY_KEY, inspect_agents_health
from app.api.deps import get_current_user, require_owned_case

router = APIRouter(prefix="/cases", tags=["Frontend Visualization Data"])
agents_router = APIRouter(prefix="/agents", tags=["AI Agent Diagnostics"])
logger = logging.getLogger(__name__)


def _read_case_parsed_data(case_id: str) -> List[Dict[str, Any]]:
    """Load only completed parser artifacts belonging to the requested case."""
    parsed_dir = os.path.join(settings.EVIDENCE_STORAGE_DIR, "parsed")
    if not os.path.isdir(parsed_dir):
        return []

    records = []
    for filename in os.listdir(parsed_dir):
        if not filename.endswith("_parsed.json"):
            continue
        path = os.path.join(parsed_dir, filename)
        try:
            with open(path, "r", encoding="utf-8") as file:
                record = json.load(file)
        except (OSError, json.JSONDecodeError) as error:
            logger.warning("Could not read parsed evidence artifact %s: %s", path, error)
            continue
        if isinstance(record, dict) and record.get("case_id") == case_id:
            records.append(record)
    return records


def _parse_evidence_datetime(value: Any) -> Optional[datetime]:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        return datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None


def _timeline_sort_key(event: TimelineEvent) -> datetime:
    timestamp = event.timestamp
    return (
        timestamp.replace(tzinfo=timezone.utc)
        if timestamp.tzinfo is None
        else timestamp.astimezone(timezone.utc)
    )


# ==============================================================================
# React Flow Graph Visualizations
# ==============================================================================
@router.get("/{case_id}/graph", response_model=GraphResponse)
async def get_case_graph(
    case_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns nodes and edges formatted specifically for React Flow.
    Queries Neo4j knowledge graph for People, Devices, Locations, Accounts,
    and edges for relationships (e.g. CONTACTED, OWNED, LOCATED_AT, TRANSFERRED).
    """
    await require_owned_case(db, case_id, current_user)
    graph_data = neo4j_service.get_react_flow_graph(case_id)
    return graph_data


# ==============================================================================
# Timeline Reconstruction
# ==============================================================================
@router.get("/{case_id}/timeline", response_model=TimelineResponse)
async def get_case_timeline(
    case_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns only timestamped events persisted by the evidence analysis pipeline.
    """
    await require_owned_case(db, case_id, current_user)

    events = []
    for record in _read_case_parsed_data(case_id):
        timeline_result = (record.get("agent_analysis") or {}).get("timeline") or {}
        findings = timeline_result.get("findings") or {}
        raw_events = findings.get("timeline_events") or []
        if not isinstance(raw_events, list):
            continue
        for index, event in enumerate(raw_events):
            if not isinstance(event, dict):
                continue
            timestamp = _parse_evidence_datetime(event.get("timestamp"))
            description = event.get("content") or event.get("description")
            if timestamp is None or not isinstance(description, str) or not description.strip():
                continue
            events.append(
                TimelineEvent(
                    id=f"{record.get('evidence_id', 'evidence')}_{index}",
                    timestamp=timestamp,
                    event_type=str(event.get("event_type") or "Event")[:80],
                    description=description[:500],
                    source=(
                        event.get("source")
                        if isinstance(event.get("source"), str)
                        else record.get("original_file")
                    ),
                    metadata={
                        "evidence_quote": event.get("evidence_quote"),
                        "timestamp_timezone_unspecified": timestamp.tzinfo is None,
                    },
                )
            )
    events.sort(key=_timeline_sort_key)

    return TimelineResponse(
        case_id=case_id,
        total_events=len(events),
        events=events,
        status="available" if events else "no_evidence",
        message=None if events else "No parser-validated timeline events are available for this case.",
    )


# ==============================================================================
# Extracted Entities
# ==============================================================================
@router.get("/{case_id}/entities", response_model=EntitiesResponse)
async def get_case_entities(
    case_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns all extracted entities (People, Devices, Accounts, Locations, IPs),
    including source_file attribution from parsed JSON or Neo4j.
    """
    await require_owned_case(db, case_id, current_user)

    # Prefer parsed JSON entity_records if Neo4j is disconnected
    parsed_entities: List[EntityItem] = []
    parsed_dir = os.path.join(settings.EVIDENCE_STORAGE_DIR, "parsed")
    if os.path.isdir(parsed_dir):
        for fname in os.listdir(parsed_dir):
            if not fname.endswith("_parsed.json"):
                continue
            fpath = os.path.join(parsed_dir, fname)
            try:
                with open(fpath, "r", encoding="utf-8") as f:
                    pdata = json.load(f)
                if pdata.get("case_id") != case_id:
                    continue
                ent_findings = (pdata.get("agent_analysis") or {}).get("entity", {}).get("findings") or {}
                for idx, rec in enumerate(ent_findings.get("entity_records", [])):
                    parsed_entities.append(
                        EntityItem(
                            id=f"{pdata.get('evidence_id', 'ev')}_{idx}",
                            name=str(rec.get("name", "Unknown")),
                            type=str(rec.get("type", "Entity")).capitalize(),
                            source_file=rec.get("source_file") or pdata.get("original_file"),
                            properties=rec.get("attributes") or {},
                        )
                    )
            except Exception as e:
                print(f"[Entities API] Warning reading {fpath}: {e}")

    if parsed_entities:
        return EntitiesResponse(
            case_id=case_id,
            total_entities=len(parsed_entities),
            entities=parsed_entities,
        )

    entities_data = neo4j_service.get_entities(case_id)
    return entities_data


# ==============================================================================
# GPS Coordinates (For GPS Map Component)
# ==============================================================================
@router.get("/{case_id}/gps", response_model=GPSResponse)
async def get_case_gps_data(
    case_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns GPS coordinates extracted from image EXIF parser results.
    """
    await require_owned_case(db, case_id, current_user)

    points = []
    for record in _read_case_parsed_data(case_id):
        for index, parsed_file in enumerate(record.get("parsed_files") or []):
            if not isinstance(parsed_file, dict):
                continue
            parsed_data = parsed_file.get("parsed_data") or {}
            gps = parsed_data.get("gps")
            if not isinstance(gps, dict):
                continue
            latitude = gps.get("latitude")
            longitude = gps.get("longitude")
            if (
                isinstance(latitude, bool)
                or isinstance(longitude, bool)
                or not isinstance(latitude, (int, float))
                or not isinstance(longitude, (int, float))
                or not math.isfinite(latitude)
                or not math.isfinite(longitude)
                or not -90 <= latitude <= 90
                or not -180 <= longitude <= 180
            ):
                continue
            timestamps = parsed_data.get("timestamps") or {}
            timestamp = _parse_evidence_datetime(
                timestamps.get("datetime_original")
                or timestamps.get("datetime_digitized")
            )
            points.append(
                GPSCoordinate(
                    id=f"{record.get('evidence_id', 'evidence')}_{index}",
                    latitude=latitude,
                    longitude=longitude,
                    timestamp=timestamp,
                    label=parsed_file.get("source_file") or parsed_file.get("file_name"),
                )
            )

    return GPSResponse(
        case_id=case_id,
        total_points=len(points),
        points=points,
        status="available" if points else "no_evidence",
        message=None if points else "No parser-validated GPS coordinates are available for this case.",
    )


# ==============================================================================
# Network Connections (For Network Graph Component)
# ==============================================================================
@router.get("/{case_id}/network", response_model=NetworkDataResponse)
async def get_case_network_data(
    case_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Reports network-flow extraction availability without fabricating sample data.
    """
    await require_owned_case(db, case_id, current_user)

    return NetworkDataResponse(
        case_id=case_id,
        nodes=[],
        connections=[],
        status="not_implemented",
        message="Network-flow extraction is not implemented; no sample connections are returned as evidence.",
    )


# ==============================================================================
# Agent Pipeline Statuses
# ==============================================================================
@router.get("/{case_id}/agents", response_model=AgentsStatusResponse)
async def get_case_agent_statuses(
    case_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns persisted status for the eight implemented evidence-analysis agents.
    """
    await require_owned_case(db, case_id, current_user)

    result = await db.execute(select(AgentStatus).where(AgentStatus.case_id == case_id))
    records = result.scalars().all()

    # Build agent dictionary map using canonical names from agent_registry
    agent_map = {name: "pending" for name in DISPLAY_NAME_BY_KEY.values()}

    detail_items = []
    for rec in records:
        if rec.agent_name in agent_map:
            agent_map[rec.agent_name] = rec.status
        detail_items.append(
            AgentStatusItem(
                agent_name=rec.agent_name,
                status=rec.status,
                details=rec.details,
                updated_at=rec.updated_at,
            )
        )

    return AgentsStatusResponse(
        case_id=case_id,
        agents=agent_map,
        details=detail_items if detail_items else None,
    )


@agents_router.get("/status")
async def get_global_agents_status():
    """
    Returns live initialization/model-availability diagnostics for all 8 agents
    without fabricating inference.
    """
    return inspect_agents_health()

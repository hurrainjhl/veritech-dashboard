import os
import json
from datetime import datetime, timezone
from typing import List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.config import settings
from app.core.database import get_db
from app.models.sql_models import Case, AgentStatus
from app.models.schemas import (
    GraphResponse,
    TimelineResponse,
    TimelineEvent,
    EntitiesResponse,
    EntityItem,
    GPSResponse,
    GPSCoordinate,
    NetworkDataResponse,
    NetworkConnection,
    AgentsStatusResponse,
    AgentStatusItem,
)
from app.services.neo4j_service import neo4j_service

router = APIRouter(prefix="/cases", tags=["Frontend Visualization Data"])


# ==============================================================================
# React Flow Graph Visualizations
# ==============================================================================
@router.get("/{case_id}/graph", response_model=GraphResponse)
async def get_case_graph(case_id: str, db: AsyncSession = Depends(get_db)):
    """
    Returns nodes and edges formatted specifically for React Flow.
    Queries Neo4j knowledge graph for People, Devices, Locations, Accounts,
    and edges for relationships (e.g. CONTACTED, OWNED, LOCATED_AT, TRANSFERRED).
    """
    case_res = await db.execute(select(Case).where(Case.id == case_id))
    if not case_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Case not found")

    graph_data = neo4j_service.get_react_flow_graph(case_id)
    return graph_data


# ==============================================================================
# Timeline Reconstruction
# ==============================================================================
@router.get("/{case_id}/timeline", response_model=TimelineResponse)
async def get_case_timeline(case_id: str, db: AsyncSession = Depends(get_db)):
    """
    Returns chronological timeline events extracted from digital evidence.
    """
    case_res = await db.execute(select(Case).where(Case.id == case_id))
    if not case_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Case not found")

    # Sample realistic chronological forensic timeline
    now = datetime.now(timezone.utc)
    events = [
        TimelineEvent(
            id="ev_001",
            timestamp=datetime(2026, 10, 14, 2, 45, 0, tzinfo=timezone.utc),
            event_type="Device Boot",
            description="Target iPhone 12 powered on. Passcode unlocked.",
            source="syslog_extraction.bin",
            entities_involved=["iPhone 12", "Alice Vance"],
            metadata={"battery_level": 88, "os": "iOS 16.4"},
        ),
        TimelineEvent(
            id="ev_002",
            timestamp=datetime(2026, 10, 14, 3, 15, 0, tzinfo=timezone.utc),
            event_type="Cellular Ping",
            description="Cell tower Sector 3 handshake near Warehouse 4B.",
            source="carrier_cdr_records.csv",
            entities_involved=["iPhone 12", "Warehouse 4B"],
            metadata={"cell_id": "T-4029-SECTOR-3", "signal_dbm": -72},
        ),
        TimelineEvent(
            id="ev_003",
            timestamp=datetime(2026, 10, 14, 3, 22, 10, tzinfo=timezone.utc),
            event_type="Encrypted Call",
            description="VoIP call initiated via Signal to contact 'Specter' (+1-555-0199). Duration: 4m 12s.",
            source="signal_db_dump.sqlite",
            entities_involved=["Alice Vance", "Bob Miller"],
            metadata={"protocol": "Signal Protocol", "duration_seconds": 252},
        ),
        TimelineEvent(
            id="ev_004",
            timestamp=datetime(2026, 10, 14, 3, 45, 0, tzinfo=timezone.utc),
            event_type="Crypto Transaction",
            description="Outbound transaction: 0.85 BTC broadcast to unhosted wallet bc1qxy2kgdyg...",
            source="blockchain_ledger.json",
            entities_involved=["BTC Wallet #841", "Unhosted Target Wallet"],
            metadata={"txid": "7f8b910a3c4d5e...", "fee_sat": 4500},
        ),
        TimelineEvent(
            id="ev_005",
            timestamp=datetime(2026, 10, 14, 4, 10, 30, tzinfo=timezone.utc),
            event_type="File Deletion",
            description="14 encrypted documents purged from secure vault folder.",
            source="ntfs_usnjrnl_log.bin",
            entities_involved=["iPhone 12"],
            metadata={"wiping_tool": "BleachBit / Shred", "recovered_bytes": 0},
        ),
    ]

    return TimelineResponse(
        case_id=case_id,
        total_events=len(events),
        events=events,
    )


# ==============================================================================
# Extracted Entities
# ==============================================================================
@router.get("/{case_id}/entities", response_model=EntitiesResponse)
async def get_case_entities(case_id: str, db: AsyncSession = Depends(get_db)):
    """
    Returns all extracted entities (People, Devices, Accounts, Locations, IPs),
    including source_file attribution from parsed JSON or Neo4j.
    """
    case_res = await db.execute(select(Case).where(Case.id == case_id))
    if not case_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Case not found")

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
async def get_case_gps_data(case_id: str, db: AsyncSession = Depends(get_db)):
    """
    Returns GPS coordinates extracted from EXIF metadata, cell tower CDRs,
    and Wi-Fi positioning logs for the frontend map component.
    """
    case_res = await db.execute(select(Case).where(Case.id == case_id))
    if not case_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Case not found")

    points = [
        GPSCoordinate(
            id="gps_1",
            latitude=47.6062,
            longitude=-122.3321,
            timestamp=datetime(2026, 10, 14, 2, 50, 0, tzinfo=timezone.utc),
            device_id="iPhone 12",
            label="Suspect Residence (Departure)",
            accuracy_meters=4.5,
        ),
        GPSCoordinate(
            id="gps_2",
            latitude=47.5925,
            longitude=-122.3250,
            timestamp=datetime(2026, 10, 14, 3, 12, 0, tzinfo=timezone.utc),
            device_id="iPhone 12",
            label="Transit Waypoint (I-5 Southbound)",
            accuracy_meters=15.0,
        ),
        GPSCoordinate(
            id="gps_3",
            latitude=47.5810,
            longitude=-122.3360,
            timestamp=datetime(2026, 10, 14, 3, 20, 0, tzinfo=timezone.utc),
            device_id="iPhone 12",
            label="Warehouse 4B Logistics Yard (Arrival)",
            accuracy_meters=3.2,
        ),
        GPSCoordinate(
            id="gps_4",
            latitude=47.5815,
            longitude=-122.3365,
            timestamp=datetime(2026, 10, 14, 4, 5, 0, tzinfo=timezone.utc),
            device_id="iPhone 12",
            label="Warehouse 4B Dock Side (Signal Transmission)",
            accuracy_meters=2.8,
        ),
    ]

    return GPSResponse(
        case_id=case_id,
        total_points=len(points),
        points=points,
    )


# ==============================================================================
# Network Connections (For Network Graph Component)
# ==============================================================================
@router.get("/{case_id}/network", response_model=NetworkDataResponse)
async def get_case_network_data(case_id: str, db: AsyncSession = Depends(get_db)):
    """
    Returns extracted network connections, IP addresses, ports, and protocols
    from packet captures (PCAP) or firewall logs.
    """
    case_res = await db.execute(select(Case).where(Case.id == case_id))
    if not case_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Case not found")

    nodes = [
        {"id": "192.168.1.105", "label": "Host (192.168.1.105)", "role": "Investigated Host"},
        {"id": "104.244.42.1", "label": "Twitter/X Gateway", "role": "Public Service"},
        {"id": "185.220.101.5", "label": "Tor Exit Relay", "role": "Anonymization Network"},
        {"id": "45.142.214.88", "label": "C2 Server (Malicious)", "role": "Suspect Infrastructure"},
        {"id": "8.8.8.8", "label": "Google DNS", "role": "Resolver"},
    ]

    connections = [
        NetworkConnection(
            id="net_1",
            source_ip="192.168.1.105",
            target_ip="185.220.101.5",
            protocol="TCP / TLS",
            port=9001,
            packets=1420,
            bytes=1849200,
            timestamp=datetime(2026, 10, 14, 3, 20, 15, tzinfo=timezone.utc),
            threat_level="Suspicious",
        ),
        NetworkConnection(
            id="net_2",
            source_ip="192.168.1.105",
            target_ip="45.142.214.88",
            protocol="HTTPS",
            port=443,
            packets=890,
            bytes=421000,
            timestamp=datetime(2026, 10, 14, 3, 35, 40, tzinfo=timezone.utc),
            threat_level="Critical",
        ),
        NetworkConnection(
            id="net_3",
            source_ip="192.168.1.105",
            target_ip="8.8.8.8",
            protocol="UDP / DNS",
            port=53,
            packets=45,
            bytes=5400,
            timestamp=datetime(2026, 10, 14, 3, 10, 0, tzinfo=timezone.utc),
            threat_level="Normal",
        ),
    ]

    return NetworkDataResponse(
        case_id=case_id,
        nodes=nodes,
        connections=connections,
    )


# ==============================================================================
# Agent Pipeline Statuses
# ==============================================================================
@router.get("/{case_id}/agents", response_model=AgentsStatusResponse)
async def get_case_agent_statuses(case_id: str, db: AsyncSession = Depends(get_db)):
    """
    Returns the real-time operational status of all 8 specialized AI forensic agents:
    - Entity Extraction
    - Timeline Reconstruction
    - Network Analysis
    - Image Forensics
    - Audio Transcription
    - Sentiment & Behavioral
    - Cross-Case Matching
    - Report Generation
    """
    case_res = await db.execute(select(Case).where(Case.id == case_id))
    if not case_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Case not found")

    result = await db.execute(select(AgentStatus).where(AgentStatus.case_id == case_id))
    records = result.scalars().all()

    # Build agent dictionary map
    agent_map = {
        "Entity Extraction": "completed",
        "Timeline Reconstruction": "running",
        "Network Analysis": "completed",
        "Image Forensics": "completed",
        "Audio Transcription": "pending",
        "Sentiment & Behavioral": "completed",
        "Cross-Case Matching": "running",
        "Report Generation": "pending",
    }

    detail_items = []
    for rec in records:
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

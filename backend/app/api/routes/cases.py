import os
import json
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.database import get_db
from app.models.sql_models import Case, CaseNote, EvidenceFile, AgentStatus
from app.models.schemas import (
    CaseCreate,
    CaseUpdate,
    CaseResponse,
    CaseNoteCreate,
    CaseNoteResponse,
    EvidenceFileResponse,
    EvidenceUploadResponse,
    AnalyzeRequest,
    AnalyzeResponse,
    FeedbackCreate,
    FeedbackResponse,
)
from app.core.config import settings
from app.services.file_service import file_service
from app.services.neo4j_service import neo4j_service
from app.services.parsers import FileDetector
from app.worker.tasks import run_evidence_analysis, process_evidence
from app.api.deps import get_optional_current_user

router = APIRouter(prefix="/cases", tags=["Case Management & Evidence"])


# ==============================================================================
# Case CRUD
# ==============================================================================
@router.post("", response_model=CaseResponse, status_code=status.HTTP_201_CREATED)
async def create_case(case_in: CaseCreate, db: AsyncSession = Depends(get_db)):
    """
    Creates a new forensic investigation case.
    Initializes case root in Neo4j and initializes default agent pipeline status records.
    """
    case = Case(
        case_name=case_in.case_name,
        investigator=case_in.investigator,
        case_type=case_in.case_type,
        status=case_in.status or "Active",
        description=case_in.description,
    )
    db.add(case)
    await db.commit()
    await db.refresh(case)

    # Initialize Case node in Neo4j
    neo4j_service.create_case_root(case.id, case.case_name)

    # Initialize standard 8 AI agents in pending state
    standard_agents = [
        "Entity Extraction",
        "Timeline Reconstruction",
        "Communication Analysis",
        "Location Analysis",
        "Financial Analysis",
        "Steganography Analysis",
        "Encrypted File Analysis",
        "Vault App Analysis",
    ]
    for agent_name in standard_agents:
        status_rec = AgentStatus(
            case_id=case.id,
            agent_name=agent_name,
            status="pending",
            details="Awaiting evidence ingestion",
        )
        db.add(status_rec)
    await db.commit()

    return case


@router.get("", response_model=List[CaseResponse])
async def list_cases(
    status_filter: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
    db: AsyncSession = Depends(get_db),
):
    """Lists all cases with optional filtering."""
    query = select(Case).order_by(Case.created_at.desc()).limit(limit).offset(offset)
    if status_filter:
        query = query.where(Case.status == status_filter)
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/{case_id}", response_model=CaseResponse)
async def get_case(case_id: str, db: AsyncSession = Depends(get_db)):
    """Fetches details of a specific case."""
    result = await db.execute(select(Case).where(Case.id == case_id))
    case = result.scalar_one_or_none()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    return case


# ==============================================================================
# Case Notes
# ==============================================================================
@router.get("/{case_id}/notes", response_model=List[CaseNoteResponse])
async def get_case_notes(case_id: str, db: AsyncSession = Depends(get_db)):
    """Retrieves all investigator notes recorded for a case."""
    # Verify case exists
    case_res = await db.execute(select(Case).where(Case.id == case_id))
    if not case_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Case not found")

    result = await db.execute(
        select(CaseNote).where(CaseNote.case_id == case_id).order_by(CaseNote.created_at.asc())
    )
    return result.scalars().all()


@router.post("/{case_id}/notes", response_model=CaseNoteResponse, status_code=status.HTTP_201_CREATED)
async def add_case_note(
    case_id: str,
    note_in: CaseNoteCreate,
    db: AsyncSession = Depends(get_db),
):
    """Adds a new investigative note to the case record."""
    case_res = await db.execute(select(Case).where(Case.id == case_id))
    if not case_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Case not found")

    note = CaseNote(
        case_id=case_id,
        author=note_in.author,
        content=note_in.content,
    )
    db.add(note)
    await db.commit()
    await db.refresh(note)
    return note


# ==============================================================================
# Evidence Upload & Chain of Custody
# ==============================================================================
@router.post("/{case_id}/evidence", response_model=EvidenceUploadResponse)
async def upload_evidence(
    case_id: str,
    file: UploadFile = File(..., description="Evidence file (PDF, TXT, PCAP, RAW, JSON, etc.)"),
    auto_analyze: bool = Form(True, description="Whether to immediately trigger the Celery AI pipeline"),
    db: AsyncSession = Depends(get_db),
):
    """
    Core Evidence Upload Endpoint:
    1. Streams and saves file into local evidence vault.
    2. Computes cryptographic SHA-256 hash for chain of custody.
    3. Locks file permissions to Read-Only (chmod 444).
    4. Detects file type using FileDetector from parsers.
    5. Records metadata in PostgreSQL.
    6. Dispatches asynchronous Celery processing task and returns task_id.
    """
    case_res = await db.execute(select(Case).where(Case.id == case_id))
    if not case_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Case not found")

    # Save file, enforce read-only and calculate SHA-256
    saved_path, unique_name, file_size, sha256_hash = await file_service.save_evidence_file(file, case_id)

    # STEP 2: Detect file type using FileDetector
    file_detector = FileDetector()
    file_info = file_detector.detect_file_type(saved_path)
    detected_mime = file_info.get('mime_type') or file.content_type
    detected_category = file_info.get('category', 'unknown')
    is_supported = file_info.get('is_supported', False)

    # Record evidence in DB
    safe_filename = os.path.basename(file.filename) if file.filename else unique_name
    evidence = EvidenceFile(
        case_id=case_id,
        filename=unique_name,
        original_filename=safe_filename,
        file_path=saved_path,
        file_size_bytes=file_size,
        sha256_hash=sha256_hash,
        mime_type=detected_mime,
        is_read_only=True,
        analysis_status="analyzing" if auto_analyze else "pending",
    )
    db.add(evidence)
    await db.commit()
    await db.refresh(evidence)

    task_id = None
    if auto_analyze:
        # STEP 3: Launch Celery processing pipeline with file type info
        task = process_evidence.delay(
            case_id=case_id,
            evidence_id=evidence.id,
            file_path=saved_path,
            sha256_hash=sha256_hash,
            file_category=detected_category,
            is_supported=is_supported,
        )
        task_id = task.id
        evidence.task_id = task_id
        await db.commit()

    return EvidenceUploadResponse(
        file_id=evidence.id,
        case_id=case_id,
        original_filename=evidence.original_filename,
        sha256_hash=sha256_hash,
        file_size_bytes=file_size,
        task_id=task_id,
        message=f"Evidence secured with SHA-256. File type: {detected_category}. {'Parsing queued.' if auto_analyze else 'Manual analysis required.'}",
    )


@router.get("/{case_id}/evidence", response_model=List[EvidenceFileResponse])
async def list_case_evidence(case_id: str, db: AsyncSession = Depends(get_db)):
    """Lists all secured evidence files attached to this case."""
    result = await db.execute(
        select(EvidenceFile).where(EvidenceFile.case_id == case_id).order_by(EvidenceFile.uploaded_at.desc())
    )
    return result.scalars().all()


@router.get("/{case_id}/evidence/{evidence_id}/status")
async def get_evidence_processing_status(
    case_id: str,
    evidence_id: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Get the processing status of an evidence file.
    Returns task status and parsed data location.
    """
    result = await db.execute(
        select(EvidenceFile).where(
            EvidenceFile.case_id == case_id,
            EvidenceFile.id == evidence_id
        )
    )
    evidence = result.scalar_one_or_none()
    
    if not evidence:
        raise HTTPException(status_code=404, detail="Evidence not found")
    
    return {
        "evidence_id": evidence.id,
        "case_id": case_id,
        "filename": evidence.original_filename,
        "analysis_status": evidence.analysis_status,
        "task_id": evidence.task_id,
        "uploaded_at": evidence.uploaded_at,
        "sha256_hash": evidence.sha256_hash,
    }


@router.get("/{case_id}/summary")
async def get_case_summary(
    case_id: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Get aggregated summary of all evidence files for a case.
    Reads all summary JSON files from storage/evidence/parsed/ safely.
    """
    try:
        # Verify case exists
        case_res = await db.execute(select(Case).where(Case.id == case_id))
        if not case_res.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Case not found")

        # Get all evidence files for this case
        evidence_result = await db.execute(
            select(EvidenceFile).where(EvidenceFile.case_id == case_id)
        )
        evidence_files = evidence_result.scalars().all()

        if not evidence_files:
            return {
                "case_id": case_id,
                "total_files": 0,
                "summaries": [],
            }

        summaries = []
        parsed_dir = os.path.join(settings.EVIDENCE_STORAGE_DIR, "parsed")
        os.makedirs(parsed_dir, exist_ok=True)

        for evidence in evidence_files:
            summary_file = os.path.join(parsed_dir, f"{evidence.id}_summary.json")
            uploaded_iso = evidence.uploaded_at.isoformat() if evidence.uploaded_at else None

            if os.path.exists(summary_file):
                try:
                    with open(summary_file, "r", encoding="utf-8") as f:
                        summary_data = json.load(f)

                    if not isinstance(summary_data, dict):
                        summary_data = {}

                    summary_data["evidence_id"] = evidence.id
                    summary_data["original_filename"] = evidence.original_filename
                    summary_data["uploaded_at"] = uploaded_iso
                    summary_data["analysis_status"] = evidence.analysis_status
                    summary_data.setdefault("suspicious_text_found", [])
                    summary_data.setdefault("ip_addresses_found", [])
                    summary_data.setdefault("locations_found", [])

                    summaries.append(summary_data)
                except Exception as file_err:
                    print(f"[Summary API] Error reading {summary_file}: {file_err}")
                    summaries.append({
                        "evidence_id": evidence.id,
                        "file_name": evidence.original_filename,
                        "original_filename": evidence.original_filename,
                        "uploaded_at": uploaded_iso,
                        "analysis_status": evidence.analysis_status,
                        "suspicious_text_found": [],
                        "ip_addresses_found": [],
                        "locations_found": [],
                        "message": f"Summary file could not be read safely: {file_err}",
                    })
            else:
                summaries.append({
                    "evidence_id": evidence.id,
                    "file_name": evidence.original_filename,
                    "original_filename": evidence.original_filename,
                    "uploaded_at": uploaded_iso,
                    "analysis_status": evidence.analysis_status,
                    "suspicious_text_found": [],
                    "ip_addresses_found": [],
                    "locations_found": [],
                    "message": "Analysis not yet complete",
                })

        return {
            "case_id": case_id,
            "total_files": len(summaries),
            "summaries": summaries,
        }
    except HTTPException:
        raise
    except Exception as exc:
        print(f"[Summary API] Unexpected error for case {case_id}: {exc}")
        return {
            "case_id": case_id,
            "total_files": 0,
            "summaries": [],
            "error": "Unable to load case summary cleanly. Please retry.",
        }


@router.post("/{case_id}/feedback", response_model=FeedbackResponse)
async def submit_active_learning_feedback(
    case_id: str,
    feedback: FeedbackCreate,
    db: AsyncSession = Depends(get_db),
):
    """
    Records Active Learning feedback from the investigator to confirm or correct
    an extracted entity name/type.
    """
    try:
        parsed_dir = os.path.join(settings.EVIDENCE_STORAGE_DIR, "parsed")
        os.makedirs(parsed_dir, exist_ok=True)
        feedback_file = os.path.join(parsed_dir, f"{case_id}_feedback.json")

        existing: list = []
        if os.path.exists(feedback_file):
            try:
                with open(feedback_file, "r", encoding="utf-8") as f:
                    loaded = json.load(f)
                    if isinstance(loaded, list):
                        existing = loaded
            except Exception:
                existing = []

        entry = {
            "case_id": case_id,
            "entity_type": feedback.entity_type,
            "entity_name": feedback.entity_name,
            "correct_name": feedback.correct_name,
            "action": feedback.action,
        }
        existing.append(entry)

        with open(feedback_file, "w", encoding="utf-8") as f:
            json.dump(existing, f, indent=2, ensure_ascii=False)

        action_label = "confirmed" if feedback.action == "confirm" else "corrected"
        return FeedbackResponse(
            status="recorded",
            case_id=case_id,
            entity_type=feedback.entity_type,
            entity_name=feedback.entity_name,
            correct_name=feedback.correct_name,
            action=feedback.action,
            message=f"Entity '{feedback.entity_name}' ({feedback.entity_type}) {action_label} for active learning.",
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to record feedback: {exc}")


# ==============================================================================
# Manual / Bulk Analysis Trigger
# ==============================================================================
@router.post("/{case_id}/analyze", response_model=AnalyzeResponse)
async def trigger_case_analysis(
    case_id: str,
    request: Optional[AnalyzeRequest] = None,
    db: AsyncSession = Depends(get_db),
):
    """
    Triggers the full AI analysis pipeline for the case's evidence files via Celery.
    """
    case_res = await db.execute(select(Case).where(Case.id == case_id))
    if not case_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Case not found")

    # Find target evidence file
    query = select(EvidenceFile).where(EvidenceFile.case_id == case_id)
    if request and request.evidence_ids:
        query = query.where(EvidenceFile.id.in_(request.evidence_ids))

    result = await db.execute(query)
    evidence_list = result.scalars().all()

    if not evidence_list:
        raise HTTPException(status_code=400, detail="No evidence files found to analyze in this case")

    # Dispatch analysis for target evidence
    target = evidence_list[0]
    task = run_evidence_analysis.delay(
        case_id=case_id,
        evidence_id=target.id,
        file_path=target.file_path,
        sha256_hash=target.sha256_hash,
        custom_instruction=request.custom_instruction if request else None,
    )

    target.task_id = task.id
    target.analysis_status = "analyzing"
    await db.commit()

    return AnalyzeResponse(
        case_id=case_id,
        task_id=task.id,
        status="QUEUED",
        message=f"Analysis pipeline dispatched for evidence '{target.original_filename}'.",
    )

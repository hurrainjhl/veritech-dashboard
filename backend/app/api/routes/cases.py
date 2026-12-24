import os
import json
import logging
import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.database import get_db
from app.models.sql_models import Case, CaseNote, EvidenceFile, AgentStatus, CaseWorkspace, User, AuditLog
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
    CaseWorkspaceUpdate,
    CaseWorkspaceResponse,
)
from app.core.config import settings
from app.services.file_service import file_service
from app.services.neo4j_service import neo4j_service, Neo4jWriteError
from app.services.parsers import FileDetector
from app.worker.tasks import run_evidence_analysis, process_evidence
from app.api.deps import get_current_user, require_owned_case

router = APIRouter(prefix="/cases", tags=["Case Management & Evidence"])
logger = logging.getLogger(__name__)


# ==============================================================================
# Case CRUD
# ==============================================================================
@router.post("", response_model=CaseResponse, status_code=status.HTTP_201_CREATED)
async def create_case(
    case_in: CaseCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Creates a new forensic investigation case.
    Initializes case root in Neo4j and initializes default agent pipeline status records.
    """
    case = Case(
        id=str(uuid.uuid4()),
        owner_id=current_user.id,
        case_name=case_in.case_name,
        case_number=f"VT-{uuid.uuid4().hex[:10].upper()}",
        investigator=case_in.investigator,
        case_type=case_in.case_type,
        status=case_in.status or "Active",
        priority=case_in.priority,
        classification=case_in.classification,
        description=case_in.description,
    )
    db.add(case)
    await db.commit()
    await db.refresh(case)

    # Neo4j is a separate persistence service: retain the PostgreSQL case if
    # graph initialization is unavailable, but make the failure visible in logs.
    try:
        neo4j_service.create_case_root(case.id, case.case_name)
    except Neo4jWriteError:
        logger.exception(
            "Case %s was created in PostgreSQL, but its Neo4j root was not initialized",
            case.id,
        )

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
    current_user: User = Depends(get_current_user),
):
    """Lists only the authenticated investigator's cases."""
    if limit < 1 or limit > 200 or offset < 0:
        raise HTTPException(status_code=422, detail="Invalid pagination parameters")
    query = (
        select(Case)
        .where(Case.owner_id == current_user.id)
        .order_by(Case.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    if status_filter:
        query = query.where(Case.status == status_filter)
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/{case_id}", response_model=CaseResponse)
async def get_case(
    case_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Fetches a case only when it belongs to the authenticated investigator."""
    return await require_owned_case(db, case_id, current_user)


@router.patch("/{case_id}", response_model=CaseResponse)
async def update_case(
    case_id: str,
    case_in: CaseUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    case = await require_owned_case(db, case_id, current_user)
    for field, value in case_in.model_dump(exclude_unset=True).items():
        setattr(case, field, value)
    await db.commit()
    await db.refresh(case)
    return case


@router.delete("/{case_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_case(
    case_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    case = await require_owned_case(db, case_id, current_user)
    case_dir = os.path.abspath(os.path.join(settings.EVIDENCE_STORAGE_DIR, case_id))
    storage_root = os.path.abspath(settings.EVIDENCE_STORAGE_DIR)
    if os.path.commonpath([case_dir, storage_root]) != storage_root:
        raise HTTPException(status_code=500, detail="Invalid evidence storage path")

    evidence_result = await db.execute(
        select(EvidenceFile).where(EvidenceFile.case_id == case_id)
    )
    evidence_paths = [record.file_path for record in evidence_result.scalars().all()]
    await db.delete(case)
    await db.commit()

    for file_path in evidence_paths:
        try:
            if os.path.isfile(file_path) and os.path.commonpath(
                [os.path.abspath(file_path), case_dir]
            ) == case_dir:
                os.chmod(file_path, 0o600)
                os.remove(file_path)
        except OSError:
            logger.exception("Could not remove evidence file for deleted case %s", case_id)
    if os.path.isdir(case_dir):
        try:
            os.rmdir(case_dir)
        except OSError:
            logger.warning("Evidence directory retained after deleting case %s", case_id)
    return None


@router.get("/{case_id}/workspace", response_model=CaseWorkspaceResponse)
async def get_case_workspace(
    case_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await require_owned_case(db, case_id, current_user)
    result = await db.execute(
        select(CaseWorkspace).where(
            CaseWorkspace.case_id == case_id,
            CaseWorkspace.owner_id == current_user.id,
        )
    )
    workspace = result.scalar_one_or_none()
    if workspace is None:
        return CaseWorkspaceResponse(
            case_id=case_id,
            data={},
            status="empty",
        )
    return CaseWorkspaceResponse(
        case_id=workspace.case_id,
        data=workspace.data,
        updated_at=workspace.updated_at,
        status="saved",
    )


@router.put("/{case_id}/workspace", response_model=CaseWorkspaceResponse)
async def save_case_workspace(
    case_id: str,
    workspace_in: CaseWorkspaceUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await require_owned_case(db, case_id, current_user)
    result = await db.execute(
        select(CaseWorkspace).where(
            CaseWorkspace.case_id == case_id,
            CaseWorkspace.owner_id == current_user.id,
        )
    )
    workspace = result.scalar_one_or_none()
    if workspace is None:
        workspace = CaseWorkspace(
            case_id=case_id,
            owner_id=current_user.id,
            data=workspace_in.data,
        )
        db.add(workspace)
    else:
        workspace.data = workspace_in.data
    await db.commit()
    await db.refresh(workspace)
    return CaseWorkspaceResponse(
        case_id=workspace.case_id,
        data=workspace.data,
        updated_at=workspace.updated_at,
        status="saved",
    )


# ==============================================================================
# Case Notes
# ==============================================================================
@router.get("/{case_id}/notes", response_model=List[CaseNoteResponse])
async def get_case_notes(
    case_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieves all investigator notes recorded for a case."""
    await require_owned_case(db, case_id, current_user)

    result = await db.execute(
        select(CaseNote).where(CaseNote.case_id == case_id).order_by(CaseNote.created_at.asc())
    )
    return result.scalars().all()


@router.post("/{case_id}/notes", response_model=CaseNoteResponse, status_code=status.HTTP_201_CREATED)
async def add_case_note(
    case_id: str,
    note_in: CaseNoteCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Adds a new investigative note to the case record."""
    await require_owned_case(db, case_id, current_user)

    note = CaseNote(
        case_id=case_id,
        author=current_user.username,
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
    current_user: User = Depends(get_current_user),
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
    await require_owned_case(db, case_id, current_user)

    # Save file, enforce read-only and calculate SHA-256
    saved_path, unique_name, file_size, sha256_hash = await file_service.save_evidence_file(file, case_id)

    # STEP 2: Detect file type using FileDetector
    file_detector = FileDetector()
    file_info = file_detector.detect_file_type(saved_path)
    # Never trust the client-supplied Content-Type as the detected MIME type.
    detected_mime = file_info.get('mime_type')
    detected_category = file_info.get('category') or 'unknown'
    validation_status = file_info.get('validation_status', 'unknown')
    is_supported = bool(file_info.get('parser_supported', file_info.get('is_supported', False)))
    should_queue = bool(auto_analyze and validation_status == 'identified' and is_supported)

    # The upload service attempts read-only permissions; record the actual outcome.
    read_only_applied = file_service.set_read_only(saved_path)

    # Record evidence in DB
    safe_filename = os.path.basename(file.filename) if file.filename else unique_name
    evidence_id = str(uuid.uuid4())
    evidence = EvidenceFile(
        id=evidence_id,
        case_id=case_id,
        filename=unique_name,
        original_filename=safe_filename,
        file_path=saved_path,
        file_size_bytes=file_size,
        sha256_hash=sha256_hash,
        mime_type=detected_mime,
        detected_format=file_info.get("detected_format"),
        file_category=detected_category,
        validation_status=validation_status,
        identification_basis=file_info.get("identification_basis"),
        validation_details=file_info.get("validation_details"),
        uploaded_by_user_id=current_user.id,
        read_only_warning=None if read_only_applied else "Read-only permission could not be applied; integrity is still checked by SHA-256.",
        is_read_only=read_only_applied,
        analysis_status=(
            "analyzing" if should_queue else
            "pending" if validation_status == "identified" and is_supported else
            validation_status if validation_status in ("unsupported", "corrupt", "type_mismatch", "unknown", "failed") else
            "unsupported"
        ),
    )
    db.add(evidence)
    db.add(AuditLog(
        case_id=case_id,
        user_id=current_user.id,
        action="evidence_received_and_validated",
        details={
            "evidence_id": evidence_id,
            "original_filename": safe_filename,
            "stored_filename": unique_name,
            "sha256": sha256_hash,
            "file_size_bytes": file_size,
            "detected_mime_type": detected_mime,
            "category": detected_category,
            "detected_format": file_info.get("detected_format"),
            "signature": file_info.get("signature"),
            "validation_status": validation_status,
            "identification_basis": file_info.get("identification_basis"),
            "validation_details": file_info.get("validation_details"),
            "parser_supported": is_supported,
            "read_only_applied": read_only_applied,
        },
    ))
    try:
        await db.commit()
    except Exception:
        await db.rollback()
        try:
            os.chmod(saved_path, 0o600)
            os.remove(saved_path)
        except OSError:
            logger.exception("Could not remove unregistered evidence file %s", saved_path)
        raise
    await db.refresh(evidence)

    task_id = None
    if should_queue:
        # STEP 3: Launch Celery processing pipeline with validated file type info
        try:
            task = process_evidence.delay(
                case_id=case_id,
                evidence_id=evidence.id,
                file_path=saved_path,
                sha256_hash=sha256_hash,
                file_category=detected_category,
                is_supported=is_supported,
            )
        except Exception as exc:
            evidence.analysis_status = "failed"
            await db.commit()
            logger.exception("Could not queue evidence analysis for case %s", case_id)
            raise HTTPException(
                status_code=503,
                detail="Evidence was stored, but the analysis task could not be queued.",
            ) from exc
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
        message=(
            f"Evidence secured with SHA-256. File type: {detected_category}. "
            f"Validation: {validation_status}. "
            f"{'Parsing queued.' if should_queue else 'Parsing was not queued.' if not is_supported else 'Manual analysis required.'}"
        ),
    )


@router.post("/{case_id}/evidence/batch")
async def upload_evidence_batch(
    case_id: str,
    files: List[UploadFile] = File(..., description="Evidence files to ingest independently"),
    auto_analyze: bool = Form(True, description="Queue supported evidence for server-side analysis"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Upload multiple evidence files with an independent outcome for each file.

    Each file uses the same validation, SHA-256, read-only, audit and queueing
    path as the single-file endpoint. A failure for one file does not prevent
    later files from being attempted.
    """
    if not files:
        raise HTTPException(status_code=422, detail="At least one evidence file is required")
    if len(files) > 100:
        raise HTTPException(status_code=422, detail="A batch may contain at most 100 files")

    # Verify case ownership before processing any file in the batch.
    await require_owned_case(db, case_id, current_user)

    results = []
    for uploaded_file in files:
        filename = os.path.basename(uploaded_file.filename or "unnamed")
        try:
            result = await upload_evidence(
                case_id,
                uploaded_file,
                auto_analyze,
                db,
                current_user,
            )
            results.append({
                "filename": filename,
                "status": "uploaded",
                "file_id": result.file_id,
                "sha256_hash": result.sha256_hash,
                "file_size_bytes": result.file_size_bytes,
                "task_id": result.task_id,
                "message": result.message,
            })
        except HTTPException as exc:
            await db.rollback()
            # The single-file route can return 503 after the evidence row and
            # original bytes have already been committed, when only Celery
            # dispatch fails. Preserve that distinction in the batch receipt.
            stored_but_not_queued = (
                exc.status_code == 503
                and isinstance(exc.detail, str)
                and "evidence was stored" in exc.detail.lower()
            )
            results.append({
                "filename": filename,
                "status": "stored_analysis_failed" if stored_but_not_queued else "failed",
                "stored": stored_but_not_queued,
                "http_status": exc.status_code,
                "message": exc.detail,
            })
        except Exception:
            await db.rollback()
            logger.exception(
                "Unexpected batch evidence upload failure for case %s, file %s",
                case_id,
                filename,
            )
            results.append({
                "filename": filename,
                "status": "failed",
                "http_status": 500,
                "message": "Unexpected error while ingesting this evidence file.",
            })

    uploaded = sum(
        1 for item in results
        if item["status"] in ("uploaded", "stored_analysis_failed")
    )
    failed = sum(1 for item in results if item["status"] == "failed")
    return {
        "case_id": case_id,
        "total_files": len(results),
        "uploaded_files": uploaded,
        "failed_files": failed,
        "results": results,
    }


@router.get("/{case_id}/evidence", response_model=List[EvidenceFileResponse])
async def list_case_evidence(
    case_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lists all secured evidence files attached to this case."""
    await require_owned_case(db, case_id, current_user)
    result = await db.execute(
        select(EvidenceFile).where(EvidenceFile.case_id == case_id).order_by(EvidenceFile.uploaded_at.desc())
    )
    return result.scalars().all()


@router.get("/{case_id}/evidence/{evidence_id}/status")
async def get_evidence_processing_status(
    case_id: str,
    evidence_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Get the processing status of an evidence file.
    Returns task status and parsed data location.
    """
    await require_owned_case(db, case_id, current_user)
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
        "detected_format": evidence.detected_format,
        "file_category": evidence.file_category,
        "validation_status": evidence.validation_status,
        "identification_basis": evidence.identification_basis,
        "validation_details": evidence.validation_details,
        "is_read_only": evidence.is_read_only,
        "read_only_warning": evidence.read_only_warning,
    }


@router.get("/{case_id}/summary")
async def get_case_summary(
    case_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Get aggregated summary of all evidence files for a case.
    Reads all summary JSON files from storage/evidence/parsed/ safely.
    """
    try:
        await require_owned_case(db, case_id, current_user)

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
        for evidence in evidence_files:
            summary_file = os.path.join(parsed_dir, f"{evidence.id}_summary.json")
            uploaded_iso = evidence.uploaded_at.isoformat() if evidence.uploaded_at else None

            if os.path.exists(summary_file):
                with open(summary_file, "r", encoding="utf-8") as f:
                    summary_data = json.load(f)
                if not isinstance(summary_data, dict):
                    raise ValueError(f"Summary must be a JSON object: {summary_file}")

                summary_data["evidence_id"] = evidence.id
                summary_data["original_filename"] = evidence.original_filename
                summary_data["uploaded_at"] = uploaded_iso
                summary_data["analysis_status"] = evidence.analysis_status
                summary_data.setdefault("suspicious_text_found", [])
                summary_data.setdefault("ip_addresses_found", [])
                summary_data.setdefault("locations_found", [])
                summaries.append(summary_data)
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
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        logger.exception("Could not load summary data for case %s", case_id)
        raise HTTPException(status_code=500, detail="Unable to load case summary data") from exc


@router.post("/{case_id}/feedback", response_model=FeedbackResponse)
async def submit_active_learning_feedback(
    case_id: str,
    feedback: FeedbackCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Persist analyst-reviewed labels for future evidence analysis."""
    await require_owned_case(db, case_id, current_user)
    from app.services.active_learning_service import active_learning_service

    try:
        entry = active_learning_service.record_feedback(
            case_id=case_id,
            author=current_user.username,
            entity_type=feedback.entity_type,
            entity_name=feedback.entity_name,
            correct_name=feedback.correct_name,
            action=feedback.action,
        )
    except (OSError, ValueError) as exc:
        logger.exception("Could not record active-learning feedback for case %s", case_id)
        raise HTTPException(status_code=500, detail="Unable to persist analyst feedback") from exc

    action_label = "confirmed" if feedback.action == "confirm" else "corrected"
    return FeedbackResponse(
        status="recorded",
        case_id=case_id,
        entity_type=feedback.entity_type,
        entity_name=feedback.entity_name,
        correct_name=feedback.correct_name,
        action=feedback.action,
        message=f"Feedback {action_label} and queued as a reviewed learning example for future analysis.",
    )


# ==============================================================================
# Manual / Bulk Analysis Trigger
# ==============================================================================
@router.post("/{case_id}/analyze", response_model=AnalyzeResponse)
async def trigger_case_analysis(
    case_id: str,
    request: Optional[AnalyzeRequest] = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Triggers the full AI analysis pipeline for the case's evidence files via Celery.
    """
    await require_owned_case(db, case_id, current_user)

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

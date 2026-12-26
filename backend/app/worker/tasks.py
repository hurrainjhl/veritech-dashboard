import asyncio
import os
import json
import zipfile
import tempfile
import shutil
import logging
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Dict, Any
from celery import shared_task
from app.core.celery_app import celery_app
from app.core.config import settings
from app.services.file_service import file_service
from app.services.neo4j_service import neo4j_service
from app.services.ai_service import ai_service
from app.services.active_learning_service import active_learning_service
from app.services.report_service import report_service

logger = logging.getLogger(__name__)

REGISTERED_AGENT_NAMES = (
    "Entity Extraction",
    "Timeline Reconstruction",
    "Communication Analysis",
    "Location Analysis",
    "Financial Analysis",
    "Steganography Analysis",
    "Encrypted File Analysis",
    "Vault App Analysis",
)

# Import parsers from Module 1
from app.services.parsers import (
    FileDetector,
    TextParser,
    EmailParser,
    ImageParser,
    EncryptedParser,
    OfficeParser,
)

# Import agents from Module 2
from app.services.agents import (
    EntityAgent,
    TimelineAgent,
    CommunicationAgent,
    LocationAgent,
    FinancialAgent,
    SteganographyAgent,
    EncryptedFileAgent,
    VaultAppAgent,
)

# Synchronous DB session support for Celery worker
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.models.sql_models import EvidenceFile, AgentStatus, CrossCaseAlert, Case, AuditLog

sync_db_url = settings.DATABASE_URL.replace("postgresql+asyncpg://", "postgresql+psycopg2://")
sync_engine = create_engine(sync_db_url, pool_pre_ping=True)
SyncSessionLocal = sessionmaker(bind=sync_engine, expire_on_commit=False)


def _require_parsed_evidence(
    parsed_files: List[Dict[str, Any]],
    parse_failures: List[Dict[str, Any]],
    examined_count: int,
) -> None:
    """Prevent an empty/fully failed archive from being reported as analyzed."""
    if parsed_files:
        return
    failure_summary = "; ".join(
        f"{item.get('source_file', 'unknown')}: {item.get('error', 'parse failed')}"
        for item in parse_failures[:10]
    ) or "The archive contained no supported files."
    raise ValueError(
        f"No evidence files could be parsed from this upload "
        f"({examined_count} file(s) examined). {failure_summary}"
    )


def _agent_result_is_applicable(result: Dict[str, Any]) -> bool:
    findings = result.get("findings")
    return not (isinstance(findings, dict) and findings.get("applicable") is False)


def _should_replace_agent_result(current: Any, candidate: Any) -> bool:
    """Prefer a successful, applicable result over a skip or failed result."""
    if not isinstance(current, dict):
        return True
    if not isinstance(candidate, dict) or not candidate.get("success"):
        return False
    if not current.get("success"):
        return True
    return not _agent_result_is_applicable(current) and _agent_result_is_applicable(candidate)


def _merge_agent_result_aggregates(
    agent_results: Dict[str, Any],
    per_file_results: Dict[str, List[Dict[str, Any]]],
    aggregates: Dict[str, Any],
) -> None:
    """Attach every per-file execution and merge supported case-upload findings."""
    for agent_key, file_results in per_file_results.items():
        result = agent_results.get(agent_key)
        if isinstance(result, dict):
            result["per_file_results"] = file_results
            result["files_analyzed"] = len(file_results)

    def findings_for(agent_key: str):
        result = agent_results.get(agent_key)
        if not isinstance(result, dict) or not result.get("success"):
            return None
        findings = result.get("findings")
        if not isinstance(findings, dict):
            findings = {}
            result["findings"] = findings
        return findings

    entity_findings = findings_for("entity")
    if entity_findings is not None and aggregates.get("entity_records"):
        entity_findings["entities"] = aggregates.get("entities", {})
        entity_findings["entity_records"] = aggregates["entity_records"]
        entity_findings["total_entities"] = len(aggregates["entity_records"])

    timeline_findings = findings_for("timeline")
    if timeline_findings is not None:
        events = aggregates.get("timeline_events", [])
        timeline_findings["timeline_events"] = events
        timeline_findings["total_events"] = len(events)
        if events:
            timeline_findings["applicable"] = True
            timeline_findings["message"] = None

    communication_findings = findings_for("communication")
    if communication_findings is not None:
        indicators = aggregates.get("communication_indicators", [])
        quotes = aggregates.get("suspicious_text", [])
        categories = list(dict.fromkeys(
            item.get("category") for item in indicators
            if isinstance(item, dict) and isinstance(item.get("category"), str)
        ))
        communication_findings["threat_indicators"] = indicators
        communication_findings["suspicious_text"] = quotes
        communication_findings["keywords_found"] = categories
        communication_findings["behavioral_indicators"] = categories
        communication_findings["threat_assessment_status"] = (
            "review_required" if indicators
            else "no_configured_indicators" if aggregates.get("communication_assessed")
            else "not_assessed"
        )

    location_findings = findings_for("location")
    if location_findings is not None:
        location_findings["locations_found"] = aggregates.get("agent_locations", [])
        location_findings["case_upload_geospatial_analysis"] = aggregates.get("location_analysis", {})
        location_findings["gps_records_in_upload"] = len(aggregates.get("location_records", []))

    financial_findings = findings_for("financial")
    if financial_findings is not None:
        transactions = aggregates.get("financial_transactions", [])
        anomalies = aggregates.get("financial_anomalies", [])
        financial_findings["transactions"] = transactions
        financial_findings["transactions_found"] = len(transactions)
        financial_findings["anomalies"] = anomalies
        financial_findings["anomalies_detected"] = len(anomalies)
        financial_findings["case_upload_transaction_analysis"] = aggregates.get("financial_analysis", {})
        financial_findings["transactions_across_upload"] = len(transactions)

    steganography_findings = findings_for("steganography")
    if steganography_findings is not None:
        indicators = aggregates.get("steganography_indicators", [])
        steganography_findings["indicators"] = indicators
        steganography_findings["indicator_count"] = len(indicators)
        steganography_findings["has_indicators"] = bool(indicators)
        steganography_findings["observations"] = aggregates.get("steganography_observations", [])

    vault_findings = findings_for("vault_app")
    if vault_findings is not None:
        indicators = aggregates.get("vault_indicators", [])
        vault_findings["indicators"] = indicators
        vault_findings["app_data_found"] = bool(indicators)


def _get_task_evidence(db, case_id: str, evidence_id: str):
    """Resolve a queued task against authoritative case/evidence rows.

    Redis can retain messages from an older database or storage location. Never
    trust the task payload alone to mutate a case or process an arbitrary path.
    """
    evidence = db.query(EvidenceFile).filter(EvidenceFile.id == evidence_id).first()
    if evidence is None:
        return None, "Queued task has no matching persisted evidence record; stale task ignored."
    if str(evidence.case_id) != str(case_id):
        return None, "Queued task case ID does not match the persisted evidence record; task ignored."
    case_exists = db.query(Case.id).filter(Case.id == case_id).first()
    if case_exists is None:
        return None, "Queued task references a case that no longer exists; task ignored."
    return evidence, None


def _resolve_evidence_path(evidence: EvidenceFile) -> str:
    """Resolve only the path recorded for this evidence, with a case-scoped fallback."""
    backend_root = Path(__file__).resolve().parents[2]
    candidates = []
    stored_path = str(evidence.file_path or "").strip()
    if stored_path:
        raw_path = Path(stored_path)
        candidates.append(raw_path if raw_path.is_absolute() else backend_root / raw_path)

    storage_root = Path(settings.EVIDENCE_STORAGE_DIR)
    if not storage_root.is_absolute():
        storage_root = backend_root / storage_root
    stored_name = Path(str(evidence.filename or "")).name
    if stored_name:
        candidates.append(storage_root / str(evidence.case_id) / stored_name)

    checked = set()
    for candidate in candidates:
        normalized = candidate.resolve(strict=False)
        if str(normalized) in checked:
            continue
        checked.add(str(normalized))
        if normalized.is_file():
            return str(normalized)

    raise FileNotFoundError(
        "Persisted evidence file is missing. Checked the database file_path and "
        f"case-scoped storage location for evidence {evidence.id}."
    )


def _mark_unfinished_agents(
    db,
    case_id: str,
    details: str,
    failed_agent: str = None,
):
    """Give every registered agent a truthful terminal state after a pipeline stop."""
    for agent_name in REGISTERED_AGENT_NAMES:
        existing = (
            db.query(AgentStatus)
            .filter(AgentStatus.case_id == case_id, AgentStatus.agent_name == agent_name)
            .first()
        )
        # A previous evidence item may already have completed this case-level agent.
        if existing and existing.status == "completed":
            continue
        status = "failed" if agent_name == failed_agent else "skipped"
        _update_agent_status_sync(db, case_id, agent_name, status, details)


def _record_evidence_audit_event(db, case_id: str, evidence_id: str, action: str, details: Dict[str, Any] = None):
    """Append an audit event only while its parent case still exists."""
    try:
        if db.query(Case.id).filter(Case.id == case_id).first() is None:
            logger.warning("Skipping audit event %s for missing case %s", action, case_id)
            return
        db.add(AuditLog(
            case_id=case_id,
            user_id=None,
            action=action,
            details={"evidence_id": evidence_id, **(details or {})},
        ))
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Could not record evidence audit event %s for %s", action, evidence_id)


class _Neo4jWriteTracker:
    """Track graph writes without allowing one failed write to hide later outcomes."""

    def __init__(self, service):
        self._service = service
        self.stats = {
            "status": "pending",
            "attempted": 0,
            "succeeded": 0,
            "failed": 0,
            "errors": [],
        }

    def __getattr__(self, method_name):
        method = getattr(self._service, method_name)

        def tracked_write(*args, **kwargs):
            self.stats["attempted"] += 1
            try:
                result = method(*args, **kwargs)
                self.stats["succeeded"] += 1
                return result
            except Exception as exc:
                self.stats["failed"] += 1
                if len(self.stats["errors"]) < 20:
                    self.stats["errors"].append({
                        "operation": method_name,
                        "error": str(exc)[:500],
                    })
                logger.exception("Neo4j graph write failed during %s", method_name)
                return None

        return tracked_write


@celery_app.task(bind=True, name="app.worker.tasks.run_evidence_analysis")
def run_evidence_analysis(
    self,
    case_id: str,
    evidence_id: str,
    file_path: str,
    sha256_hash: str,
    custom_instruction: str = None,
):
    """
    Core Forensic Pipeline Celery Task:
    1. INGEST: Read file and re-verify SHA-256 chain-of-custody.
    2. AI ANALYSIS: Perform evidence-grounded extraction with local Ollama.
    3. GRAPH CONSTRUCTION: Ingest nodes and relationships into Neo4j.
    4. CROSS-CASE MATCHING: Detect overlapping phones, emails, or crypto wallets across cases.
    5. REPORT GENERATION: Produce court-ready PDF and JSON forensic reports.
    """
    db = SyncSessionLocal()
    task_id = self.request.id

    try:
        # ----------------------------------------------------------------------
        # STEP 1: Ingest & Chain of Custody Verification
        # ----------------------------------------------------------------------
        evidence, stale_reason = _get_task_evidence(db, case_id, evidence_id)
        if evidence is None:
            logger.warning("Ignoring stale evidence task %s: %s", task_id, stale_reason)
            return {"status": "ignored", "case_id": case_id, "evidence_id": evidence_id, "message": stale_reason}
        file_path = _resolve_evidence_path(evidence)
        sha256_hash = evidence.sha256_hash

        self.update_state(
            state="PROGRESS",
            meta={"progress": 15, "step": "Verifying SHA-256 chain of custody and ingesting file"},
        )
        _update_agent_status_sync(db, case_id, "Entity Extraction", "running", "Ingesting file")

        # Verify hash matches the authoritative upload record
        if not file_service.verify_file_integrity(file_path, sha256_hash):
            raise ValueError("Chain of custody breach: computed SHA-256 does not match original record!")

        # Read text or preview content
        raw_text = ""
        try:
            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                if os.path.splitext(file_path)[1].lower() == ".json":
                    # Preserve complete JSON so large structured datasets remain parseable.
                    raw_text = f.read()
                else:
                    raw_text = f.read(50000)  # Read up to 50KB for text evidence.
        except Exception:
            raw_text = f"Binary forensic artifact: {os.path.basename(file_path)}"

        # ----------------------------------------------------------------------
        # STEP 2: Local Ollama evidence extraction
        # ----------------------------------------------------------------------
        self.update_state(
            state="PROGRESS",
            meta={"progress": 40, "step": "Running AI forensic inference and entity extraction"},
        )
        _update_agent_status_sync(db, case_id, "Timeline Reconstruction", "running", "Reconstructing timeline")

        # Run async AI extraction inside event loop
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        # Apply only prior analyst-reviewed labels as bounded learning context.
        # The current upload's evidence remains the source of truth; feedback never
        # creates an entity/finding without a supporting quote in this evidence.
        learning_examples = active_learning_service.get_examples(case_id, limit=25)
        analysis_data = loop.run_until_complete(
            ai_service.analyze_evidence_text(
                raw_text,
                os.path.basename(file_path),
                learning_examples=learning_examples,
            )
        )
        loop.close()

        _update_agent_status_sync(db, case_id, "Entity Extraction", "completed", "Entities extracted")

        # ----------------------------------------------------------------------
        # STEP 3: Knowledge Graph Construction in Neo4j
        # ----------------------------------------------------------------------
        self.update_state(
            state="PROGRESS",
            meta={"progress": 65, "step": "Constructing Neo4j Knowledge Graph"},
        )
        case_obj = db.query(Case).filter(Case.id == case_id).first()
        case_name = case_obj.case_name if case_obj else f"Case {case_id}"
        investigator = case_obj.investigator if case_obj else "Investigator"

        # Ensure Root Case Node exists in Neo4j
        neo4j_service.create_case_root(case_id, case_name)

        # Ingest extracted entities into Neo4j
        for ent in analysis_data.get("entities", []):
            neo4j_service.add_entity(
                case_id=case_id,
                entity_id=ent.get("id"),
                entity_name=ent.get("name"),
                entity_type=ent.get("type", "Entity"),
                properties=ent.get("properties", {}),
            )

        # Ingest relationships into Neo4j
        for rel in analysis_data.get("relationships", []):
            neo4j_service.add_relationship(
                case_id=case_id,
                source_id=rel.get("source"),
                target_id=rel.get("target"),
                relationship_type=rel.get("label", "RELATED_TO"),
                properties=rel.get("properties", {}),
            )

        _update_agent_status_sync(db, case_id, "Timeline Reconstruction", "completed", "Timeline extracted")

        # ----------------------------------------------------------------------
        # STEP 4: Cross-Case Intelligence & Alerts Detection
        # ----------------------------------------------------------------------
        self.update_state(
            state="PROGRESS",
            meta={"progress": 80, "step": "Checking cross-case correlation and alerts"},
        )
        matches = neo4j_service.find_cross_case_matches()
        for match in matches:
            # Check if alert already logged
            existing = (
                db.query(CrossCaseAlert)
                .filter(CrossCaseAlert.entity_value == match["entity_value"])
                .first()
            )
            if not existing:
                new_alert = CrossCaseAlert(
                    alert_type="Cross-Case Entity Match",
                    description=match["description"],
                    entity_type=match["entity_type"],
                    entity_value=match["entity_value"],
                    matched_case_ids=match["matched_case_ids"],
                    severity="High",
                )
                db.add(new_alert)
                db.commit()

        # ----------------------------------------------------------------------
        # STEP 5: Report Generation (PDF & JSON)
        # ----------------------------------------------------------------------
        self.update_state(
            state="PROGRESS",
            meta={"progress": 90, "step": "Generating forensic reports and court summaries"},
        )
        json_path = report_service.generate_json_report(case_id, case_name, analysis_data)
        pdf_path = report_service.generate_pdf_report(case_id, case_name, investigator, analysis_data)

        # Mark evidence status completed in PostgreSQL
        evidence = db.query(EvidenceFile).filter(EvidenceFile.id == evidence_id).first()
        if evidence:
            evidence.analysis_status = "completed"
            db.commit()

        final_result = {
            "status": "completed",
            "case_id": case_id,
            "evidence_id": evidence_id,
            "entities_found": len(analysis_data.get("entities", [])),
            "relationships_found": len(analysis_data.get("relationships", [])),
            "timeline_events": len(analysis_data.get("timeline", [])),
            "json_report_path": json_path,
            "pdf_report_path": pdf_path,
            "summary": analysis_data.get("summary", "Analysis finished successfully."),
        }

        self.update_state(
            state="SUCCESS",
            meta={"progress": 100, "step": "Analysis complete", "result": final_result},
        )
        return final_result

    except Exception as exc:
        print(f"[Worker Error] Pipeline failed on task {task_id}: {exc}")
        # Mark failure on evidence record
        try:
            ev = db.query(EvidenceFile).filter(EvidenceFile.id == evidence_id).first()
            if ev:
                ev.analysis_status = "failed"
                db.commit()
            _record_evidence_audit_event(
                db, case_id, evidence_id, "evidence_processing_failed",
                {"error": str(exc)[:1000]},
            )
            _mark_unfinished_agents(
                db,
                case_id,
                f"Not run because evidence processing failed: {str(exc)[:500]}",
                failed_agent="Entity Extraction",
            )
        except Exception:
            db.rollback()
            logger.exception("Could not persist failure state for task %s", task_id)

        # Let Celery serialize the original exception into its standard result envelope.
        raise
    finally:
        db.close()


def _update_agent_status_sync(db, case_id: str, agent_name: str, status: str, details: str = None):
    """Update a case-scoped agent state without creating orphan foreign keys."""
    try:
        if db.query(Case.id).filter(Case.id == case_id).first() is None:
            logger.warning("Skipping agent status update for missing case %s (%s)", case_id, agent_name)
            return False
        record = (
            db.query(AgentStatus)
            .filter(AgentStatus.case_id == case_id, AgentStatus.agent_name == agent_name)
            .first()
        )
        if record:
            record.status = status
            record.details = details
            record.updated_at = datetime.now(timezone.utc)
        else:
            db.add(AgentStatus(
                case_id=case_id,
                agent_name=agent_name,
                status=status,
                details=details,
            ))
        db.commit()
        return True
    except Exception:
        db.rollback()
        logger.exception("Could not update agent status %s for case %s", agent_name, case_id)
        return False


@celery_app.task(bind=True, name="app.worker.tasks.process_evidence")
def process_evidence(
    self,
    case_id: str,
    evidence_id: str,
    file_path: str,
    sha256_hash: str,
    file_category: str = None,
    is_supported: bool = True,
):
    """
    Evidence Processing Pipeline with ZIP/Folder Support:
    1. DETECT: Identify file type using FileDetector
    2. EXTRACT: If ZIP, extract all files to temporary directory
    3. PARSE: Route each file to appropriate parser
    4. EXTRACT CONTENT: Extract actual text content from files
    5. PREPARE: Format data for AI agents (Module 2)
    6. STORE: Save parsed results and summaries
    """
    db = SyncSessionLocal()
    task_id = self.request.id
    temp_extract_dir = None

    try:
        # ----------------------------------------------------------------------
        # STEP 1: Verify file integrity and existence
        # ----------------------------------------------------------------------
        evidence, stale_reason = _get_task_evidence(db, case_id, evidence_id)
        if evidence is None:
            logger.warning("Ignoring stale evidence task %s: %s", task_id, stale_reason)
            return {"status": "ignored", "case_id": case_id, "evidence_id": evidence_id, "message": stale_reason}
        file_path = _resolve_evidence_path(evidence)
        sha256_hash = evidence.sha256_hash

        self.update_state(
            state="PROGRESS",
            meta={"progress": 10, "step": "Verifying file integrity"},
        )

        # Verify SHA-256 chain of custody
        if not file_service.verify_file_integrity(file_path, sha256_hash):
            raise ValueError("Chain of custody breach: SHA-256 mismatch!")
        
        _update_agent_status_sync(db, case_id, "Entity Extraction", "running", "Detecting file type")
        
        # ----------------------------------------------------------------------
        # STEP 2: Detect file type and handle ZIP files
        # ----------------------------------------------------------------------
        self.update_state(
            state="PROGRESS",
            meta={"progress": 20, "step": "Detecting file type and extracting archives"},
        )
        
        file_detector = FileDetector(check_runtime_dependencies=True)
        file_info = file_detector.detect_file_type(file_path)

        # Re-identify from the stored bytes. Do not trust the upload filename or
        # stale caller-supplied category as the parser-selection authority.
        category = file_info.get("category") or "unknown"
        mime_type = file_info.get("mime_type")
        extension = file_info.get("extension", "")
        validation_status = file_info.get("validation_status", "unknown")
        supported = bool(file_info.get("parser_supported", file_info.get("is_supported", False)))

        print(f"[Parser Pipeline] File: {os.path.basename(file_path)}")
        print(f"[Parser Pipeline] Category: {category}, MIME: {mime_type}, Extension: {extension}")
        print(f"[Parser Pipeline] Validation: {validation_status}, Parser supported: {supported}")
        _record_evidence_audit_event(
            db, case_id, evidence_id, "evidence_content_validated",
            {
                "validation_status": validation_status,
                "detected_format": file_info.get("detected_format"),
                "category": category,
                "mime_type": mime_type,
                "parser_supported": supported,
            },
        )

        # Stop before extraction or agent execution for unknown, corrupt,
        # mismatched or recognized-but-unsupported evidence.
        if validation_status != "identified" or not supported:
            evidence = db.query(EvidenceFile).filter(EvidenceFile.id == evidence_id).first()
            if evidence:
                evidence.analysis_status = (
                    validation_status if validation_status in
                    ("unsupported", "corrupt", "type_mismatch", "unknown", "failed")
                    else "unsupported"
                )
                evidence.detected_format = file_info.get("detected_format")
                evidence.file_category = category
                evidence.validation_status = validation_status
                evidence.identification_basis = file_info.get("identification_basis")
                evidence.validation_details = file_info.get("validation_details")
                db.commit()
            skip_reason = (
                f"Not run because evidence validation is {validation_status}: "
                f"{file_info.get('validation_details') or 'parser unavailable'}"
            )
            _mark_unfinished_agents(db, case_id, skip_reason)
            _record_evidence_audit_event(
                db, case_id, evidence_id, "evidence_processing_not_started",
                {"reason": validation_status, "parser_supported": False},
            )
            result = {
                "status": evidence.analysis_status if evidence else validation_status,
                "case_id": case_id,
                "evidence_id": evidence_id,
                "file_name": os.path.basename(file_path),
                "file_category": category,
                "mime_type": mime_type,
                "detected_format": file_info.get("detected_format"),
                "validation_status": validation_status,
                "parser_supported": False,
                "message": file_info.get("validation_details") or "No compatible parser is available.",
                "agent_analysis": "not_run",
                "encryption_status": "not_assessed",
            }
            self.update_state(
                state="SUCCESS",
                meta={"progress": 100, "step": "Evidence identified; parsing not performed", "result": result},
            )
            return result

        # Check if it's a ZIP archive (do NOT treat .docx/.xlsx/.pptx as zip)
        is_office_ext = extension.lower() in {"docx", "xlsx", "xlsm", "pptx"}
        is_e01 = extension.lower() in {"e01", "ex01"} or category == "disk_image"
        is_zip = not is_office_ext and not is_e01 and (
            category == "archive" or extension.lower() == "zip" or "zip" in str(mime_type).lower()
        )
        files_to_process: List[str] = []
        file_rel_paths: Dict[str, str] = {}
        temp_extract_dir = None
        disk_image_analysis = None

        if is_e01:
            temp_extract_dir = tempfile.mkdtemp(prefix="veritech_e01_")
            from app.services.parsers.e01_disk_image_parser import E01DiskImageParser
            disk_image_analysis = E01DiskImageParser().extract(file_path, temp_extract_dir)
            for item in disk_image_analysis.get("extracted_files", []):
                extracted_path = os.path.abspath(os.path.join(temp_extract_dir, *item["path"].split("/")))
                if os.path.commonpath([extracted_path, os.path.abspath(temp_extract_dir)]) != os.path.abspath(temp_extract_dir):
                    raise ValueError("Unsafe E01 extraction path")
                if os.path.isfile(extracted_path):
                    files_to_process.append(extracted_path)
                    file_rel_paths[extracted_path] = item["path"]
            if not files_to_process:
                raise ValueError("E01 image produced no extracted files; check segments, partitions and filesystem support.")
        elif is_zip:
            print(f"[ZIP Extraction] Detected ZIP archive, extracting...")
            self.update_state(
                state="PROGRESS",
                meta={"progress": 25, "step": "Extracting ZIP archive"},
            )
            
            temp_extract_dir = tempfile.mkdtemp(prefix="veritech_zip_")
            temp_root = os.path.abspath(temp_extract_dir)
            
            try:
                with zipfile.ZipFile(file_path, 'r') as zip_ref:
                    for info in zip_ref.infolist():
                        if info.is_dir():
                            continue
                        # Normalize archive member path and skip macOS metadata
                        member_name = info.filename.replace("\\", "/")
                        if not member_name or member_name.startswith("__MACOSX/") or "/._" in member_name or os.path.basename(member_name).startswith("._"):
                            continue

                        safe_parts = [p for p in member_name.split("/") if p and p not in (".", "..")]
                        if not safe_parts:
                            continue

                        extracted_path = os.path.abspath(os.path.join(temp_root, *safe_parts))
                        if not extracted_path.startswith(temp_root):
                            continue  # Prevent zip-slip outside temp_root

                        os.makedirs(os.path.dirname(extracted_path), exist_ok=True)
                        # Read raw binary bytes directly from ZIP archive
                        binary_bytes = zip_ref.read(info.filename)
                        with open(extracted_path, "wb") as out_f:
                            out_f.write(binary_bytes)

                        files_to_process.append(extracted_path)
                        file_rel_paths[extracted_path] = "/".join(safe_parts)
                
                print(f"[ZIP Extraction] Extracted {len(files_to_process)} files from archive")
                
            except zipfile.BadZipFile:
                raise ValueError(f"Invalid ZIP file: {os.path.basename(file_path)}")
        else:
            # Single file
            files_to_process = [file_path]
            file_rel_paths[file_path] = os.path.basename(file_path)
        
        # ----------------------------------------------------------------------
        # STEP 3: Parse all files
        # ----------------------------------------------------------------------
        self.update_state(
            state="PROGRESS",
            meta={"progress": 40, "step": f"Parsing {len(files_to_process)} file(s)"},
        )
        
        all_parsed_data = []
        parse_failures: List[Dict[str, Any]] = []
        all_text_content = []
        all_ips_found = []
        all_locations_found = []
        suspicious_texts = []
        
        total_files = max(len(files_to_process), 1)
        for idx, current_file_path in enumerate(files_to_process):
            progress = 40 + int((idx / total_files) * 30)
            self.update_state(
                state="PROGRESS",
                meta={"progress": progress, "step": f"Parsing file {idx+1}/{len(files_to_process)}"},
            )
            
            # Detect type for each file
            current_file_info = file_detector.detect_file_type(current_file_path)
            current_category = current_file_info.get('category', 'unknown')
            rel_name = file_rel_paths.get(current_file_path, os.path.basename(current_file_path))
            
            print(f"[Parser {idx+1}/{len(files_to_process)}] {rel_name} ({current_file_info.get('file_size', 0)} B) -> {current_category}")
            
            # Route to parser
            parsed_data = _parse_single_file(current_file_path, current_category)
            
            if parsed_data and parsed_data.get('success'):
                parsed_data["source_file"] = rel_name
                all_parsed_data.append({
                    "file_name": os.path.basename(current_file_path),
                    "source_file": rel_name,
                    "category": current_category,
                    "file_size": current_file_info.get("file_size", 0),
                    "parsed_data": parsed_data
                })
                
                # Extract text content for analysis
                text_content = _extract_text_content(parsed_data, current_category)
                if text_content:
                    all_text_content.append(text_content)
                
                # Collect parser-derived IP candidates alongside agent findings.
                ips = _extract_ips_basic(text_content)
                all_ips_found.extend(ips)
                
                # Extract locations from images (GPS)
                if current_category == "image" and parsed_data.get('gps'):
                    gps = parsed_data.get('gps', {})
                    if gps.get('latitude') is not None and gps.get('longitude') is not None:
                        all_locations_found.append({
                            "source": rel_name,
                            "latitude": gps['latitude'],
                            "longitude": gps['longitude'],
                            "location_string": gps.get('location_string'),
                            "type": "gps_exif"
                        })
            else:
                parse_failures.append({
                    "source_file": rel_name,
                    "category": current_category,
                    "error": str(
                        (parsed_data or {}).get("error")
                        or (parsed_data or {}).get("parse_error")
                        or "Parser did not return a successful result."
                    )[:1000],
                })
                logger.warning(
                    "[Parser Pipeline] Member could not be parsed: %s (%s)",
                    rel_name,
                    parse_failures[-1]["error"],
                )

        _require_parsed_evidence(
            all_parsed_data,
            parse_failures,
            len(files_to_process),
        )

        if parse_failures:
            logger.warning(
                "[Parser Pipeline] Partial parse: %s of %s file(s) failed.",
                len(parse_failures),
                len(files_to_process),
            )

        
        # ----------------------------------------------------------------------
        # STEP 5: Run AI Agents (Module 2) across all parsed files
        # ----------------------------------------------------------------------
        self.update_state(
            state="PROGRESS",
            meta={"progress": 75, "step": "Running AI agents for analysis"},
        )
        
        logger.info(f"[AI Agents] Running 8 agents on {len(all_parsed_data)} parsed file(s)")
        _update_agent_status_sync(db, case_id, "Entity Extraction", "running", "Running AI agents")
        
        # Initialize agents via canonical registry (reuses singleton model loaders)
        from app.services.agent_registry import (
            DISPLAY_NAME_BY_KEY,
            classify_agent_execution_status,
            create_agents,
        )

        for display_name in DISPLAY_NAME_BY_KEY.values():
            _update_agent_status_sync(db, case_id, display_name, "initializing", "Initializing agent")

        agents = create_agents()

        for display_name in DISPLAY_NAME_BY_KEY.values():
            _update_agent_status_sync(db, case_id, display_name, "running", "Analyzing parsed evidence")
        
        agent_results: Dict[str, Any] = {}
        agent_file_results: Dict[str, List[Dict[str, Any]]] = {}
        agent_performance: Dict[str, Dict[str, Any]] = {
            name: {"calls": 0, "failures": 0, "total_seconds": 0.0, "max_seconds": 0.0}
            for name in agents
        }
        all_entity_records: List[Dict[str, Any]] = []
        aggregated_entities: Dict[str, List[Any]] = {
            "emails": [],
            "ips": [],
            "phones": [],
            "crypto_wallets": [],
            "urls": [],
            "people": [],
            "locations": [],
        }
        aggregated_timeline_events: List[Dict[str, Any]] = []
        communication_indicators: List[Dict[str, Any]] = []
        communication_assessed = False
        aggregated_agent_locations: List[Dict[str, Any]] = []
        aggregated_location_records: List[Dict[str, Any]] = []
        aggregated_financial_transactions: List[Dict[str, Any]] = []
        aggregated_financial_anomalies: List[Dict[str, Any]] = []
        aggregated_steganography_indicators: List[Dict[str, Any]] = []
        aggregated_steganography_observations: List[Dict[str, Any]] = []
        aggregated_vault_indicators: List[Dict[str, Any]] = []

        for parsed_item in all_parsed_data:
            item_data = parsed_item["parsed_data"]
            item_category = parsed_item["category"]
            item_source = parsed_item.get("source_file", parsed_item["file_name"])

            for agent_name, agent in agents.items():
                agent_started = time.perf_counter()
                try:
                    res = agent.analyze(item_data, item_category)
                    if not isinstance(res, dict):
                        raise TypeError(f"{agent_name} returned a non-dictionary result.")
                    raw_findings = res.get("findings")
                    agent_file_results.setdefault(agent_name, []).append({
                        "source_file": item_source,
                        "file_category": item_category,
                        "success": bool(res.get("success")),
                        "confidence": res.get("confidence"),
                        "findings": raw_findings if isinstance(raw_findings, dict) else {},
                        "error": str(res.get("error")) if res.get("error") else None,
                    })
                    if _should_replace_agent_result(agent_results.get(agent_name), res):
                        agent_results[agent_name] = res

                    if res.get("success") and isinstance(res.get("findings"), dict):
                        findings = res["findings"]
                        if agent_name == "entity":
                            for rec in findings.get("entity_records", []):
                                rec_copy = dict(rec)
                                rec_copy.setdefault("source_file", item_source)
                                all_entity_records.append(rec_copy)
                            ents = findings.get("entities", {})
                            for key in ("emails", "ips", "phones", "urls", "people", "locations"):
                                for val in ents.get(key, []):
                                    if val not in aggregated_entities[key]:
                                        aggregated_entities[key].append(val)
                            for w in ents.get("crypto_wallets", []):
                                aggregated_entities["crypto_wallets"].append(w)

                        elif agent_name == "location":
                            for loc in findings.get("locations_found", []):
                                loc_copy = dict(loc)
                                loc_copy.setdefault("source", item_source)
                                loc_copy.setdefault("source_file", item_source)
                                all_locations_found.append(loc_copy)
                                aggregated_agent_locations.append(loc_copy)
                                if (
                                    loc_copy.get("type") == "gps_exif"
                                    and loc_copy.get("latitude") is not None
                                    and loc_copy.get("longitude") is not None
                                ):
                                    parsed_timestamps = item_data.get("timestamps", {})
                                    image_exif = item_data.get("exif", {}) if isinstance(item_data.get("exif"), dict) else {}
                                    gps_metadata = item_data.get("gps", {}) if isinstance(item_data.get("gps"), dict) else {}
                                    source_identity = (
                                        f"{evidence_id}|{item_source}|"
                                        f"{loc_copy.get('latitude')}|{loc_copy.get('longitude')}"
                                    )
                                    import hashlib
                                    observation_digest = hashlib.sha256(source_identity.encode("utf-8")).hexdigest()[:32]
                                    aggregated_location_records.append({
                                        "observation_id": observation_digest,
                                        "latitude": loc_copy.get("latitude"),
                                        "longitude": loc_copy.get("longitude"),
                                        "timestamp": (
                                            gps_metadata.get("timestamp_iso")
                                            or parsed_timestamps.get("datetime_original")
                                            or parsed_timestamps.get("datetime")
                                        ),
                                        "datestamp": gps_metadata.get("datestamp"),
                                        "gps_timestamp": gps_metadata.get("timestamp"),
                                        "raw_gps": gps_metadata.get("raw"),
                                        "device_id": (
                                            loc_copy.get("device_id")
                                            or image_exif.get("BodySerialNumber")
                                            or image_exif.get("CameraSerialNumber")
                                        ),
                                        "accuracy_meters": loc_copy.get("accuracy_meters"),
                                        "location_string": loc_copy.get("location_string"),
                                        "source_file": item_source,
                                        "evidence_id": str(evidence_id),
                                    })

                        elif agent_name == "financial":
                            for transaction in findings.get("transactions", []):
                                if isinstance(transaction, dict):
                                    transaction_copy = dict(transaction)
                                    transaction_copy.setdefault("source_file", item_source)
                                    transaction_copy.setdefault("evidence_id", str(evidence_id))
                                    aggregated_financial_transactions.append(transaction_copy)
                            for anomaly in findings.get("anomalies", []):
                                if isinstance(anomaly, dict):
                                    anomaly_copy = dict(anomaly)
                                    anomaly_copy.setdefault("source_file", item_source)
                                    aggregated_financial_anomalies.append(anomaly_copy)

                        elif agent_name == "communication":
                            assessment_status = findings.get("threat_assessment_status")
                            if assessment_status in {
                                "review_required",
                                "no_configured_indicators",
                            }:
                                communication_assessed = True
                            for indicator in findings.get("threat_indicators", []):
                                if isinstance(indicator, dict):
                                    indicator_copy = dict(indicator)
                                    indicator_copy.setdefault("source_file", item_source)
                                else:
                                    continue
                                if indicator_copy not in communication_indicators:
                                    communication_indicators.append(indicator_copy)
                                    quote = indicator_copy.get("evidence_quote")
                                    if isinstance(quote, str) and quote not in suspicious_texts:
                                        suspicious_texts.append(quote)

                        elif agent_name == "timeline":
                            for ev in findings.get("timeline_events", []):
                                if not isinstance(ev, dict):
                                    continue
                                ev_copy = dict(ev)
                                ev_copy.setdefault("source_file", item_source)
                                aggregated_timeline_events.append(ev_copy)

                        elif agent_name == "steganography":
                            for item in findings.get("indicators", []):
                                if isinstance(item, dict):
                                    item_copy = dict(item)
                                    item_copy.setdefault("source_file", item_source)
                                    aggregated_steganography_indicators.append(item_copy)
                            for item in findings.get("observations", []):
                                if isinstance(item, dict):
                                    item_copy = dict(item)
                                    item_copy.setdefault("source_file", item_source)
                                    aggregated_steganography_observations.append(item_copy)

                        elif agent_name == "vault_app":
                            for item in findings.get("indicators", []):
                                if isinstance(item, dict):
                                    item_copy = dict(item)
                                    item_copy.setdefault("source_file", item_source)
                                    aggregated_vault_indicators.append(item_copy)
                except Exception as e:
                    logger.error(f"[{agent_name}] Error on {item_source}: {e}")
                    agent_performance[agent_name]["failures"] += 1
                    agent_file_results.setdefault(agent_name, []).append({
                        "source_file": item_source,
                        "file_category": item_category,
                        "success": False,
                        "confidence": None,
                        "findings": {},
                        "error": str(e),
                    })
                    if agent_name not in agent_results:
                        agent_results[agent_name] = {"success": False, "error": str(e)}
                finally:
                    elapsed = time.perf_counter() - agent_started
                    stats = agent_performance[agent_name]
                    stats["calls"] += 1
                    stats["total_seconds"] += elapsed
                    stats["max_seconds"] = max(stats["max_seconds"], elapsed)

        logger.info(
            "[Agent Performance] task_id=%s parsed_files=%s timings=%s",
            task_id,
            len(all_parsed_data),
            json.dumps(
                {
                    name: {
                        **stats,
                        "total_seconds": round(stats["total_seconds"], 3),
                        "max_seconds": round(stats["max_seconds"], 3),
                    }
                    for name, stats in agent_performance.items()
                },
                sort_keys=True,
            ),
        )

        # Run case-upload-level deterministic analysis across all parsed files in this task.
        # This is cross-file within one evidence upload/archive, not cross-case intelligence.
        from app.services.location_analysis_service import location_analysis_service
        from app.services.financial_analysis_service import financial_analysis_service

        location_track_analysis = location_analysis_service.analyze_observations(
            aggregated_location_records
        )
        financial_case_analysis = financial_analysis_service.analyze_transactions(
            aggregated_financial_transactions
        )

        _merge_agent_result_aggregates(
            agent_results,
            agent_file_results,
            {
                "entities": aggregated_entities,
                "entity_records": all_entity_records,
                "timeline_events": aggregated_timeline_events,
                "communication_indicators": communication_indicators,
                "suspicious_text": suspicious_texts,
                "communication_assessed": communication_assessed,
                "agent_locations": aggregated_agent_locations,
                "location_records": aggregated_location_records,
                "location_analysis": location_track_analysis,
                "financial_transactions": aggregated_financial_transactions,
                "financial_anomalies": aggregated_financial_anomalies,
                "financial_analysis": financial_case_analysis,
                "steganography_indicators": aggregated_steganography_indicators,
                "steganography_observations": aggregated_steganography_observations,
                "vault_indicators": aggregated_vault_indicators,
            },
        )

        # Sync entities into Neo4j knowledge graph with source_file.
        graph_writer = _Neo4jWriteTracker(neo4j_service)
        graph_sync = graph_writer.stats
        try:
            case_obj = db.query(Case).filter(Case.id == case_id).first()
            case_name = case_obj.case_name if case_obj else f"Case {case_id}"
            graph_writer.create_case_root(case_id, case_name)
            for idx, rec in enumerate(all_entity_records[:100]):
                ent_name = rec.get("name") or f"Entity_{idx}"
                ent_type = rec.get("type") or "Entity"
                ent_id = f"{evidence_id[:8]}_{ent_type}_{idx}"
                props = dict(rec.get("attributes") or {})
                props["source_file"] = rec.get("source_file", "unknown")
                graph_writer.add_entity(
                    case_id=case_id,
                    entity_id=ent_id,
                    entity_name=ent_name,
                    entity_type=ent_type,
                    properties=props,
                )

            # Add location and financial analysis nodes with source evidence metadata.
            # IDs are deterministic within this evidence upload and do not expose raw
            # account identifiers or coordinate strings as graph identifiers.
            import hashlib

            for idx, loc in enumerate(aggregated_location_records[:500]):
                loc_id = str(loc.get("observation_id") or f"{evidence_id[:8]}_location_{idx}")
                graph_writer.add_entity(
                    case_id=case_id,
                    entity_id=loc_id,
                    entity_name=f"GPS location {idx + 1}",
                    entity_type="Location",
                    properties={
                        "latitude": float(loc["latitude"]),
                        "longitude": float(loc["longitude"]),
                        "timestamp": loc.get("timestamp") or "",
                        "source_file": loc.get("source_file") or "unknown",
                        "evidence_id": str(evidence_id),
                        "analysis_type": "extracted_gps_coordinate",
                        "authenticity": "not_determined",
                    },
                )

            for idx, transaction in enumerate(aggregated_financial_transactions[:500]):
                transaction_id = f"{evidence_id[:8]}_transaction_{idx}"
                props = {
                    "amount": str(transaction.get("amount") or ""),
                    "currency": str(transaction.get("currency") or ""),
                    "date": str(transaction.get("date") or transaction.get("timestamp") or ""),
                    "description": str(transaction.get("description") or "")[:500],
                    "source_row": transaction.get("source_row"),
                    "source_sheet": str(transaction.get("source_sheet") or ""),
                    "amount_direction": str(transaction.get("amount_direction") or ""),
                    "sender_account_present": bool(transaction.get("sender_account")),
                    "receiver_account_present": bool(transaction.get("receiver_account")),
                    "evidence_quote": str(transaction.get("evidence_quote") or "")[:1000],
                    "source_file": str(transaction.get("source_file") or "unknown"),
                    "evidence_id": str(evidence_id),
                    "analysis_type": "extracted_transaction",
                    "criminality_assessment": "not_determined",
                }
                graph_writer.add_entity(
                    case_id=case_id,
                    entity_id=transaction_id,
                    entity_name=f"Financial transaction {idx + 1}",
                    entity_type="FinancialTransaction",
                    properties=props,
                )
                account_roles = [
                    ("sender_account", "SENT", "account_to_transaction"),
                    ("receiver_account", "RECEIVED", "transaction_to_account"),
                    ("account_identifier", "ASSOCIATED_WITH", "account_to_transaction"),
                ]
                for account_field, relationship, direction in account_roles:
                    account_value = transaction.get(account_field)
                    if not isinstance(account_value, str) or not account_value.strip():
                        continue
                    normalized_account = account_value.strip().casefold()
                    account_digest = hashlib.sha256(normalized_account.encode("utf-8")).hexdigest()[:20]
                    account_id = f"{evidence_id[:8]}_account_{account_digest}"
                    graph_writer.add_entity(
                        case_id=case_id,
                        entity_id=account_id,
                        entity_name="Account " + account_digest[:8],
                        entity_type="Account",
                        properties={
                            "identifier_sha256": hashlib.sha256(normalized_account.encode("utf-8")).hexdigest(),
                            "source_file": str(transaction.get("source_file") or "unknown"),
                            "evidence_id": str(evidence_id),
                        },
                    )
                    relationship_source = transaction_id if direction == "transaction_to_account" else account_id
                    relationship_target = account_id if direction == "transaction_to_account" else transaction_id
                    graph_writer.add_relationship(
                        case_id=case_id,
                        source_id=relationship_source,
                        target_id=relationship_target,
                        relationship_type=relationship,
                        properties={
                            "source_file": str(transaction.get("source_file") or "unknown"),
                            "evidence_id": str(evidence_id),
                            "relationship_basis": f"parser_extracted_{account_field}",
                        },
                    )

            # Persist financial pattern candidates and their transaction provenance.
            for alert_index, alert in enumerate(financial_case_analysis.get("alerts", [])):
                pattern_id = f"{evidence_id[:8]}_financial_pattern_{alert_index}"
                source_refs = alert.get("source_references", [])
                graph_writer.add_entity(
                    case_id=case_id,
                    entity_id=pattern_id,
                    entity_name=str(alert.get("pattern") or "Financial review pattern"),
                    entity_type="FinancialPattern",
                    properties={
                        "pattern": str(alert.get("pattern") or "unknown"),
                        "severity": str(alert.get("severity") or "review"),
                        "interpretation": str(alert.get("interpretation") or "")[:1000],
                        "assessment": "review_candidate_not_a_criminal_conclusion",
                        "evidence_id": str(evidence_id),
                        "source_references": json.dumps(source_refs, ensure_ascii=False, default=str)[:4000],
                    },
                )
                for transaction_index in alert.get("transaction_indices", []):
                    if not isinstance(transaction_index, int) or not 0 <= transaction_index < min(len(aggregated_financial_transactions), 500):
                        continue
                    transaction_id = f"{evidence_id[:8]}_transaction_{transaction_index}"
                    graph_writer.add_relationship(
                        case_id=case_id,
                        source_id=pattern_id,
                        target_id=transaction_id,
                        relationship_type="SUPPORTED_BY_TRANSACTION",
                        properties={
                            "evidence_id": str(evidence_id),
                            "pattern": str(alert.get("pattern") or "unknown"),
                            "interpretation": "deterministic_review_pattern_link",
                        },
                    )

            # Persist calculated location correlations as explicit graph edges.
            for candidate in location_track_analysis.get("proximity_candidates", []):
                left_id, right_id = candidate.get("observation_ids", [None, None])
                if left_id and right_id:
                    graph_writer.add_relationship(
                        case_id=case_id,
                        source_id=str(left_id),
                        target_id=str(right_id),
                        relationship_type="POTENTIALLY_NEAR",
                        properties={
                            "distance_meters": candidate.get("distance_meters"),
                            "time_difference_seconds": candidate.get("time_difference_seconds"),
                            "evidence_id": str(evidence_id),
                            "interpretation": "candidate_device_proximity_not_person_presence",
                        },
                    )
            for segment in location_track_analysis.get("movement_segments", []):
                left_id = segment.get("from_observation_id")
                right_id = segment.get("to_observation_id")
                if left_id and right_id:
                    graph_writer.add_relationship(
                        case_id=case_id,
                        source_id=str(left_id),
                        target_id=str(right_id),
                        relationship_type="OBSERVED_MOVEMENT_SEGMENT",
                        properties={
                            "distance_meters": segment.get("distance_meters"),
                            "elapsed_seconds": segment.get("elapsed_seconds"),
                            "average_speed_kmh": segment.get("average_speed_kmh"),
                            "evidence_id": str(evidence_id),
                            "interpretation": "calculated_device_track_segment_not_proof_of_travel",
                        },
                    )
        except Exception as neo_err:
            graph_sync["failed"] += 1
            if len(graph_sync["errors"]) < 20:
                graph_sync["errors"].append({
                    "operation": "graph_sync_pipeline",
                    "error": str(neo_err)[:500],
                })
            logger.exception("[Neo4j] Graph sync pipeline encountered an error")
        finally:
            graph_sync["status"] = (
                "complete" if graph_sync["failed"] == 0
                else "partial" if graph_sync["succeeded"] > 0
                else "failed"
            )

        # Report accurate per-agent execution status and diagnostic details.
        for agent_key, display_name in DISPLAY_NAME_BY_KEY.items():
            agent_result = agent_results.get(agent_key)
            status, details = classify_agent_execution_status(
                agent_key, agent_result, len(all_parsed_data)
            )
            _update_agent_status_sync(db, case_id, display_name, status, details)

        # Build summary JSON safely
        merged_ips = list(dict.fromkeys(list(all_ips_found) + list(aggregated_entities["ips"])))
        summary = {
            "file_name": os.path.basename(file_path),
            "files_processed": len(files_to_process),
            "files_parsed": len(all_parsed_data),
            "files_failed": len(parse_failures),
            "parse_failures": parse_failures[:100],
            "processing_outcome": "partial" if parse_failures else "complete",
            "is_archive": is_zip,
            "suspicious_text_found": suspicious_texts[:10],
            "threat_indicators": communication_indicators[:50],
            "threat_assessment_status": (
                "review_required"
                if communication_indicators
                else "no_configured_indicators"
                if communication_assessed
                else "not_assessed"
            ),
            "ip_addresses_found": merged_ips[:20],
            "locations_found": all_locations_found[:20],
            "location_track_analysis": location_track_analysis,
            "financial_case_analysis": financial_case_analysis,
            "neo4j_graph_sync": graph_sync,
            "threat_score": None,
            "threat_level": "unassessed",
            "entities_found": aggregated_entities,
            "entity_records": all_entity_records[:200],
            "total_text_extracted": sum(len(t) for t in all_text_content),
            "parsed_at": datetime.now(timezone.utc).isoformat(),
        }
        
        # ----------------------------------------------------------------------
        # STEP 6: Store parsed data, agent results, and generate summary
        # ----------------------------------------------------------------------
        self.update_state(
            state="PROGRESS",
            meta={"progress": 85, "step": "Storing parsed data and generating summary"},
        )
        
        # Create storage directory for parsed data
        parsed_data_dir = os.path.join(settings.EVIDENCE_STORAGE_DIR, "parsed")
        os.makedirs(parsed_data_dir, exist_ok=True)
        
        # Preserve E01 extracted derivatives in case-scoped evidence storage.
        # The finally block only removes temporary directories; this atomic move
        # transfers ownership to the persistent evidence vault before cleanup.
        if is_e01 and temp_extract_dir and disk_image_analysis:
            persistent_root = os.path.join(
                settings.EVIDENCE_STORAGE_DIR, str(case_id), "extracted", str(evidence_id)
            )
            os.makedirs(os.path.dirname(persistent_root), exist_ok=True)
            if os.path.exists(persistent_root):
                raise FileExistsError("Existing extraction directory will not be overwritten: " + persistent_root)
            manifest = {
                "evidence_id": evidence_id,
                "case_id": case_id,
                "original_file": os.path.basename(file_path),
                "original_sha256": sha256_hash,
                "extraction": disk_image_analysis,
                "created_at": datetime.now(timezone.utc).isoformat(),
                "source_image_modified": False,
            }
            with open(os.path.join(temp_extract_dir, "extraction_manifest.json"), "w", encoding="utf-8") as manifest_file:
                json.dump(manifest, manifest_file, indent=2, ensure_ascii=False, default=str)
            os.replace(temp_extract_dir, persistent_root)
            temp_extract_dir = None
            disk_image_analysis["persistent_storage_dir"] = persistent_root
            disk_image_analysis["manifest_path"] = os.path.join(persistent_root, "extraction_manifest.json")

        # Save complete parsed JSON
        parsed_file_path = os.path.join(parsed_data_dir, f"{evidence_id}_parsed.json")
        
        complete_data = {
            "evidence_id": evidence_id,
            "case_id": case_id,
            "original_file": os.path.basename(file_path),
            "is_archive": is_zip,
            "is_disk_image": is_e01,
            "disk_image_extraction": disk_image_analysis,
            "files_processed": len(files_to_process),
            "files_parsed": len(all_parsed_data),
            "files_failed": len(parse_failures),
            "parse_failures": parse_failures[:100],
            "processing_outcome": "partial" if parse_failures else "complete",
            "file_category": category,
            "mime_type": mime_type,
            "parsed_at": datetime.now(timezone.utc).isoformat(),
            "sha256_hash": sha256_hash,
            "parsed_files": all_parsed_data,
            "combined_text_length": sum(len(t) for t in all_text_content),
            "agent_analysis": agent_results,  # Include AI agent results
            "neo4j_graph_sync": graph_sync,
        }
        
        with open(parsed_file_path, 'w', encoding='utf-8') as f:
            json.dump(complete_data, f, indent=2, ensure_ascii=False, default=str)
        
        summary_file_path = os.path.join(parsed_data_dir, f"{evidence_id}_summary.json")
        with open(summary_file_path, 'w', encoding='utf-8') as f:
            json.dump(summary, f, indent=2, ensure_ascii=False, default=str)
        
        print(f"[Parser Pipeline] Parsed data saved to: {parsed_file_path}")
        print(f"[Parser Pipeline] Summary saved to: {summary_file_path}")
        
        # Update evidence record
        evidence = db.query(EvidenceFile).filter(EvidenceFile.id == evidence_id).first()
        if evidence:
            evidence.analysis_status = "parsed"
            evidence.validation_status = validation_status
            evidence.detected_format = file_info.get("detected_format")
            evidence.file_category = category
            evidence.identification_basis = file_info.get("identification_basis")
            evidence.validation_details = file_info.get("validation_details")
            db.commit()
        _record_evidence_audit_event(
            db, case_id, evidence_id, "evidence_processing_completed",
            {
                "sha256": sha256_hash,
                "files_processed": len(files_to_process),
                "files_parsed": len(all_parsed_data),
                "files_failed": len(parse_failures),
                "processing_outcome": "partial" if parse_failures else "complete",
            },
        )
        
        # ----------------------------------------------------------------------
        # STEP 7: Prepare for Neo4j (Module 3) and return results
        # ----------------------------------------------------------------------
        self.update_state(
            state="PROGRESS",
            meta={"progress": 95, "step": "Preparing for knowledge graph integration"},
        )
        
        result = {
            "status": "parsed_and_analyzed",
            "case_id": case_id,
            "evidence_id": evidence_id,
            "files_processed": len(files_to_process),
            "files_parsed": len(all_parsed_data),
            "files_failed": len(parse_failures),
            "parse_failures": parse_failures[:100],
            "processing_outcome": "partial" if parse_failures else "complete",
            "is_archive": is_zip,
            "is_disk_image": is_e01,
            "disk_image_extraction": disk_image_analysis,
            "parsed_file_path": parsed_file_path,
            "summary_file_path": summary_file_path,
            "summary": summary,
            "agent_results": agent_results,
            "ready_for_neo4j": graph_sync["status"] == "complete",
            "neo4j_graph_sync": graph_sync,
            "message": (
                f"Successfully parsed {len(files_to_process)} file(s) and ran AI analysis. "
                f"Neo4j graph sync status: {graph_sync['status']} "
                f"({graph_sync['succeeded']}/{graph_sync['attempted']} writes succeeded)."
            ),
        }
        
        self.update_state(
            state="SUCCESS",
            meta={"progress": 100, "step": "Analysis complete", "result": result},
        )
        
        return result
        
    except Exception as exc:
        print(f"[Parser Pipeline Error] Task {task_id} failed: {exc}")
        
        try:
            ev = db.query(EvidenceFile).filter(EvidenceFile.id == evidence_id).first()
            if ev:
                ev.analysis_status = "failed"
                db.commit()
            _record_evidence_audit_event(
                db, case_id, evidence_id, "evidence_processing_failed",
                {"error": str(exc)[:1000]},
            )
            _mark_unfinished_agents(
                db,
                case_id,
                f"Not run because evidence processing failed: {str(exc)[:500]}",
                failed_agent="Entity Extraction",
            )
        except Exception:
            db.rollback()
            logger.exception("Could not persist parser failure state for task %s", task_id)
        
        # Let Celery serialize the original exception into its standard result envelope.
        raise
        
    finally:
        # Clean up temporary extraction directory safely (even if files were marked read-only)
        if temp_extract_dir and os.path.exists(temp_extract_dir):
            def _handle_remove_readonly(func, path, exc_info):
                try:
                    os.chmod(path, 0o666)
                    func(path)
                except Exception:
                    pass

            try:
                shutil.rmtree(temp_extract_dir, onerror=_handle_remove_readonly)
                print(f"[ZIP Extraction] Cleaned up temporary directory: {temp_extract_dir}")
            except Exception as e:
                print(f"[ZIP Extraction] Warning: Could not clean up temp dir: {e}")
        
        db.close()


def _parse_single_file(file_path: str, category: str) -> Dict[str, Any]:
    """Parse a single file based on its category and extension."""
    try:
        # Route only from the validated content category supplied by FileDetector.
        # Filename extensions are hints, not permission to select a parser.
        if category == "office":
            parser = OfficeParser()
        elif category == "image":
            parser = ImageParser()
        elif category == "email":
            parser = EmailParser()
        elif category == "text":
            parser = TextParser()
        elif category in ("binary", "encrypted"):
            # This parser reports statistical characteristics only; it cannot prove encryption.
            parser = EncryptedParser()
        else:
            return {
                "success": False,
                "status": "unsupported",
                "error": f"No parser is registered for validated category: {category or 'unknown'}",
                "encryption_status": "not_assessed",
            }

        return parser.parse(file_path)
    except Exception as e:
        print(f"[Parser Error] Failed to parse {file_path}: {e}")
        return {"success": False, "error": str(e)}


def _extract_text_content(parsed_data: Dict[str, Any], category: str) -> str:
    """Extract actual text content from parsed data."""
    try:
        if category in ("text", "office"):
            if isinstance(parsed_data.get('lines'), list) and parsed_data['lines']:
                return '\n'.join(str(x) for x in parsed_data['lines'])
            content = parsed_data.get('content')
            if isinstance(content, (dict, list)):
                return json.dumps(content, ensure_ascii=False)
            elif content:
                return str(content)
        
        elif category == "email":
            parts = []
            if parsed_data.get('subject'):
                parts.append(f"Subject: {parsed_data['subject']}")
            if parsed_data.get('body', {}).get('plain'):
                parts.append(parsed_data['body']['plain'])
            return '\n'.join(parts)
        
        elif category == "image":
            parts = []
            exif_data = parsed_data.get('exif', {})
            if exif_data:
                parts.append(str(exif_data))
            camera = parsed_data.get('camera', {})
            if camera:
                parts.append(" ".join(str(v) for v in camera.values() if v))
            return '\n'.join(parts)
        
        return ""
    except Exception as e:
        print(f"[Text Extraction Error] {e}")
        return ""


def _extract_ips_basic(text: str) -> List[str]:
    """Basic IP address extraction using regex."""
    import re
    if not text:
        return []
    
    # IPv4 pattern
    ip_pattern = r'\b(?:\d{1,3}\.){3}\d{1,3}\b'
    ips = re.findall(ip_pattern, text)
    
    # Basic validation (not perfect, will be enhanced by agents)
    valid_ips = []
    for ip in ips:
        parts = ip.split('.')
        if all(0 <= int(p) <= 255 for p in parts):
            valid_ips.append(ip)
    
    return valid_ips




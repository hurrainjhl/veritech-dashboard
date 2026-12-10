import asyncio
import json
import logging
from pathlib import Path
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.models.schemas import ChatRequest, ChatResponse
from app.models.sql_models import Case, EvidenceFile
from app.services.ai_service import ai_service
from app.services.llm_service import LLMServiceError

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/cases", tags=["AI Forensic Chat"])


def _read_case_evidence(evidence_files: List[EvidenceFile]) -> List[Dict[str, Any]]:
    parsed_dir = Path(settings.EVIDENCE_STORAGE_DIR) / "parsed"
    context_items = []

    for evidence in evidence_files:
        parsed_path = parsed_dir / f"{evidence.id}_parsed.json"
        summary_path = parsed_dir / f"{evidence.id}_summary.json"
        try:
            with parsed_path.open("r", encoding="utf-8") as file:
                parsed_data = json.load(file)
        except FileNotFoundError:
            continue
        except (OSError, json.JSONDecodeError) as error:
            logger.warning("Could not read parsed evidence %s: %s", evidence.id, error)
            continue

        if not isinstance(parsed_data, dict) or parsed_data.get("case_id") != evidence.case_id:
            logger.warning("Parsed evidence %s did not match its database case.", evidence.id)
            continue

        try:
            with summary_path.open("r", encoding="utf-8") as file:
                summary_data = json.load(file)
        except FileNotFoundError:
            summary_data = {}
        except (OSError, json.JSONDecodeError) as error:
            logger.warning("Could not read evidence summary %s: %s", evidence.id, error)
            summary_data = {}

        if not isinstance(summary_data, dict):
            summary_data = {}
        agent_analysis = parsed_data.get("agent_analysis")
        if not isinstance(agent_analysis, dict):
            agent_analysis = {}

        def findings_for(agent_name: str) -> Dict[str, Any]:
            result = agent_analysis.get(agent_name, {})
            findings = result.get("findings") if isinstance(result, dict) else None
            return findings if isinstance(findings, dict) else {}

        entity_findings = findings_for("entity")
        timeline_findings = findings_for("timeline")
        context_items.append({
            "source_file": evidence.original_filename,
            "summary": {
                key: summary_data[key]
                for key in (
                    "suspicious_text_found",
                    "ip_addresses_found",
                    "locations_found",
                    "threat_level",
                    "threat_score",
                )
                if key in summary_data
            },
            "entities": entity_findings.get("entities", {}),
            "timeline": timeline_findings.get("timeline_events", [])[:50],
            "communication": findings_for("communication"),
            "location": findings_for("location"),
            "financial": findings_for("financial"),
        })

    return context_items


@router.post("/{case_id}/chat", response_model=ChatResponse)
async def chat_with_case_ai(
    case_id: str,
    chat_in: ChatRequest,
    db: AsyncSession = Depends(get_db),
):
    """Answers case questions using parsed evidence stored for this case."""
    case_result = await db.execute(select(Case).where(Case.id == case_id))
    case_record = case_result.scalar_one_or_none()
    browser_context = chat_in.evidence_context
    if not case_record and not (
        chat_in.include_context and isinstance(browser_context, dict)
    ):
        raise HTTPException(status_code=404, detail="Case not found")

    context: Dict[str, Any] = {"evidence_files": []}
    if chat_in.include_context:
        if case_record:
            evidence_result = await db.execute(
                select(EvidenceFile)
                .where(EvidenceFile.case_id == case_id)
                .order_by(EvidenceFile.uploaded_at.desc())
                .limit(10)
            )
            evidence_files = evidence_result.scalars().all()
            context["evidence_files"] = await asyncio.to_thread(
                _read_case_evidence, evidence_files
            )
        if not context["evidence_files"] and isinstance(browser_context, dict):
            evidence_files = browser_context.get("evidence_files")
            if not isinstance(evidence_files, list) or not all(
                isinstance(item, dict) for item in evidence_files
            ):
                raise HTTPException(
                    status_code=422,
                    detail="evidence_context must contain an evidence_files array.",
                )
            context["evidence_files"] = evidence_files

    try:
        result = await ai_service.ask_forensic_assistant(
            question=chat_in.question,
            case_id=case_id,
            context=context,
        )
    except LLMServiceError as error:
        logger.error("Local Ollama chat failed for case %s: %s", case_id, error)
        raise HTTPException(
            status_code=503,
            detail="Local Ollama is unavailable. Start Ollama and verify the configured model.",
        ) from error

    return ChatResponse(
        case_id=case_id,
        question=chat_in.question,
        answer=result["answer"],
        model_used=result["model_used"],
        sources_cited=result.get("sources_cited", []),
    )

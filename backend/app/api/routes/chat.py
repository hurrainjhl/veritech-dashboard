import asyncio
import json
import logging
import shutil
from pathlib import Path
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.models.schemas import ChatRequest, ChatResponse
from app.models.sql_models import EvidenceFile, User
from app.services.ai_service import ai_service
from app.services.chat_fallback import FALLBACK_NOTICE, UNAVAILABLE_NOTICE, keyword_answer
from app.services.llm_service import LLMModelNotFoundError, LLMServiceError, llm_service
from app.services.model_status_service import model_status_service
from app.api.deps import get_current_user, require_owned_case

logger = logging.getLogger(__name__)
router = APIRouter(tags=["AI Forensic Chat"])


def _keyword_fallback(
    question: str,
    case_id: str,
    context: Dict[str, Any],
    notice: str,
) -> ChatResponse:
    sources = [
        item["source_file"]
        for item in context.get("evidence_files", [])
        if isinstance(item, dict) and isinstance(item.get("source_file"), str)
    ]
    return ChatResponse(
        case_id=case_id,
        question=question,
        answer=f"{notice}\n\n{keyword_answer(question, context)}",
        model_used="Keyword fallback",
        sources_cited=list(dict.fromkeys(sources)),
    )


async def _answer_chat(question: str, case_id: str, context: Dict[str, Any]) -> ChatResponse:
    try:
        result = await ai_service.ask_forensic_assistant(
            question=question,
            case_id=case_id,
            context=context,
        )
    except LLMModelNotFoundError as error:
        logger.warning("Configured local Ollama model is unavailable: %s", error)
        return _keyword_fallback(question, case_id, context, FALLBACK_NOTICE)
    except LLMServiceError as error:
        logger.warning("Local Ollama chat is unavailable: %s", error)
        notice = FALLBACK_NOTICE if not shutil.which("ollama") else UNAVAILABLE_NOTICE
        return _keyword_fallback(
            question,
            case_id,
            context,
            notice,
        )

    return ChatResponse(
        case_id=case_id,
        question=question,
        answer=result["answer"],
        model_used=result["model_used"],
        sources_cited=result.get("sources_cited", []),
    )


@router.get("/chat/status")
async def chat_status():
    """Report active local model provider availability without exposing its endpoint."""
    provider = settings.LLM_PROVIDER.strip().lower()
    try:
        models = await llm_service.list_models()
    except LLMServiceError:
        if provider == "transformers_lora":
            message = str(model_status_service.lora_status().get("error", UNAVAILABLE_NOTICE))
        else:
            message = FALLBACK_NOTICE if not shutil.which("ollama") else UNAVAILABLE_NOTICE
        return {
            "backend_available": True,
            "provider": provider,
            "ollama_available": False,
            "model_available": False,
            "message": message,
        }

    if provider == "transformers_lora":
        available = bool(models)
        ollama_available = False
    else:
        configured_model = settings.OLLAMA_MODEL
        available = any(
            model == configured_model
            or model == f"{configured_model}:latest"
            for model in models
        )
        ollama_available = True
    return {
        "backend_available": True,
        "provider": provider,
        "ollama_available": ollama_available,
        "model_available": available,
        "message": "" if available else FALLBACK_NOTICE,
    }


@router.post("/chat", response_model=ChatResponse)
async def chat_with_local_context(
    chat_in: ChatRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Answers from browser-parsed evidence only for an owned case."""
    case_id = chat_in.case_id
    if not case_id:
        raise HTTPException(status_code=422, detail="case_id is required.")
    await require_owned_case(db, case_id, current_user)

    evidence_context = chat_in.evidence_context
    if chat_in.include_context and evidence_context is not None:
        evidence_files = evidence_context.get("evidence_files")
        if not isinstance(evidence_files, list) or not all(
            isinstance(item, dict) for item in evidence_files
        ):
            raise HTTPException(
                status_code=422,
                detail="evidence_context must contain an evidence_files array.",
            )
        context = {"evidence_files": evidence_files}
    else:
        context = {"evidence_files": []}

    return await _answer_chat(chat_in.question, case_id, context)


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
                    "threat_indicators",
                    "threat_assessment_status",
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


@router.post("/cases/{case_id}/chat", response_model=ChatResponse)
async def chat_with_case_ai(
    case_id: str,
    chat_in: ChatRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Answers case questions using parsed evidence stored for this case."""
    await require_owned_case(db, case_id, current_user)
    browser_context = chat_in.evidence_context
    if chat_in.case_id and chat_in.case_id != case_id:
        raise HTTPException(status_code=422, detail="case_id does not match the request path.")

    context: Dict[str, Any] = {"evidence_files": []}
    if chat_in.include_context:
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

    return await _answer_chat(chat_in.question, case_id, context)

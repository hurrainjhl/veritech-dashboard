from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.database import get_db
from app.models.sql_models import Case
from app.models.schemas import ChatRequest, ChatResponse
from app.services.ai_service import ai_service
from app.services.neo4j_service import neo4j_service

router = APIRouter(prefix="/cases", tags=["AI Forensic Chat"])


@router.post("/{case_id}/chat", response_model=ChatResponse)
async def chat_with_case_ai(
    case_id: str,
    chat_in: ChatRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Forensic AI Interrogation Endpoint:
    Accepts investigator questions regarding the case, retrieves context from
    Neo4j Knowledge Graph (entities, relationships) and extracted timeline events,
    and runs local AI inference (via Ollama LLaMA 3 or Marryum's LoRA adapter).
    """
    case_res = await db.execute(select(Case).where(Case.id == case_id))
    case = case_res.scalar_one_or_none()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")

    context = {}
    if chat_in.include_context:
        # Retrieve graph entities from Neo4j
        entities_data = neo4j_service.get_entities(case_id)
        context["entities"] = [
            {"id": e.id, "name": e.name, "type": e.type, "properties": e.properties}
            for e in entities_data.entities[:15]
        ]
        # Include summary context
        context["case_name"] = case.case_name
        context["case_type"] = case.case_type
        context["investigator"] = case.investigator

    # Invoke AI Service with Context
    result = await ai_service.ask_forensic_assistant(
        question=chat_in.question,
        case_id=case_id,
        context=context,
    )

    return ChatResponse(
        case_id=case_id,
        question=chat_in.question,
        answer=result["answer"],
        model_used=result["model_used"],
        sources_cited=result.get("sources_cited", [f"Case_{case_id}_KnowledgeGraph"]),
    )

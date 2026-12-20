from contextlib import asynccontextmanager
import logging
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db, init_db, upgrade_schema
from app.services.neo4j_service import neo4j_service
from app.services.ollama_runtime import _has_configured_model, ensure_ollama_running
from app.api import api_router
from app.services.llm_service import LLMServiceError, llm_service
from app.services.model_status_service import model_status_service

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application lifespan manager.
    Initializes PostgreSQL tables and validates Neo4j graph connection on startup;
    gracefully cleans up connections on shutdown.
    """
    logger.info("[%s] Starting up in %s mode...", settings.PROJECT_NAME, settings.ENVIRONMENT)

    await ensure_ollama_running()
    
    # 1. Initialize Relational DB schema
    await init_db()
    await upgrade_schema()
    logger.info("PostgreSQL tables initialized and migrations applied.")

    # 2. Verify Neo4j Graph DB connection
    neo4j_ok = neo4j_service.check_connection()
    if neo4j_ok:
        logger.info("Neo4j knowledge graph connection established.")
    else:
        logger.warning("Neo4j is offline. Graph endpoints may return unavailable data.")

    yield

    # Shutdown: Clean up connections
    logger.info("[%s] Shutting down...", settings.PROJECT_NAME)
    neo4j_service.close()


app = FastAPI(
    title=settings.PROJECT_NAME,
    description=(
        "VERITECH: Local, Offline AI Forensic Analyst Backend.\n\n"
        "Features:\n"
        "- Asynchronous Celery AI inference pipeline\n"
        "- Neo4j Knowledge Graph with React Flow format\n"
        "- Loopback-only Ollama inference for eight evidence-analysis agents and chat\n"
        "- Cryptographic chain-of-custody (SHA-256) & read-only evidence vault\n"
        "- Cross-case intelligence correlation & alerts\n"
    ),
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

# Configure CORS for local React / Vite development servers.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)

# Register API Router under API_V1_STR (default "/api")
app.include_router(api_router, prefix=settings.API_V1_STR)


@app.get("/health", tags=["Health & Status"])
async def health_check(db: AsyncSession = Depends(get_db)):
    """
    Health check endpoint reporting status of PostgreSQL, Neo4j, and the AI engine.
    """
    neo4j_status = "connected" if neo4j_service.check_connection() else "disconnected"
    try:
        await db.execute(text("SELECT 1"))
        database_status = "connected"
    except SQLAlchemyError as error:
        logger.warning("Database health check failed: %s", error)
        database_status = "disconnected"

    try:
        available_models = await llm_service.list_models()
        if (
            settings.LLM_PROVIDER.strip().lower() == "ollama"
            and not _has_configured_model(available_models)
        ):
            ai_status = "model_missing"
        else:
            ai_status = "available"
    except LLMServiceError as error:
        logger.warning("Local AI health check failed: %s", error)
        ai_status = "unavailable"

    lora_status = model_status_service.lora_status()
    overall_status = (
        "healthy"
        if database_status == "connected" and ai_status == "available"
        else "degraded"
    )
    return JSONResponse(
        content={
            "status": overall_status,
            "system": settings.PROJECT_NAME,
            "version": "1.0.0",
            "environment": settings.ENVIRONMENT,
            "services": {
                "database": database_status,
                "neo4j": neo4j_status,
                "storage": "ready",
                "ai_engine": ai_status,
                "lora": lora_status,
            },
        }
    )


@app.get("/", tags=["Health & Status"])
async def root():
    return {
        "message": f"Welcome to {settings.PROJECT_NAME}",
        "docs": "/docs",
        "health": "/health",
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)

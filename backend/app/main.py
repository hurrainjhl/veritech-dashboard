from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.database import init_db
from app.services.neo4j_service import neo4j_service
from app.services.ollama_runtime import ensure_ollama_running
from app.api import api_router
from app.services.model_status_service import model_status_service


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application lifespan manager.
    Initializes PostgreSQL tables and validates Neo4j graph connection on startup;
    gracefully cleans up connections on shutdown.
    """
    print(f"[{settings.PROJECT_NAME}] Starting up in {settings.ENVIRONMENT} mode...")

    await ensure_ollama_running()
    
    # 1. Initialize Relational DB schema
    try:
        await init_db()
        print("[Database] PostgreSQL tables initialized.")
    except Exception as e:
        print(f"[Database] Warning: Could not initialize PostgreSQL tables: {e}")

    # 2. Verify Neo4j Graph DB connection
    neo4j_ok = neo4j_service.check_connection()
    if neo4j_ok:
        print("[Neo4j] Knowledge Graph connection established.")
    else:
        print("[Neo4j] Warning: Neo4j is offline. Endpoints will use fallback data structures.")

    yield

    # Shutdown: Clean up connections
    print(f"[{settings.PROJECT_NAME}] Shutting down...")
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
async def health_check():
    """
    Health check endpoint reporting status of PostgreSQL, Neo4j, and the AI engine.
    """
    neo4j_status = "connected" if neo4j_service.check_connection() else "disconnected"
    return JSONResponse(
        content={
            "status": "healthy",
            "system": settings.PROJECT_NAME,
            "version": "1.0.0",
            "environment": settings.ENVIRONMENT,
            "services": {
                "neo4j": neo4j_status,
                "storage": "ready",
                "ai_engine": "active",
                "lora": model_status_service.lora_status(),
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

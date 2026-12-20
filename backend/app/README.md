# Backend Application Package (`backend/app`)

Core FastAPI application package implementing authentication, case/evidence APIs, local AI/ML inference, evidence parsers, Celery worker tasks, and Neo4j/report services.

## Contents

| Entry | Description |
|---|---|
| `__init__.py` | Marks `app` as a Python package. |
| `main.py` | FastAPI entrypoint; configures CORS, mounts routers, initializes PostgreSQL schema, runs optional Ollama startup checks, and exposes `/health`. |
| [`api/`](api/README.md) | Router aggregation and authentication/ownership/database dependencies. |
| [`core/`](core/README.md) | Configuration, async PostgreSQL engine, JWT/bcrypt security, and Celery app. |
| [`models/`](models/README.md) | SQLAlchemy ORM models, Pydantic v2 schemas, and local ML/LoRA artifacts. |
| [`services/`](services/README.md) | LLM routing, ML loading, agents, parsers, Neo4j, file handling, and PDF/JSON reporting. |
| [`worker/`](worker/README.md) | Celery background pipeline for evidence processing and analysis. |

## Dependencies & Configuration

- Configured via `app.core.config.settings` reading `backend/.env`.
- Calls into `ollama_runtime.ensure_ollama_running()` on startup when `LLM_PROVIDER=ollama`.
- Shares local LLM/ML services across API routes and worker tasks.

## Run & Test

From `backend/`:

```powershell
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
.\venv\Scripts\python.exe -m unittest tests.test_health -v
```

## Status

- **Implementation status:** Active application package.
- **Test status:** Unit tests pass (`test_health`, `test_data_routes`, `test_llm_service`, `test_ml_model_integration`, etc.); live DB/Redis/Neo4j/Ollama startup requires those external services.

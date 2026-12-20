# Backend Core Infrastructure (`backend/app/core`)

Provides shared runtime configuration, async database connectivity, password/JWT security helpers, and the Celery task queue instance.

## Files

| File | Description |
|---|---|
| `__init__.py` | Package marker. |
| `config.py` | Pydantic v2 `Settings` loaded from `backend/.env`: DB/Redis/Neo4j URLs, storage directories, `LLM_PROVIDER`, Ollama flags (`OLLAMA_AUTO_PULL`, timeouts), local ML paths, `BASE_MODEL_NAME`, `LORA_LOCAL_FILES_ONLY`, and `HF_TOKEN` (`SecretStr`). |
| `database.py` | Async SQLAlchemy engine, `AsyncSessionLocal`, `Base`, `get_db`, and `init_db`. |
| `security.py` | Bcrypt password hashing/verification and HS256 JWT creation/decoding. |
| `celery_app.py` | Celery application configured with Redis broker and result backend. |

## Dependencies & Interactions

- Consumed by virtually every module in `app.api`, `app.models`, `app.services`, and `app.worker`.
- Automatically creates `EVIDENCE_STORAGE_DIR` and `REPORTS_STORAGE_DIR` if absent.
- Holds `HF_TOKEN` as `SecretStr` so tokens are never logged or hardcoded; empty strings normalize to `None`.
- No AI model runs here directly.

## Configuration & Testing

Copy `backend/.env.example` to `backend/.env` and customize secrets before starting services. Do not commit `.env`.

```powershell
cd backend
.\venv\Scripts\python.exe -c "from app.core.config import settings; print(settings.LLM_PROVIDER, settings.OLLAMA_MODEL)"
```

## Status

- **Implementation status:** Complete and actively used by backend and worker.
- **Test status:** Exercised indirectly across backend unit tests; live PostgreSQL/Redis connections are untested in this environment (ports 5432/6379 offline).

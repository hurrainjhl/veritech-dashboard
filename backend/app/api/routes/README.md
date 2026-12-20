# Backend API Routes (`backend/app/api/routes`)

Defines all FastAPI REST endpoints exposed under `/api`.

## Files

| File | Responsibility |
|---|---|
| `__init__.py` | Package marker. |
| `auth.py` | User registration (`/auth/register`), JSON login (`/auth/login`), OAuth2 token login (`/auth/token`), and current-user profile (`/auth/me`). |
| `cases.py` | Owner-scoped case CRUD, case notes, evidence upload with SHA-256 verification, workspace synchronization (`GET`/`PUT /cases/{case_id}/workspace`), summary, active-learning feedback, and analysis triggers. |
| `data.py` | Visualization endpoints: `/graph` (Neo4j), `/timeline`, `/entities`, `/gps`, `/network` (explicitly `not_implemented`), and `/agents`. |
| `chat.py` | Forensic chat endpoints and provider/model availability status (`/chat/status`). |
| `alerts.py` | Cross-case alert listing and dismissal scoped to accessible cases. |
| `tasks.py` | Celery task status polling (`/tasks/{task_id}/status`). |

## Dependencies & AI Integration

- Depends on `app.api.deps`, `app.core.database`, `app.models.sql_models`, and `app.models.schemas`.
- `cases.py` triggers Celery tasks in `app.worker.tasks` and uses `file_service`, `parsers.FileDetector`, and `neo4j_service`.
- `chat.py` routes questions to `ai_service` / `llm_service` (Ollama or optional Transformers PEFT adapter) and `model_status_service`, falling back to bounded keyword replies when no LLM is reachable.
- `data.py` reads parsed JSON artifacts and Neo4j; never returns fabricated demo traffic or entities.

## Testing

From `backend/`:

```powershell
.\venv\Scripts\python.exe -m unittest tests.test_data_routes tests.test_llm_service -v
```

## Status

- **Implementation status:** All routes implemented with `require_owned_case` ownership checks where case-scoped. Network-flow extraction (`/network`) explicitly returns `not_implemented`.
- **Test status:** Focused unit tests pass (`test_data_routes`, chat status tests in `test_llm_service`). Live HTTP end-to-end tests require PostgreSQL, Redis, and optionally Neo4j/Ollama.

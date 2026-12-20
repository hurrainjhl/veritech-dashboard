# Backend API Layer (`backend/app/api`)

Aggregates FastAPI route modules and provides shared dependency-injection helpers for database sessions, JWT authentication, case ownership enforcement, and Neo4j access.

## Files & Subdirectories

| Entry | Description |
|---|---|
| `__init__.py` | Registers route modules under the configured API prefix (`/api`). |
| `deps.py` | Provides `get_current_user`, `get_optional_current_user`, `require_owned_case`, and `get_neo4j`. |
| [`routes/`](routes/README.md) | Individual REST endpoint modules for auth, cases, visualizations, chat, alerts, and tasks. |

## Dependencies & Interactions

- `deps.py` imports `app.core.config`, `app.core.database.get_db`, `app.core.security.decode_access_token`, `app.models.sql_models` (`Case`, `User`), and `app.services.neo4j_service`.
- Route modules call `require_owned_case` to enforce per-user case isolation.
- No AI model runs directly in this folder; `routes/chat.py` calls the AI/LLM services.

## Testing

From `backend/`:

```powershell
.\venv\Scripts\python.exe -m unittest tests.test_data_routes tests.test_health -v
```

## Status

- **Implementation status:** Complete with JWT bearer verification and owner-scoped case guards.
- **Test status:** Route-level unit tests pass with mocked DB/user objects; live PostgreSQL auth integration is untested here because PostgreSQL is offline.

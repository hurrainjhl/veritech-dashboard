# Backend Alembic Migrations (`backend/migrations`)

Alembic environment for managing PostgreSQL schema migrations for the FastAPI backend (`backend/alembic.ini`).

## Contents

| Entry | Description |
|---|---|
| `env.py` | Configures Alembic to load `app.core.config.settings.DATABASE_URL` and `app.core.database.Base.metadata`. |
| [`versions/`](versions/README.md) | Revision scripts defining schema changes. |

## Dependencies & Configuration

- Requires `alembic`, `sqlalchemy`, and PostgreSQL connectivity via `DATABASE_URL` in `backend/.env`.
- Imports `app.models.sql_models` to detect ORM metadata.
- No AI model or agent involvement.

## Execution

From `backend/`:

```powershell
.\venv\Scripts\alembic.exe upgrade head
```

## Status

- **Implementation status:** Configured for owner-scoped cases and PostgreSQL workspace synchronization.
- **Test status:** Not executed against a live PostgreSQL instance in this environment (port 5432 offline).

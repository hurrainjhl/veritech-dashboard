# Backend Migration Revisions (`backend/migrations/versions`)

Stores ordered Alembic migration scripts for the PostgreSQL database.

## Files

| File | Description |
|---|---|
| `0001_owned_cases_and_workspaces.py` | Adds `owner_id`, `case_number` (unique), `priority`, and `classification` to `cases` and creates the `case_workspaces` table for per-user, per-case JSON workspace persistence. |

## Dependencies & Interactions

- Executed by [`../env.py`](../README.md) via Alembic.
- Mirrors schema definitions in `backend/app/models/sql_models.py` (`Case`, `CaseWorkspace`).
- No AI model or agent involvement.

## Usage & Status

Apply with `alembic upgrade head` from `backend/`.

- **Implementation status:** Complete.
- **Test status:** Pending live PostgreSQL verification (port 5432 offline in this environment).

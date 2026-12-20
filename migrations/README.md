# Legacy InsForge SQL Migrations

This directory holds a legacy SQL migration targeting an InsForge-managed Postgres schema (`public.cases`, `public.evidence`, `public.entities` with `auth.uid()` RLS). It is separate from the active FastAPI/PostgreSQL Alembic migrations in [`../backend/migrations/`](../backend/migrations/README.md).

## Files

| File | Description |
|---|---|
| `20261125213000_veritech-cases-evidence.sql` | Creates `cases`, `evidence`, and `entities` tables, indexes, `updated_at` triggers, and row-level security policies for InsForge Auth. |

## Dependencies & Interactions

- Independent of the active backend runtime (`backend/app/models/sql_models.py` and `backend/migrations/`).
- Depends on InsForge built-in `auth.users`, `auth.uid()`, and `system.update_updated_at()`.
- No AI model or agent resides here.

## Usage & Status

- Intended only if deploying against InsForge via `npx -y @insforge/cli db migrations up --all`.
- **Implementation status:** Retained for historical compatibility; not executed by the FastAPI backend.
- **Test status:** Not tested in this environment (no live InsForge database connected).

# Frontend React Contexts (`frontend/src/context`)

Manages shared application state for authentication, cases, synchronized forensic workspaces, themes, and toast notifications.

## Files

| File | Description |
|---|---|
| `AuthContext.tsx` | Authenticates against backend JWT endpoints (`/api/auth/login`, `/api/auth/register`, `/api/auth/me`), restores sessions via `sessionStorage` token, and handles expiry callbacks. |
| `CaseContext.tsx` | Loads, creates, updates, and deletes owner-scoped cases via PostgreSQL-backed REST APIs (`lib/db.ts`); keeps per-user active case selection in `sessionStorage`. |
| `ForensicsContext.tsx` | Restores and debounces saves of case workspaces and parsed results to PostgreSQL (`GET`/`PUT /api/cases/{case_id}/workspace`); tracks dirty cases, revisions, loading/error states, and retry logic. |
| `ThemeContext.tsx` | Switches and persists UI theme (`light`, `dark`, `cyber`). |
| `ToastContext.tsx` | Displays transient status and error notifications. |

## Dependencies & Interactions

- `AuthContext` -> `services/api.ts`, `services/authSession.ts`.
- `CaseContext` -> `lib/db.ts`, `AuthContext`.
- `ForensicsContext` -> `lib/db.ts`, `lib/forensics.ts`, `AuthContext`, `CaseContext`.
- Legacy browser `localStorage` data is never deleted automatically or silently uploaded to an account; users can export it from Settings.

## Status

- **Implementation status:** Complete (PostgreSQL-authoritative for authenticated sessions).
- **Test status:** Type-checked and bundled cleanly via `npm run build` (fixed `ProcessingPhase` typing in `ForensicsContext.tsx`). Live end-to-end persistence requires PostgreSQL + FastAPI running.

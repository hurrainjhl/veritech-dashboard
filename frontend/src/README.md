# Frontend source

The React/Vite application combines case pages, browser-side evidence parsing, settings, and PostgreSQL-backed FastAPI clients.

- [`context/`](context/README.md) contains JWT authentication (`AuthContext`), owner-scoped case state (`CaseContext`), PostgreSQL-synchronized forensic workspaces (`ForensicsContext`), theme, and toast state.
- [`lib/`](lib/README.md) contains `db.ts` (FastAPI/PostgreSQL REST client for cases, evidence, and workspace persistence), `chatEngine.ts`, `forensics.ts`, `appSettings.ts`, `folderReader.ts`, and legacy `insforge.ts`.
- [`services/`](services/README.md) contains typed FastAPI HTTP helpers (`api.ts`) and in-tab `sessionStorage` JWT token management (`authSession.ts`).
- [`components/`](components/README.md) contains `common/`, `dashboard/`, and `layout/` UI components.
- [`pages/`](pages/README.md) contains dashboard, evidence, graph, timeline, GPS map, chat, report, login, and settings views. External map tiles fail gracefully without hiding parsed pins.
- [`types/`](types/README.md) and [`utils/`](utils/README.md) hold shared TypeScript interfaces and Tailwind class helpers.
- `index.css` uses system fonts so loading the interface does not require Google Fonts.

Authenticated case and workspace persistence is backed by PostgreSQL via JWT-protected FastAPI endpoints. Legacy browser `localStorage` data is never deleted automatically or silently uploaded; it remains exportable from Settings.

# Frontend Core Libraries (`frontend/src/lib`)

Client-side utilities for API-backed case/workspace persistence, browser evidence parsing, chat dispatching, settings, folder reading, and legacy InsForge client setup.

## Files

| File | Description |
|---|---|
| `appSettings.ts` | Reads/validates user settings (such as `apiBaseUrl` and notifications) in browser storage. |
| `chatEngine.ts` | Sends chat queries and bounded case context to backend `/api/chat` or `/api/cases/{id}/chat`, labeling provider vs fallback sources. |
| `db.ts` | REST client wrappers over PostgreSQL-backed FastAPI endpoints for cases, evidence upload, workspace load/save, and SHA-256 hashing. |
| `folderReader.ts` | Browser directory/batch file traversal helper for multi-file evidence uploads. |
| `forensics.ts` | Client-side text/binary entity extraction, timeline derivation, graph building, and summary helpers (browser-local investigative leads, not server ML conclusions). |
| `insforge.ts` | Optional/legacy InsForge SDK client configuration retained from earlier setup. |

## Dependencies & Interactions

- `db.ts` and `chatEngine.ts` call `services/api.ts`.
- `forensics.ts` feeds `ForensicsContext`, `Dashboard`, `EvidenceSummary`, `Entities`, and `GPSMap`.
- Backend AI/ML models are invoked only through `chatEngine.ts` and evidence upload APIs.

## Status

- **Implementation status:** Complete.
- **Test status:** Type-checked and bundled cleanly via `npm run build` (cleaned unused parameter warnings in `forensics.ts`).

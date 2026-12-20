# Frontend API & Session Services (`frontend/src/services`)

Central HTTP client and in-tab authentication token helper for communicating with the FastAPI backend.

## Files

| File | Description |
|---|---|
| `api.ts` | Provides `apiRawFetch`, `apiFetch`, `apiJson`, typed response interfaces (`ApiSummaryResponse`, `ApiGraphResponse`, `ApiTimelineResponse`, `ApiEntitiesResponse`, `ApiAgentsStatusResponse`, `ApiFeedbackResponse`), and the `api` method registry; attaches `Authorization: Bearer <token>` and handles 401 session expiry. |
| `authSession.ts` | Stores/clears the JWT access token in `sessionStorage` (`veritech.auth.access_token`) and dispatches session-expiry callbacks to `AuthContext`. |

## Dependencies & Interactions

- `api.ts` reads the configured backend URL from `lib/appSettings.ts` (defaults to `http://127.0.0.1:8000`) and imports `authSession.ts`.
- Consumed by `AuthContext`, `lib/db.ts`, `lib/chatEngine.ts`, and dashboard/page components.
- No AI model executes in the client; inference requests go through FastAPI.

## Status

- **Implementation status:** Complete with explicit TypeScript response types.
- **Test status:** Type-checked and bundled cleanly via `npm run build`.

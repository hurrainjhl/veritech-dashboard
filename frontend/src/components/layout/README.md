# Layout Shell Components (`frontend/src/components/layout`)

Provides the persistent navigation frame wrapping authenticated routes.

## Files

| File | Description |
|---|---|
| `Layout.tsx` | Main shell combining `Sidebar`, `Header`, theme wrapper, workspace sync banner/error indicator, and page outlet. |
| `Header.tsx` | Top bar with active-case context, theme switcher, and user session actions. |
| `Sidebar.tsx` | Primary navigation links across cases, dashboard, upload, summary, entities, graphs, GPS map, timeline, chat, reports, and settings. |

## Dependencies & Interactions

- Imports `AuthContext`, `CaseContext`, `ForensicsContext`, `ThemeContext`, `BrandLogo`, and `react-router-dom`.
- Displays PostgreSQL workspace sync errors and retry triggers when backend requests fail.
- No AI model executes here.

## Status

- **Implementation status:** Complete.
- **Test status:** Type-checked and bundled cleanly via `npm run build`.

# Frontend Pages (`frontend/src/pages`)

Top-level route views for authentication, case management, evidence upload/review, visualization, forensic chat, reporting, and settings.

## Files

| File | Route / Purpose |
|---|---|
| `Login.tsx` | Backend JWT sign-in and investigator registration view. |
| `Cases.tsx` | Case list, creation, editing, and deletion backed by PostgreSQL. |
| `CaseDashboard.tsx` | Unified case view combining timeline, knowledge graph, agent statuses, and feedback widget. |
| `Dashboard.tsx` | Primary workspace for browser parsing, processing status, and quick case overview. |
| `DashboardV2.tsx` | Alternate dashboard layout view. |
| `EvidenceUpload.tsx` | Evidence file/folder upload to backend with SHA-256 checksums and processing status. |
| `EvidenceSummary.tsx` | Displays backend or local parsed summaries, literal threat indicators (never SST-2 as threat probability), entities, and locations. |
| `Entities.tsx` | Searchable, filterable entity table combining local results and backend `/entities`. |
| `Timeline.tsx` | Chronological event timeline view. |
| `CaseTimeline.tsx` | Case-scoped timeline view. |
| `GPSMap.tsx` | Leaflet geospatial evidence map with graceful basemap failure banner; keeps parsed coordinates and pins visible when offline. |
| `GraphsHub.tsx` | Navigation hub for graph visualizations. |
| `KnowledgeGraph.tsx` | Interactive entity relationship graph. |
| `NetworkGraph.tsx` | Network graph view; displays unavailable/not-implemented state when backend returns no flow data. |
| `Analytics.tsx` | Summary metrics and distributions across parsed evidence. |
| `Chat.tsx` | Forensic chat UI showing active provider label (Ollama / Transformers PEFT / keyword fallback). |
| `Reports.tsx` | Report viewing and export interface. |
| `Settings.tsx` | Appearance, backend URL, server workspace reload, and legacy browser `localStorage` JSON export (preserves legacy data safely). |

## Dependencies & Interactions

- Consumes `context/`, `components/`, `lib/`, and `services/api.ts`.
- System fonts are used globally (`src/index.css`), so page rendering does not require Google Fonts.
- External map tiles in `GPSMap.tsx` (Carto, OpenTopoMap, Esri) require network access unless previously cached; failure does not crash the page.

## Status

- **Implementation status:** Complete.
- **Test status:** Type-checked and bundled cleanly via `npm run build` (fixed typed API responses in `CaseDashboard.tsx` and `EvidenceSummary.tsx`).

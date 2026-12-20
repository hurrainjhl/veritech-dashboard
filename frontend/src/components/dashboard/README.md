# Case Dashboard Widgets (`frontend/src/components/dashboard`)

Domain-specific widgets composed inside `CaseDashboard.tsx` to display case knowledge graphs, timelines, agent pipeline statuses, and investigator feedback.

## Files

| File | Description |
|---|---|
| `ActiveLearningFeedback.tsx` | Form submitting entity confirmations or corrections to `POST /api/cases/{id}/feedback`. |
| `CaseAgentStatus.tsx` | Displays per-case status (`COMPLETED`, `READY`, `INITIALIZING`, `RUNNING`, `UNAVAILABLE`, `FAILED`, `PENDING`), assigned model, and diagnostic details for all 8 backend agents using canonical backend names (`Communication Analysis`, `Location Analysis`, etc.). |
| `CaseKnowledgeGraph.tsx` | Interactive React Flow graph displaying entities and relationships for the active case. |
| `UnifiedTimeline.tsx` | Chronological event list combining backend timeline events or parsed local workspace results. |

## Dependencies & Interactions

- Uses `@xyflow/react`, `lucide-react`, and `src/services/api.ts`.
- `ActiveLearningFeedback.tsx` depends on typed `api.submitFeedback` (`ApiFeedbackResponse`).
- No AI model executes in the browser; backend agent outputs are rendered as investigative leads.

## Status

- **Implementation status:** Complete.
- **Test status:** Type-checked and bundled cleanly via `npm run build`; live backend interaction requires FastAPI + PostgreSQL + Neo4j.

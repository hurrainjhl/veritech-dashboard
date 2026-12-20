# Frontend UI Components (`frontend/src/components`)

Groups reusable React components shared across investigator pages.

## Subdirectories

| Directory | Responsibility |
|---|---|
| [`common/`](common/README.md) | Generic UI primitives (`Button`, `Card`, `BrandLogo`, `FullscreenWrapper`, `AgentStatus`). |
| [`dashboard/`](dashboard/README.md) | Case-dashboard widgets (`CaseKnowledgeGraph`, `UnifiedTimeline`, `CaseAgentStatus`, `ActiveLearningFeedback`). |
| [`layout/`](layout/README.md) | Application shell (`Layout`, `Sidebar`, `Header`). |

## Dependencies & Status

- Styled via Tailwind CSS and CSS theme tokens from `frontend/src/index.css`.
- Consumed by components under `frontend/src/pages/`.
- Verified by `npm run build` (`tsc && vite build`).

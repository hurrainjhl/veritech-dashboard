# Common UI Components (`frontend/src/components/common`)

Reusable low-level presentation and utility components shared across pages.

## Files

| File | Description |
|---|---|
| `AgentStatus.tsx` | Displays status indicators for forensic analysis agents. |
| `BrandLogo.tsx` | Renders the VERITECH logo image/brand mark. |
| `Button.tsx` | Theme-aware button primitive. |
| `Card.tsx` | Theme-aware container card primitive. |
| `FullscreenWrapper.tsx` | Wraps visualizations (e.g. GPS map, graphs) with fullscreen toggle controls. |

## Dependencies & Interactions

- Uses `lucide-react` icons, `utils/cn.ts`, and theme CSS variables in `src/index.css`.
- Used across `pages/` including `GPSMap.tsx`, `KnowledgeGraph.tsx`, `Dashboard.tsx`, and `Layout`.
- No AI model runs directly inside these components.

## Status

- **Implementation status:** Complete.
- **Test status:** Type-checked and bundled cleanly via `npm run build`.

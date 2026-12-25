# VERITECH UX Contract

**Status:** Initial cross-screen contract, grounded in the current React application and Phase 7 requirements.

## Product scope

This contract covers the authenticated analyst workspace. It applies to the Dashboard, Cases, Evidence, Case Dashboard, Entities, Timeline, Graphs, Chat, Analyst Notes, Reports, Analytics, Cross-case Intelligence and Settings routes.

## Core analyst workflow

1. Select or create a case.
2. Upload evidence to that case.
3. Review backend validation and processing status.
4. Inspect extracted artifacts and findings with their source evidence.
5. Review timeline, entities, graph and other analytical views.
6. Record analyst notes and review AI-assisted output.
7. Generate a report that clearly identifies its data sources and limitations.

The UI should make the next useful step apparent without forcing an analyst through a wizard for routine work.

## Source-of-truth rules

- Backend-persisted case records are authoritative whenever their API request succeeds, including a valid empty response.
- Browser-local previews must be labelled as previews and must never be presented as persisted findings.
- Local fallback data may be shown only when the authoritative request fails, and must be labelled as a fallback.
- Partial source failures must be visible; one successful source must not conceal another source's failure.
- Agent status is case-scoped. Global model availability must not be substituted for the state of a case execution.
- Graph edges, timeline events, counts, risk values and alerts must not be fabricated to fill empty space.
- Every extracted finding should retain its evidence/source reference where the API provides one.
- Case switching must not allow a late response from the previous case to overwrite the newly selected case.

## Navigation and case context

- Canonical shell: `frontend/src/components/layout/Layout.tsx`.
- Canonical navigation: `frontend/src/components/layout/Sidebar.tsx`.
- Canonical top header: `frontend/src/components/layout/Header.tsx`.
- Canonical brand mark: `frontend/src/components/common/BrandLogo.tsx`.
- Keep the VERITECH logo visible in the sidebar.
- Keep active case selection available from the persistent navigation.
- Group routes around analyst tasks: Overview, Investigation, Analysis & review, and Administration/Settings where applicable.
- Preserve all existing routes and capabilities during navigation improvements.
- Active navigation must be visually and semantically identifiable.
- Mobile navigation must be operable by keyboard and touch and close after route selection.

## Canonical shared owners

| Capability | Canonical owner | Contract |
|---|---|---|
| Application shell | `Layout` | Shared page frame, mobile navigation and workspace notices |
| Primary navigation | `Sidebar` | Case-aware route links, active state and theme controls |
| Top header | `Header` | Shared account/workspace actions |
| Brand | `BrandLogo` | Existing `/logo.png` and fallback behavior |
| Theme | `ThemeContext` + `index.css` | Dark, Light and Cyber; no page-local theme |
| Cards | `components/common/Card` | Shared surface and spacing |
| Notifications | `ToastContext` | Shared feedback mechanism |
| API access | `frontend/src/lib/db.ts` and API modules | Preserve existing request and auth behavior |
| Case state | `CaseContext` | Active case identity and switching |
| Forensics state | `ForensicsContext` | Existing preview/workspace state; never overrule backend truth |

Do not create a duplicate shell, logo, theme provider, toast system or API client for an individual page.

## Interaction and feedback

- Use semantic links for navigation and buttons for actions.
- All interactive controls require visible keyboard focus and clear hover/pressed/disabled states.
- Keep primary actions in a consistent location within the page header or relevant section.
- Use explicit action labels such as Upload evidence, Create case, Refresh, Export report and Save note.
- Preserve user input when validation or network requests fail.
- Prevent duplicate submissions while an action is in progress.
- Provide loading, empty, no-results, partial-error and failure states for asynchronous lists and panels.
- Keep the layout stable while data loads; avoid shifting primary controls.
- Use the shared toast provider for acknowledgements and inline messages for errors that require correction.
- Avoid native browser alert/confirm/prompt dialogs for application workflows.
- Respect reduced motion and do not hide important actions behind hover-only behavior.

## Tables and evidence lists

- Use readable, aligned columns with clear headers and consistent status labels.
- Prioritize filename, evidence category/type, validation status, processing status and upload date when available.
- Keep long filenames, hashes and identifiers readable through wrapping, truncation with an accessible way to inspect, or a detail view.
- Search and filters must have clear labels and an explicit clear action when populated.
- Empty results must distinguish no evidence from no matching filter results.
- Do not show a success status when the backend reports failed, unsupported, corrupt or mismatched evidence.
- Do not imply that a queued upload has completed analysis.

## Analyst-facing language

- Use plain English, sentence case and consistent forensic terms.
- Avoid implementation vocabulary such as local state, backend payload, API response or persisted object in normal analyst-facing copy.
- Explain a technical status only as much as needed to support a decision or next action.
- Distinguish observations from hypotheses and conclusions.
- Never claim that a model output is independently verified.
- Never imply court readiness or admissibility without a verified legal workflow.

## Accessibility and responsive behavior

- Target WCAG 2.2 AA as the design goal.
- Maintain semantic heading order, labels, landmarks and accessible names.
- Keep visible focus indicators and keyboard navigation.
- Do not communicate status by color alone.
- At narrow widths, stack page sections, preserve readable table access and keep essential actions reachable.
- Check Dark, Light and Cyber theme contrast after changes.
- Honor reduced-motion preferences.

## Verification expectations

For every changed workflow, record actual results for:
- TypeScript/Vite build.
- Relevant component/API tests where available.
- Loading, empty, no-results, partial failure and success states.
- Active-case switching and stale-response behavior where relevant.
- Keyboard navigation and focus visibility.
- Dark, Light and Cyber themes.
- Narrow viewport layout.

A source review or documentation update is not proof of runtime verification. Keep unverified acceptance criteria open.

# Phase 7 — Authoritative Investigation Workspace

**Status:** IN PROGRESS — UX audit and design requirements  
**Dependency:** Stable backend APIs and report contracts for backend-data integration  
**Design constraint:** Preserve VERITECH's existing visual identity and the user's selected appearance theme.

## Objective

Make the active React workspace a reliable, efficient and accessible presentation/review layer over backend-persisted evidence, findings, graph, timeline and reports. Analysts should be able to understand case state, find the next relevant action, inspect source evidence and move between forensic workflows without losing context.

## UX and visual-design guardrails

- Preserve the current VERITECH brand, logo, typography direction, navy/slate surfaces and gold accent.
- Preserve all supported appearance modes (Dark, Light and Cyber); components must use shared theme tokens instead of hard-coded colors that break another mode.
- Do not introduce a replacement palette, unrelated visual style, or gratuitous animation.
- Prioritize information hierarchy, readable density, consistent spacing, clear labels, keyboard access, responsive behavior and predictable navigation.
- Use forensic terminology consistently. Explain technical states in analyst-friendly language without hiding the underlying status.
- Distinguish confirmed evidence, extracted observations, model hypotheses, analyst-reviewed findings and conclusions.
- Never fabricate counts, risk levels, agent completion, alerts, relationships, provenance or processing success to make a screen look populated.
- Preserve all existing capabilities and routes unless a replacement is implemented, verified and documented. Do not remove a feature simply to simplify the interface.

## Scope

- Audit active routes, page variants, navigation and API contracts; retire or isolate stale legacy components safely.
- Remove remaining browser-side forensic parsing as backend capabilities become authoritative.
- Standardize upload, processing, partial, unsupported, corrupt and failure states.
- Display backend-persisted evidence, findings, agent execution, source provenance and integrity information.
- Align timeline, entity, communication, location, financial, graph, cross-case and report views with backend data.
- Make the active case and case context clear across all investigation tools.
- Provide transparent empty, loading, partial, stale-data and error states with useful recovery actions.
- Improve global navigation and case navigation so analysts can reach all existing functions without ambiguous or duplicated destinations.
- Make core workflows discoverable: create/select case, add evidence, monitor processing, review findings, inspect source, correlate, record notes and generate reports.
- Add frontend component/API tests and accessibility checks.
- Preserve existing user workflows and visual design while improving usability.

## Initial code-audit findings

These are review findings from the current feature branch. Initial theme-related fixes are recorded in the implementation log; backend-authority and route-discovery items remain open:

1. The application root route currently renders `DashboardV2`. Its source still imports browser-side `parseEvidence`/`parseFolderEvidence` and has a separate local processing/upload flow. This needs reconciliation with the backend-authoritative `EvidenceUpload` workflow so the default analyst entry point cannot create competing findings.
2. `CaseDashboard` contained hard-coded dark background/text and border colors. Its page shell, case header, action controls and column proportions now use shared theme tokens; additional nested widgets still need review.
3. Navigation exposes the primary dashboard, cases, evidence, entities, graphs, reports, analytics, cross-case intelligence and case tools. The sidebar now labels its navigation landmarks and exposes the active route with `aria-current`; a full route-to-navigation audit remains open.
4. The report page currently consumes the client `ForensicsContext` result and labels its source as saved local analysis. Its data contract must be reconciled with the backend report/persisted findings before it is treated as an authoritative forensic report.
5. Existing theme tokens are defined in `frontend/src/index.css`; Dark is the default, with Light and Cyber variants. Initial global focus, form-control, reduced-motion and selection polish now uses those tokens rather than adding another theme.

## Acceptance criteria

- [ ] No browser result can overwrite backend findings or create a competing analysis record.
- [ ] UI status matches backend lifecycle exactly.
- [ ] Evidence and findings open their source references and expose provenance.
- [ ] Views handle partial/failed/unsupported evidence accurately.
- [ ] All current capabilities remain reachable through clear, context-aware navigation.
- [ ] The existing VERITECH visual identity and Dark/Light/Cyber themes are preserved.
- [ ] Updated components use theme tokens and render correctly in all supported themes.
- [ ] Core analyst workflows are usable with keyboard and responsive layouts.
- [ ] Loading, empty, error, stale and partial states explain what happened and what the analyst can do next.
- [ ] Frontend tests cover critical investigation workflows and state rendering.
- [ ] No placeholder metrics or unverified conclusions are presented as facts.

## Implementation and verification log

### UX direction confirmed

The project owner explicitly requested that the existing theme remain unchanged and that the interface be easy for analysts to use while retaining all features and functionality. This is a binding design constraint for Phase 7.

Initial code review identified the findings above. No application-code changes are claimed by this documentation update. The implementation sequence will begin with the active app shell, navigation and theme consistency, then proceed through the case dashboard, evidence, agent status, analytical views and reports. Each bounded change must preserve existing behavior and include build/test verification.

## Completion rule

Phase 7 is complete only when the active workspace consistently presents backend-persisted investigation data, every supported capability remains available, the accepted analyst workflows pass verification, and the visual identity/theme requirements are met. A visual-only redesign or documentation update does not count as completion.


## First visual-refresh implementation

The following bounded UI updates have been committed on the feature branch:

- `d14ccd7` — Case Dashboard shell, header and action controls use shared theme tokens; dashboard columns use a safer responsive split.
- `5eda564` — Forensic Agent Status panel uses shared surfaces, borders and text tokens.
- `33aae3d`, `c901190`, `15f0504` — Unified Timeline controls, event cards, borders and text use shared theme tokens; fullscreen remains available.
- `ff50318` — Global focus visibility, form-control focus states, selection styling and reduced-motion support use the existing design tokens.
- `23b4811` — Case Dashboard entity action also uses shared theme tokens.

This is an initial visual refresh, not a complete redesign or Phase 7 completion. No forensic processing, evidence lifecycle or agent execution behavior was intentionally changed. Build and browser verification are still required. The next implementation sequence will cover the app shell/navigation, primary dashboard, evidence workspace, analytical views and reports while preserving all existing capabilities.


### Analyst app-shell refresh — navigation, header and theme consistency

Additional bounded app-shell improvements are committed:

- `5c66142` — Sidebar surfaces, borders, case selector, labels and navigation colors now use shared theme tokens rather than light/dark-only hard-coded colors.
- `3dfe739` — Preserved the theme-aware brand-logo treatment and completed the sidebar appearance-toggle token cleanup.
- `87ce179` — Replaced the final hard-coded muted sidebar text color with the shared muted-foreground token.
- `d1381a3` — Header surface, case breadcrumb, search field, shortcut hint, theme toggle and profile metadata now use shared theme tokens.
- Sidebar navigation landmarks now have descriptive accessible labels, and active destinations expose `aria-current="page"`.
- Existing navigation destinations, case selection behavior, appearance modes, case actions, search behavior and sign-out behavior were retained.

The active `DashboardV2` still contains a separate browser-side parsing/result workflow alongside backend evidence upload. It is deliberately not being removed or redirected in this visual pass: doing so without mapping every dependent view and persistence contract risks losing existing functionality. It remains a priority Phase 7 architecture reconciliation item before the default dashboard can be treated as an authoritative forensic workspace.

No local frontend build or browser theme verification has been reported for these latest commits. The user must pull the branch and run the frontend build before these changes can be considered verified.


### Evidence workspace theme alignment

- `caa59d8` — Evidence Upload page panels, upload/drop surfaces, case metadata, file rows, secondary text and controls now use the existing shared theme tokens. Semantic validation/status colors remain distinct so analysts can still recognize warning, failure and success states.
- `8dc1088` — Removed the now-unused theme-context read after replacing page-specific light/dark branches with shared tokens.
- Existing single-file and batch upload requests, backend validation, polling, filters, evidence listing, integrity metadata and error recovery were not intentionally changed.
- The upload page already describes backend-side validation and analysis; this pass did not alter its data flow or claim local-only parsing.

Build and Dark/Light/Cyber browser checks remain pending for this batch.


### Analytical workspace theme alignment

- `8ee0aec` — Knowledge Graph canvas, evidence-source nodes, edge labels, edge emphasis and graph controls now follow the active VERITECH appearance mode. The React Flow color mode follows Light versus Dark/Cyber, while entity-category accents remain distinct.
- `f2eab24` — Analytics chart gridlines, axis labels and tooltip surfaces now use shared theme tokens, improving readability in Light, Dark and Cyber modes.
- Graph data, entity counts, edge semantics, selection/hover behavior, risk values and analytics calculations were not intentionally changed.
- Relationship caveat remains visible: graph edges represent evidence grouping and are not, by themselves, proof of a verified real-world relationship.

Build and browser verification for this batch are pending.


### Case dashboard graph theme alignment

- `b97ee5e` — Case Dashboard's embedded knowledge graph now uses shared surface, border, text and canvas tokens; its React Flow color mode follows Light versus Dark/Cyber.
- `12682ed` — Completed theme-token cleanup for graph node labels, toolbar controls, selection rings and fullscreen action.
- Existing graph node types, layout modes, pan/zoom, fullscreen, node/edge data and entity-category colors were retained.
- Remaining fixed colors in graph rendering are intentional category/severity accents, not page backgrounds or general text surfaces.

The default dashboard's legacy parsing/data-flow reconciliation remains open. No frontend build or visual regression run has yet verified this cumulative UI batch.


### Backend-first entity workspace consistency

- `87ad647` — The case Entities page now requests backend-persisted entities first instead of allowing a browser-local parsed result to override them.
- A successful backend response is authoritative even when its entity list is empty; local results are not substituted into a valid empty backend response.
- Browser-local findings remain available only when the backend request fails, and the page labels this state as a local fallback with an explicit warning that the results are not confirmed as persisted findings.
- Entity loading now ignores late responses after the case/page changes, preventing stale requests from replacing the currently selected case's results.
- This is a bounded consistency improvement. It does not yet reconcile the dashboard's local parsing flow, AI chat context, graph aggregation or persisted agent lifecycle.
- Verification: source reviewed after commit; frontend build and browser/API integration checks remain pending. No test pass is claimed.


### Backend-authoritative AI Analyst Chat

- `ff33648`, `05ce6d4` — The frontend chat request no longer sends browser-local entity/summary/timeline data as backend evidence context; it now calls the case-scoped `/api/cases/{case_id}/chat` endpoint.
- `b9c2ed0` — The case-scoped backend chat endpoint now builds context only from parsed evidence files associated with the owned PostgreSQL case. It no longer substitutes browser-supplied findings when persisted parsed files are missing or empty.
- `7ca4c50` — Chat welcome and empty-cache messaging now distinguish the absence of browser-local analysis from the availability of backend-persisted case evidence.
- Browser-local keyword answering remains available when the backend request itself is unavailable; it is labelled as offline/local and is not sent as authoritative backend evidence.
- The separate `/api/chat` endpoint remains present for its existing browser-context workflow; the case workspace now uses the persisted case-scoped route.
- Verification: source reviewed after commits. Backend route tests, frontend build and live chat checks remain pending; no successful runtime verification is claimed.


### Chat build regression correction

- User-provided frontend build output confirmed that TypeScript compilation failed in `Chat.tsx`: two remaining UI references still used the removed `hasEvidence` variable after the chat context was changed to backend-persisted evidence.
- `a3f8bdd` — Removed the stale browser-cache gate from suggested questions and replaced the cache-dependent input placeholder. Chat can now be used for a backend case even when no browser-local analysis is cached.
- Verification: the reported build failure is confirmed from the user's output. The correction is committed, but a fresh local `npm run build` is still required; no successful build is claimed for this correction yet.


### Backend-first Knowledge Graph and Investigation Timeline

- `e233717` — The Investigation Timeline page now requests the case-scoped persisted `/timeline` API. It maps parser/agent-produced events into the existing chronology cards and retains the source filename when the API supplies it.
- The Timeline page uses browser-local extracted timestamps only when the backend request fails and a local result exists; that fallback is explicitly labelled. A successful empty or `no_evidence` response remains an authoritative empty timeline.
- `c9ff47e`, `6a9b3cd` — The Knowledge Graph page now loads the case-scoped `/graph` and `/entities` APIs. It maps React Flow graph records and uses persisted entity records to render case/type containment groupings when entity records exist but Neo4j has not yet produced graph nodes.
- Containment/type groupings are presentation structure only; they are not asserted as verified real-world relationships. Existing hover highlighting, node selection, recentering, fullscreen, React Flow controls, and theme-aware styling remain in place.
- If only one backend graph source is available, the page uses that successful persisted source and shows a partial-source notice. Browser-local graph data is used only if both backend requests fail, and the fallback is labelled as unverified local analysis.
- Risk is not displayed as a graph-derived fact because the graph API does not provide a case risk assessment.
- Verification status: source-level implementation reviewed after commits. A fresh local TypeScript/Vite build and browser/API checks are still required; no successful build or runtime integration test is claimed.


### Case dashboard backend-authority reconciliation

- `02d7694`, `a0d2335` — The embedded Case Dashboard now treats a successful case timeline response as authoritative, including an empty response. Browser-local timeline data is shown only when the timeline API request fails and is labelled as an unverified fallback.
- The embedded graph now consumes persisted Neo4j graph nodes/edges and the case entities endpoint. When Neo4j has no nodes but persisted entities exist, it renders those entities as disconnected nodes; it does not create or imply entity-to-entity relationships.
- Case-scoped agent execution status is now authoritative. Global agent/model health is used only to enrich model metadata and can no longer turn a case-specific pending agent into a ready/completed state. If the case status API fails, the UI reports the status as unavailable instead of substituting global health.
- Workspace source labels and recovery warnings distinguish backend-persisted data, browser-local fallback and unavailable sources. A request-sequence guard prevents late responses for a previous case from overwriting the currently selected case.
- `1834ab9` — The embedded Unified Timeline now displays the evidence source filename when the backend supplies it.
- `aa4752a`, `dc9d9d3`, `82d1bc2`, `a3a35ef`, `6b7e35c`, `51f949b` — The root Dashboard's separate local-preview workflow now says files are uploaded to the VERITECH backend, while the browser-local preview remains separate. The UI no longer labels the workflow as offline-only or claims that files are never sent. Its button and success message identify the local preview explicitly; browser-local entity/alert counts are no longer announced as persisted forensic outcomes.
- The root Dashboard no longer infers that all eight backend agents are processing/completed/failed based on the local preview lifecycle. Its Agent Status panel remains available but clearly directs investigators to the case workspace for actual per-case execution status.
- Verification status: GitHub source review completed after commits. Local TypeScript/Vite build, browser verification, case-switch race check, empty-response check, and API-failure fallback check remain pending. No successful local build or runtime test is claimed.


### Evidence Summary backend-authority correction

- `3f9a54b`, `807bf18`, `b1a6806` — The Evidence Summary page now treats any valid backend response as authoritative, including a successful response with zero evidence summaries. It no longer replaces an empty persisted case with browser-local analysis.
- Browser-local summary data is used only after the backend request fails and is labelled as a fallback with an explicit warning. Case changes cancel stale summary responses.
- Empty-state copy now distinguishes a case with no persisted evidence from a backend-unavailable/local-preview state.
- Remaining report work: the separate Reports page still needs backend-first data sourcing and a clear preliminary-report limitation. This is intentionally not marked complete by the Evidence Summary changes.
- Verification status: source reviewed after commits; frontend build and browser checks remain pending.


### Reports workspace — backend-first data and interface refresh

- `a77b37d` — Reworked the Reports page into a structured analyst report workspace with a case overview, source-state indicator, KPI summary, entity table, evidence chronology, graph panel, source-integrity notes and export controls. This is a substantive page-layout and interaction refresh; it retains the existing VERITECH theme tokens and does not introduce a replacement palette.
- The page now requests the case-scoped entities, timeline, summary and graph endpoints. A successful empty response remains authoritative. Partial backend success is shown as partial and does not silently fill missing sections from browser-local results.
- Browser-local analysis is used only if all four backend sources fail and a local result exists; the report labels this fallback explicitly.
- PDF wording now identifies the export as a preliminary forensic report, identifies the data source, and includes limitations. The former unsupported “courtroom report”/court-admissibility implication and browser-local risk rating have been removed.
- The PDF includes the currently available case summary, entities, timeline, graph snapshot and limitations. It remains a client-generated export, not a signed or independently validated evidentiary report.
- Verification status: source implementation committed; local TypeScript/Vite build and browser review are pending. No build or runtime pass is claimed.
- Broader appearance work remains active: the Reports page is the first substantive page-layout refresh in this cycle. Dashboard, evidence workspace, navigation, analytical pages and responsive interaction consistency still require review and implementation.


### Evidence Analysis dashboard — information hierarchy and preview clarity

- `b80e566`, `6ad46d2` — Reworked the DashboardV2 header into a clearer investigation-workspace hero with a case identity block, explicit browser-preview indicator and a focused new-evidence action.
- Replaced the plain metric strip with responsive preview cards, improved spacing and hover feedback. Metrics now explicitly say preview files, preview processed, preview entities and preview matches; helper text distinguishes browser-local preview counts from persisted case findings.
- Updated the dashboard introduction to explain that uploads go to the backend while this page separately creates a browser-local preview. The case workspace remains the location for persisted findings and per-case agent execution.
- No evidence ingestion, parser, task dispatch or local preview processing behavior was intentionally changed.
- Verification: source update committed; local TypeScript/Vite build and visual browser review remain pending.


### Reports wording refinement — investigator-facing language

- `a57871e`, `1e5e2a7` — Replaced implementation-oriented and overly generic interface wording with direct case-report language. Labels now refer to case database records, recorded entities, evidence dates, case summaries and report notes.
- Empty states now say plainly when no summary, entities, timeline events or graph information are recorded.
- PDF title and export confirmation use “Forensic Case Report” / “Case report PDF”. The report notes explain the limits of the available information in plain investigative language.
- Case metadata, evidence values, entity records, counts and source filenames are not rewritten for presentation. The case name continues to come from the saved case record.
- Local frontend build and browser/PDF review are still pending; no verification pass is claimed.

### Sidebar navigation and workflow grouping

- `74fd830` — Reorganized the persistent sidebar into three investigator-oriented groups: Overview, Investigation, and Analysis & review.
- Evidence, entities, knowledge graphs, case timeline and event log are grouped together as investigation work. Ask VERITECH, analyst notes, reports, analytics and cross-case intelligence are grouped as review/analysis tools.
- Kept all existing routes, case selection behavior, theme controls, account controls and navigation destinations. The change is an information-architecture and interaction-surface refinement, not a palette replacement.
- Reduced navigation label casing and tightened icon/text alignment for a quieter, more professional workspace.
- Verification: committed to `feature/location-financial-forensics`; local TypeScript/Vite build and visual checks across Light, Dark and Cyber themes are pending. No build or browser pass is claimed.


### Analyst-first design system baseline

- `0ced25d` — Added root `DESIGN.md`, documenting the existing VERITECH visual identity from the current runtime tokens: navy/slate surfaces, gold brand accent, semantic status colors, restrained shape language and the existing typography direction. The document explicitly preserves the `/logo.png` asset and the Dark, Light and Cyber themes.
- `9debf8b` — Added root `UX-CONTRACT.md` to establish shared ownership for the application shell, navigation, brand mark, theme, cards, notifications, API access and case state. It records analyst workflows, backend source-of-truth rules, accessible interaction expectations and verification requirements.
- The selected direction is a calm, professional forensic workstation: keep the interface simple, prioritize case context and the next useful analyst action, use progressive disclosure for advanced controls, and avoid decorative complexity.
- This is a design/behavior baseline only. It does not claim that the full UI redesign is implemented or verified. Existing logo, theme values, routes, backend behavior and forensic capabilities remain protected constraints.
- Next implementation work should use these documents to refine the shared shell and then migrate high-use analyst workflows (case overview and evidence workspace) in bounded changes. Keep existing feature paths available.
- Verification status: documentation committed remotely. No local build, browser, keyboard, responsive or theme verification is claimed by this documentation change.


### Shared shell, case management and evidence workspace — first implementation pass

The following UI refinements are committed on the feature branch. They preserve the existing VERITECH logo asset, theme palette, routes, API calls and evidence lifecycle behavior:

- `461b92f` — Simplified the top header around the current case and primary workspace action. Removed the inactive notifications control, duplicate theme switcher, hard-coded analyst role and non-functional keyboard shortcut hint. Header entity search is now explicitly labelled as browser-preview-only and has a clear action; it is not presented as a search of saved case records.
- `45ba85e` — Added a keyboard-accessible skip-to-content link and focus target. Workspace loading/error notices now use theme-aware semantic tokens and shorter analyst-facing wording.
- `19f2d70`, `a5a8e4c`, `a84cec8` — Simplified Case Management: the create form is collapsed by default and opens from the explicit Create case action (or the existing `?new=1` route). Case list labels now describe saved case records rather than browser-local records. Table columns remain available with horizontal overflow on narrow screens; status styling distinguishes open, in-progress and closed states. Case text and controls use shared theme tokens.
- `743667b` — Refined Evidence Workspace language, status colors, filter labels and search clearing. The drop area is now a labelled drop region rather than a clickable non-semantic container; file selection remains available through explicit Choose files and Upload folder buttons. The evidence table retains horizontal scrolling at narrow widths.
- `4bc184d`, `8fc98c8`, `119f62c`, `9a1856a` — Simplified sidebar and brand wording, made theme selection state programmatically available, and retained the existing VERITECH logo while describing the product as a Digital Forensics Workspace.
- `9c9c829` — Removed hover elevation/border changes from the shared non-interactive Card surface to avoid implying that display-only panels are clickable.
- `7358c53` — Added standards-based theme-aware scrollbar styling while retaining browser-specific fallbacks.

**Scope boundary:** This is the first bounded implementation pass, not a completed redesign. No backend, parser, evidence upload API, task orchestration or forensic finding logic was intentionally changed. Existing functionality and routes were retained.

**Verification status:** GitHub source updates are committed. The user's Windows checkout has not been built or visually inspected in this turn. TypeScript/Vite build, browser interaction, mobile navigation, evidence upload regression, and Dark/Light/Cyber theme checks remain pending. No successful test/build is claimed.


### Case dashboard language and source transparency

- `cab06d6` — Replaced internal data-source labels with analyst-readable descriptions (saved case records, saved agent records, browser preview not saved, unavailable/loading). Warnings now explain what the analyst is seeing without exposing API implementation language. The refresh control is disabled and shows progress while the case data is reloading.
- `f76247c`, `45f017e` — Standardized the header and evidence search clear controls so each search field has one explicit clear action rather than competing native and custom clear buttons.
- No case data, evidence, API routes, agent execution state or forensic findings were changed.
- Verification remains pending: local TypeScript/Vite build, browser review, keyboard/focus checks, responsive layout and Dark/Light/Cyber theme checks. No runtime pass is claimed.


### Evidence analysis dashboard refinement

- `cc11f47` — Reworked the Evidence Analysis landing screen into a quieter, denser analyst workspace: removed the decorative glow/gradient and hover-lift metric cards, tightened the header and controls, and applied the existing theme tokens to graph nodes, edges, file states, severity indicators and entity labels.
- The graph now follows the selected Light/Dark/Cyber theme instead of being permanently rendered in dark mode. Its node and edge colors use the shared theme variables.
- The folder-group table control is now a real keyboard-operable button with `aria-expanded`, rather than a clickable table row.
- The file drop area is now a labelled drag-and-drop region; browse and folder selection remain explicit buttons.
- Preview-only outputs are now labelled as such: preview knowledge graph, preview timeline, local preview summary/risk, preview matches and preview entities. This prevents browser-local preview output from being mistaken for persisted forensic findings.
- `c45aaf5` — Replaced the misleading eight-agent idle list on this browser-preview page with a direct explanation and link to the case workspace, where backend per-case agent execution is shown.
- `772bcc5` — Aligned remaining preview match, timeline severity and confidence indicators with semantic theme tokens.
- No parser, upload API, agent execution, case record, backend finding or forensic correlation logic was changed intentionally.

**Verification status:** Source changes are committed. The user's local frontend build and browser verification have not yet been run. Check React Flow in all three themes, folder expansion with keyboard, drag/drop and file/folder browsing, preview processing, and that the Case Workspace link opens the selected case. No build/test success is claimed.


### Case Workspace components and investigator feedback

- `5ada212`, `20d8108`, `37a7a88` — Restyled the case-specific agent execution panel with semantic theme tokens, simpler labels and clearer descriptions of the eight registered analysis agents. Per-case statuses remain sourced from the existing case-scoped API response.
- `affd22b`, `f0c2e31`, `a5483fe` — Restyled the analyst feedback panel for Dark, Light and Cyber themes, added accessible status/error announcements, replaced promotional wording with plain analyst language, and clarified the extracted/corrected value fields. The existing feedback API request and actions are unchanged.
- `39915c6`, `c8a1b5b`, `bd37cff` — Refined the case timeline with theme-aware category/status colors, removed glow effects, improved empty/loading copy and added keyboard operation to event selection.
- `f5b3b11`, `5ebfb30` — Simplified knowledge graph nodes and controls, removed neon/glow styling, applied theme semantic tokens, made active pan/layout states programmatic with `aria-pressed`, and improved zoom control accessible names.
- `be1902a` — Added saved case number, status, type, priority and classification to the Case Workspace header when those fields are present on the selected case record. Source labels now say saved backend records or saved agent execution records.
- These are presentation, wording and accessibility changes. They do not alter agent algorithms, graph relationships, timeline records, case metadata, feedback API semantics or forensic conclusions.

**Verification status:** Remote source changes are committed. Build and runtime checks are still outstanding in the user's local checkout. Verify all three themes, graph pan/zoom/layout/fullscreen, timeline selection by mouse and keyboard, agent state rendering, feedback confirmation/correction, and case switching. Do not mark Phase 7 complete until these checks pass.


### Sidebar navigation TypeScript correction

- `850f079` — Added a shared `NavItem` type for the three sidebar navigation groups. The optional `matchPrefix` and `badge` properties are now declared on the common item shape, so all navigation groups can be rendered through the same typed component logic without TypeScript union-property errors.
- This is a typing-only correction. Navigation destinations, active-route matching, labels, badges, case selection and visual styling are unchanged.
- The user's first local build after pulling the preceding UI refresh reported TS2339 at `Sidebar.tsx:175`. This correction addresses that reported error. The build has not yet been rerun, so the overall frontend build remains unverified.

### Evidence Summary forensic review visibility — 27-Dec-2026

- `3ccc156` — The Evidence Summary now displays deterministic financial review candidates and geospatial review counts/flags from the persisted per-evidence summary. Partial archive processing is called out, with parser failure details shown rather than implying every archive member was analyzed.
- Financial and geospatial UI copy explicitly describes outputs as review candidates. It does not present statistical patterns as proof of fraud, GPS metadata as authenticated, or device proximity/movement as proof of a person's presence or travel.
- Verification pending: run the frontend TypeScript/Vite build and inspect the Evidence Summary with empty, populated and partially parsed evidence in Light, Dark and Cyber themes. No build or browser pass is claimed by this GitHub editing session.

# Phase 7 — Authoritative Investigation Workspace

**Status:** PLANNED  
**Dependency:** Stable backend APIs and report contracts

## Objective

Make the active React workspace a reliable presentation and review layer over backend-persisted evidence, findings, graph, timeline and reports.

## Scope

- Audit active routes and API contracts; retire or isolate stale legacy components safely.
- Remove remaining browser-side forensic parsing as backend capabilities become available.
- Standardize upload, processing, partial, unsupported, corrupt and failure states.
- Display backend-persisted findings and source provenance.
- Align timeline, entity, communication, location, financial, graph and report views with backend data.
- Provide transparent empty, loading, partial and error states.
- Add frontend component/API tests and accessibility checks.
- Preserve existing user workflows and visual design where practical.

## Acceptance criteria

- [ ] No browser result can overwrite backend findings.
- [ ] UI status matches backend lifecycle exactly.
- [ ] Evidence and findings open their source references.
- [ ] Views handle partial/failed/unsupported evidence accurately.
- [ ] Frontend tests cover critical investigation workflows.

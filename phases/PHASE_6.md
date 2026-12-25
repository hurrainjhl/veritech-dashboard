# Phase 6 — Forensic Reporting and Case Documentation

**Status:** IN PROGRESS — technical report foundation committed; verification pending  
**Dependency:** Verified evidence metadata, artifacts, findings, graph and review history

## Objective

Generate reproducible case reports from backend-persisted data, with complete traceability and explicit limitations.

## Scope

- Establish a single backend-authoritative report generation service and API.
- Include case metadata, evidence inventory, original filenames, sizes, SHA-256, custody events and integrity checks.
- Include parser/tool/model versions, processing timestamps, artifact/finding references and source quotations/locations.
- Include timeline, communication, location, financial and graph analyses with methods and uncertainty.
- Include analyst reviews, corrections, unresolved errors, unsupported formats and processing limitations.
- Version reports and preserve generation manifests.
- Verify generated files exist, are complete and can be independently re-opened.
- Avoid legal conclusions and never claim court admissibility without jurisdiction-specific validation and expert review.

## Acceptance criteria

- [ ] Reports are generated from persisted backend records.
- [ ] Every material finding has a source reference.
- [ ] Evidence integrity and custody information is included.
- [ ] Tool/model versions and limitations are disclosed.
- [ ] Report artifacts are versioned and verifiable.


## FYP-II implementation — technical report foundation

**Status:** IN PROGRESS — implementation committed; local backend/frontend verification pending.

### Implemented in this work cycle

- `f33fb18`, `97a4d7b`, `100aaa2` — Replaced the unused preliminary report helper with a ReportLab technical-report generator. It writes a structured JSON snapshot and a paginated PDF into case-scoped report storage using temporary files and atomic replacement.
- `6ac3404`, `3507b23`, `c90902d`, `1dd0690`, `9529025` — Added authenticated case-report generation, report-version listing and PDF/JSON download endpoints. Generation is serialized against the case row; report metadata and both artifact hashes are recorded in the case audit log.
- The report is assembled from PostgreSQL case/evidence/agent/audit/note records, parser artifacts whose case ID, evidence ID and source SHA-256 match the evidence record, and the persisted Neo4j graph/entity records. Browser-local preview entities are never included.
- Every evidence item is re-hashed from its stored file during report generation. The report records match, mismatch or unavailable and retains the original ingestion hash. A mismatch or unavailable file is explicitly disclosed; it does not get labelled verified.
- The report includes case information, evidence inventory, SHA-256 values, validation and analysis status, read-only state, parser-backed entities and chronology, per-evidence agent findings (including location and financial outputs when present), graph records, agent execution state, audit history, analyst notes, examination environment and limitations.
- Source evidence IDs and source SHA-256 values are attached to parser-backed findings. Parser artifacts that do not match the evidence row's case/evidence IDs and source hash are excluded.
- The PDF and JSON manifest are versioned by report ID/version. The audit log records the report ID, version, PDF and JSON SHA-256, sizes, evidence count and integrity summary.
- The report explicitly avoids claims of court admissibility, examiner certification or signed expert opinion. It identifies missing physical seal/recovery memo/device acquisition records, missing parser/model version identifiers and timezone-unspecified timestamps as limitations.
- `69abd5e` — Added a ReportService test covering JSON/PDF creation, artifact hash verification and preservation of Type mismatch/Unknown evidence statuses.
- `be24592`, `a1d0138`, `16adb0c`, `f73ef8f`, `6ad5c6b` — Updated the Reports page and API client. The page now shows saved evidence inventory, validation/analysis states, hashes, audit history, saved entities/timeline/graph, report versions and JSON/PDF downloads. It no longer falls back to browser-preview entities when backend data is unavailable.

### Current-case handling

The case used for the initial review is **D-case-file / VT-5ACBA72EF1**. Its two uploaded items must remain visible as evidence records:
- `SCHARDT.002.txt` — 635.4 MB, currently Type mismatch.
- `SCHARDT.001` — 635.4 MB, currently Unknown.

Neither item is represented as parser-validated or successfully analysed solely because its upload hash was recorded. The report will include their recorded validation status and perform a fresh SHA-256 read of each stored file at generation time. This reads approximately 1.27 GB across the two files and may take time. Do not rename, modify, re-upload or delete these source items as part of report verification.

### Verification still required

- [ ] Run `python -m unittest tests.test_report_service -v` in the backend virtual environment.
- [ ] Run the complete backend test suite.
- [ ] Restart the local FastAPI backend so the new routes are loaded.
- [ ] Confirm `GET /api/cases/{case_id}/audit` and `GET /api/cases/{case_id}/reports` work for an authenticated case owner.
- [ ] Generate one report for D-case-file and confirm the two evidence statuses remain Type mismatch and Unknown.
- [ ] Confirm both stored-file hash rechecks return match, mismatch or unavailable accurately.
- [ ] Download and reopen the PDF and JSON manifest; independently recompute their SHA-256 values and compare with the report receipt/audit event.
- [ ] Confirm another user cannot list, generate or download this case's reports.
- [ ] Run `npm run build` and verify the Reports page uses saved backend data only.

### Deferred to FYP-III

Formal parcel/seal intake, recovery memo fields, device acquisition and write-blocker records, examiner-to-examiner custody transfers, examiner signatures/approvals, legal-template variants and jurisdiction-specific legal review remain deferred. The current report is a preliminary technical snapshot, not a court-compliance certification.


### Report integrity and usability refinements

- `617d2b0` — Report artifact writing now removes a partially moved JSON/PDF pair if the second atomic replacement fails.
- `1dd0690`, `9044910` — Parser-derived findings are included only when the parsed artifact's case ID, evidence ID and source SHA-256 match the persisted evidence record. The source SHA-256 is retained with each finding.
- `d4a718f` — The agent execution table was fitted to the A4 printable width.
- `5c6a4b0`, `3d2a8ad` — The Reports workspace uses decimal file-size units and warns whenever a generated report contains integrity, evidence-validation or scope limitations.
- The current branch head is `9044910`. No automated workflow run is configured/available for this head; local backend tests, frontend build and report download verification remain outstanding.

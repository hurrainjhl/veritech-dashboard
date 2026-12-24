# Phase 6 — Forensic Reporting and Case Documentation

**Status:** PLANNED  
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

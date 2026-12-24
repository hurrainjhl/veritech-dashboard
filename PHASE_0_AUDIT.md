# VERITECH Phase 0 — Existing Project Audit and Architecture Map

**Audit date:** 2026-12-25  
**Repository:** `hurrainjhl/veritech-dashboard`  
**Audited branch:** `feature/location-financial-forensics`  
**Audited commit:** `00ae293d14b6e2e92edd0c102648f911ba510e00`  
**Scope:** Read-only repository inventory and source audit. No application code, database, dependency, or infrastructure files were changed for this audit.

## 1. Executive assessment

VERITECH has a substantial working foundation: FastAPI, PostgreSQL/SQLAlchemy, Celery/Redis, local Ollama inference, eight registered forensic agent classes, a parser collection, E01 handling, Neo4j graph persistence, case-scoped APIs, a React investigation workspace, feedback capture, and report-generation code.

However, the repository currently contains **three overlapping evidence-processing experiences**:

1. The default backend upload pipeline: FastAPI upload → file storage/hash → Celery `process_evidence` → parsers → eight agents → Neo4j → parsed JSON/summary files.
2. A second backend analysis pipeline: manual `POST /cases/{case_id}/analyze` → Celery `run_evidence_analysis` → legacy `ai_service` analysis → Neo4j → cross-case alerts → report generation. This path also reads active-learning examples.
3. A browser-side parser: the active React Evidence Upload page uploads evidence to the backend and also runs `parseEvidence` / `parseFolderEvidence` in the browser for applicable files. Browser results are persisted through the case-workspace API.

These paths do not have one authoritative result store or a single consistent processing lifecycle. This is the highest-priority architectural issue to resolve after Phase 0.

**Overall Phase 0 conclusion:** The existing system is a functioning prototype with meaningful implemented modules, but it is not yet a complete universal forensic platform. The six original modules are all present to some degree; none should be labelled fully complete against the master requirements.

## 2. Repository and Git audit

- Current feature branch: `feature/location-financial-forensics`.
- Audited HEAD and origin branch were aligned at `00ae293`.
- The latest commits include financial evidence-validation and Neo4j write-outcome handling.
- The user reported one local-only modification: `backend/docker-compose.yml`. It must be preserved.
- Existing stash `stash@{0}` is a backup of earlier VERITECH work and must remain untouched.
- No work was performed on `main`; no merge to `main` was attempted.
- Repository contains separate root and backend Docker Compose files, and separate root and backend migration directories. Their intended ownership and drift should be documented before future infrastructure changes.

### Repository layout (high-level)

- `backend/app/api`: FastAPI routes for authentication, cases/evidence, data/visualizations, tasks, alerts and chat.
- `backend/app/core`: configuration, SQLAlchemy database setup, security and Celery configuration.
- `backend/app/models`: SQLAlchemy models and Pydantic request/response schemas.
- `backend/app/services/agents`: eight agent implementations and shared base agent.
- `backend/app/services/parsers`: file detector, text/email/image/office/encrypted parsers, transaction extractor and E01 parser.
- `backend/app/services`: Neo4j, LLM/Ollama, active learning, location/financial analysis, file handling and report services.
- `backend/app/worker`: Celery processing tasks.
- `backend/tests`: Python unittest suites for API, agents, parsers, models/services and integration paths.
- `frontend/src`: active Vite + React + TypeScript application, contexts, pages, components and API client.
- `frontend/*.jsx` (root-level legacy components): separate older component set; the active entry point is `frontend/src/main.tsx`, which imports `src/App.tsx`.
- `backend/migrations`: Alembic migration history.
- `migrations/` (repository root): separate SQL migration for an InsForge-style schema; it is not the backend Alembic migration chain.

## 3. Current architecture map

### Intended architecture

`Analyst → React investigation workspace → FastAPI → secure evidence storage + PostgreSQL → Celery/Redis → extraction/parsing → eight forensic agents → Neo4j knowledge graph → visualization/reporting → analyst feedback`

### Actual architecture observed

**Upload path A — default evidence upload**
1. React `EvidenceUpload.tsx` calls `uploadAndRegisterEvidence`.
2. FastAPI `POST /api/cases/{case_id}/evidence` checks case ownership.
3. `FileSecurityService.save_evidence_file` streams the upload to local configured storage and calculates SHA-256.
4. `FileDetector` detects MIME/category using libmagic when available, otherwise extension fallback.
5. Evidence metadata is inserted into PostgreSQL `evidence_files`.
6. Celery `process_evidence` is queued.
7. Worker re-verifies SHA-256, handles ZIP/E01 paths, routes files to parsers, invokes all eight agents serially for each parsed file, aggregates selected findings, and attempts Neo4j writes.
8. Parsed output and summary are written as JSON files under the configured evidence storage directory.
9. Frontend separately performs browser-side regex parsing for applicable uploads and saves its result/workspace through the case workspace endpoint.

**Upload path B — manual case analysis**
1. React/API can call `POST /api/cases/{case_id}/analyze`.
2. This endpoint queues `run_evidence_analysis`, not `process_evidence`.
3. The endpoint currently selects only the first evidence row from the query result, even when multiple evidence IDs were supplied.
4. The task reads text/raw preview, passes reviewed feedback examples to `ai_service`, writes entities/relationships to Neo4j, checks cross-case graph matches, and calls the report service to generate JSON/PDF files.
5. This is a different analysis implementation from the default upload path and does not use the same eight-agent execution loop.

**Visualization and persistence**
- PostgreSQL is used for users, cases, evidence metadata, case notes, agent statuses, case workspace JSON, cross-case alerts and a generic audit-log model.
- Parsed backend outputs are primarily stored as JSON files, not normalized parsed-record/artifact/finding tables.
- Neo4j stores graph nodes and relationships and supplies graph visualization and entity queries.
- Timeline and GPS endpoints read parsed JSON files; graph endpoint queries Neo4j; network endpoint explicitly reports `not_implemented`.
- React's `ForensicsContext` stores browser-derived results and workspace state through the backend case-workspace API.
- Frontend reports currently construct a PDF from browser-side `ForensicsContext` results. Backend `ReportService` is invoked by the manual/legacy worker path, not exposed as a dedicated report API in the registered route set.

## 4. Six-module implementation audit

Status vocabulary follows the master requirements: COMPLETE, PARTIALLY IMPLEMENTED, MISSING, IMPLEMENTED BUT NOT TESTED, BROKEN.

| Original module | Status | Evidence and gap |
|---|---|---|
| 1. Evidence ingestion and parsing | PARTIALLY IMPLEMENTED | Single-file upload, streaming write, SHA-256, local read-only permission attempt, MIME/category detection, text/email/image/office/encrypted parsers, ZIP handling and E01 parser exist. Missing universal signature validation, resumable/batch upload, complete format adapters, normalized record storage, robust archive limits and authoritative processing statuses. |
| 2. Multi-agent engine | PARTIALLY IMPLEMENTED | All eight original agent classes are registered and instantiated through a canonical registry. Agent outputs use structured dictionaries and some quote validation. Execution is serial and broad (all agents per parsed file), not evidence-based parallel routing. Some agent capabilities are intentionally limited; per-file result aggregation is incomplete for some agents. |
| 3. Knowledge graph | PARTIALLY IMPLEMENTED | Neo4j service supports case roots, entity nodes, relationships, graph queries, timeline/entity views and cross-case matching. Location/financial nodes and some relationships are persisted. There is no complete artifact/finding provenance graph or general same-case entity resolution across evidence. Vector retrieval is not present in the inspected backend tree/dependencies. |
| 4. Model training and active learning | PARTIALLY IMPLEMENTED | Analyst confirm/correct feedback is captured in case-scoped JSON records and the manual analysis task retrieves examples as bounded context. Default `process_evidence` upload path does not use those examples. No feedback database model, finding-linked review workflow, false-positive/inconclusive labels, dataset/model versioning, evaluation gate or controlled model deployment was identified. |
| 5. Reporting | PARTIALLY IMPLEMENTED | A backend ReportService can generate JSON/PDF in the manual analysis path; a frontend PDF export exists. Neither currently provides the full required evidence inventory, hashes, chain-of-custody events, parser/tool versions, source-level citations, limitations and analyst validation history through one authoritative report workflow. No dedicated report route was found in the registered API routers. |
| 6. Backend and frontend | PARTIALLY IMPLEMENTED | FastAPI, SQLAlchemy/PostgreSQL, Celery/Redis, Neo4j, Ollama, authentication, case APIs and a substantial React workspace exist. The active frontend is Vite/React/TypeScript, despite stale documentation describing Next.js. Browser and backend processing paths overlap; storage is local-filesystem based; processing states and data sources are inconsistent. |

## 5. Detailed capability audit

### 5.1 Evidence upload, integrity and storage

**Implemented**
- Case-scoped authenticated upload endpoint.
- Server-side streaming write in 1 MiB chunks.
- SHA-256 calculated while writing.
- Per-file limit of 50 GiB.
- Unique stored filename and original filename metadata.
- Read-only permission attempt.
- Worker recomputes SHA-256 before processing.
- Evidence records linked to cases and task IDs.
- Evidence listing and task-status endpoints.
- Configurable evidence and report directories.

**Gaps / risks**
- No resumable upload protocol or first-class batch upload endpoint; frontend loops over files and queues individual tasks.
- No content-signature validation that reliably rejects extension/MIME mismatch.
- `FileSecurityService.set_read_only` catches permission errors and only prints a warning, while the upload route still stores `is_read_only=True`. The database flag therefore does not prove the file was actually made read-only.
- `EvidenceFile` does not store uploader identity or a structured chain-of-custody event history.
- `AuditLog` exists as a model but was not observed in the inspected upload/processing path as an actively written audit trail.
- Case deletion removes stored evidence files. This requires an explicit retention/deletion policy and stronger forensic safeguards before production use.
- Storage is configured as a local filesystem path; no object-storage adapter/abstraction was identified.
- Browser code reads some files into memory before upload. Large-file handling is partially optimized, but resumability and robust client memory management are absent.

### 5.2 File detection and parser routing

**Implemented**
- FileDetector uses libmagic when available and extension fallback otherwise.
- Categories include text, email, image, office, PDF, network, archive, disk image, binary and unknown.
- Parsers exist for text, email, images, Office formats, encrypted/unknown binary analysis and E01 disk images.
- Transaction extraction exists for CSV/JSON and Office spreadsheet paths.

**Gaps / risks**
- `_is_supported` treats a matching extension OR MIME prefix as supported; it does not require agreement or validate a content signature.
- When libmagic is unavailable, MIME is inferred from the extension. The recent test environment logged that python-magic/libmagic was unavailable and fallback detection was used.
- The detector can classify PDF and PCAP as supported, but the inspected parser registry does not include a PDF or network-capture parser.
- `_parse_single_file` routes unrecognized categories to `EncryptedParser`; unsupported is therefore conflated with unknown binary analysis.
- PDF/network categories are not routed to dedicated parsers in the inspected router.
- There is no general parser registry/adapter selection framework, parser version record or standardized per-record source reference model.
- EncryptedParser measures entropy/byte distributions and correctly labels encryption as unconfirmed; these statistics cannot establish encryption or identify a format.

### 5.3 Archive and disk-image processing

- ZIP and E01 paths exist in `process_evidence`.
- E01 extraction results can be preserved in case-scoped storage with a manifest.
- ZIP members are currently read fully into memory with `zip_ref.read`; no member-count, per-member size, aggregate uncompressed size, compression-ratio, recursion or time limits were observed.
- ZIP path validation filters `..` path segments and uses a string `startswith` containment check. This is weaker than rejecting unsafe names and verifying containment with `os.path.commonpath`; symlink/special-file handling is not established.
- General ZIP extracted artifacts are temporary and are removed after processing; they are not stored as durable artifact records with parent-child provenance.
- E01 support depends on optional native libraries (pyewf/pytsk3) and platform compatibility. RAW/DD/IMG, ISO, VHD/VHDX and VMDK support was not found as a complete extraction pipeline.

### 5.4 Eight original agents

All eight are present in `agent_registry.py` and retain their original roles:

| Agent | Current implementation | Assessment |
|---|---|---|
| Entity Extraction | Local LLM extraction with quote-supported values and source-file attribution | PARTIAL — depends on parser text coverage and local model availability |
| Communication Analysis | Explicit literal indicator rules plus DistilBERT SST-2 sentiment | PARTIAL — SST-2 is sentiment, not a threat classifier; no match does not prove safety |
| Timeline Reconstruction | Extracts/orders evidence-backed timestamps | PARTIAL — provenance exists in some paths; needs normalized event storage and cross-source validation |
| Location Analysis | Place mentions and EXIF GPS; deterministic proximity/movement analysis exists | PARTIAL — cannot establish GPS authenticity or person presence |
| Financial Analysis | Parser-first transaction extraction, quote validation and deterministic anomaly/cycle candidates | PARTIAL — candidates are not criminal conclusions; source normalization and persistence need broader validation |
| Steganography Detection | Reviews parser-provided metadata/indicators and explicitly says pixels were not analyzed | PARTIAL — no image-pixel steganalysis implementation observed |
| Encrypted File Detection | Entropy/BFD and Random Forest classification with cautious unconfirmed-encryption semantics | PARTIAL — classifier scope and calibration require validation; entropy alone is insufficient |
| Vault Application Detection | LLM checks explicit parser indicators; RF model blocked pending 14-feature schema | PARTIAL — RF inference is not operational |

Additional execution gaps:
- The default worker invokes all agents serially for each parsed file rather than routing only relevant agents or executing safe work in parallel.
- The result dictionary retains one successful result per agent; several finding types are aggregated explicitly, but steganography/vault/encrypted results are not generally merged across every file.
- Per-agent errors are isolated in parts of the pipeline, but execution history and finding-level provenance are not normalized into database records.
- A registry readiness result means a dependency/agent is available; it does not prove every agent's forensic capability is complete.

### 5.5 Knowledge graph and cross-evidence intelligence

**Implemented**
- Neo4j service and live connection integration.
- Case-root, entity and relationship writes.
- Graph response for React Flow.
- Entity and timeline query paths.
- Cross-case entity matching via Neo4j.
- Cross-case identical-file matching by SHA-256 from PostgreSQL evidence metadata.
- Alert ownership filtering and analyst dismissal.
- Location and financial nodes/relationships in the newer processing path.
- Recent tests verified Neo4j write outcomes and a live isolated integration scenario.

**Gaps**
- No vector database integration, embedding pipeline or semantic retrieval store was found in the inspected backend tree or requirements.
- No general artifact/finding node model with source-record references.
- Same-case cross-evidence entity resolution is incomplete; source-specific entities can remain separate graph nodes.
- Some graph write paths are bounded (for example, capped entity/location/transaction batches); graph sync status is tracked in the newer task.
- Network-flow extraction endpoint explicitly returns `not_implemented`.
- A live service-level Neo4j test does not establish the full frontend upload → parser → agent → graph → visualization workflow end to end.

### 5.6 Active learning

**Implemented**
- Feedback UI supports confirm/correct.
- Authenticated case-scoped endpoint verifies case ownership.
- Feedback records include author, entity type/name, correction, action and timestamp.
- Records are written atomically as individual JSON files.
- Manual `run_evidence_analysis` reads bounded reviewed examples and passes them to `ai_service`.

**Gaps**
- The default upload task `process_evidence` does not retrieve these feedback examples.
- Feedback is not linked to a stable finding/prediction/artifact identifier.
- No false-positive, inconclusive, needs-investigation, parser-correction or timeline-correction workflows.
- No dataset versioning, model versioning, evaluation pipeline or controlled model deployment.
- Feedback records are filesystem JSON, not a relational audit trail.
- A stored correction is context for a later legacy analysis, not automatic model training; model weights are not updated.

### 5.7 Reporting

- Backend JSON/PDF report generation exists in `ReportService` and is called by `run_evidence_analysis`.
- The default upload pipeline `process_evidence` does not call this report service.
- Frontend `Reports.tsx` creates a client-side PDF from browser-side `ForensicsContext` results.
- The report page is therefore not yet a single backend-authoritative report workflow.
- Current report content is preliminary and does not meet the master report requirements for evidence inventory, chain-of-custody history, source-level traceability, processing tool/model versions, limitations and analyst validation history.
- The backend PDF helper catches build exceptions and returns a path; callers should verify the file exists and is complete before marking report generation successful.
- Do not describe current output as court-admissible. It is preliminary reporting until the full acceptance criteria are implemented and independently validated.

### 5.8 Frontend and API integration

**Active frontend**
- `frontend/src/main.tsx` is the Vite entry point.
- `frontend/src/App.tsx` registers the active React Router routes.
- `frontend/package.json` runs Vite and TypeScript; it is not a Next.js application.
- The root-level `frontend/*.jsx` components are not imported by the active `src/main.tsx` path in the inspected application entry.

**Implemented views**
- Dashboard, cases, case workspace, evidence upload/summary, timeline, entities, chat, knowledge graph, network graph, GPS map, cross-case intelligence, notes, analytics, settings and reports.
- API client calls FastAPI endpoints for cases, uploads, summary, task status, graph, timeline, entities, agents, alerts and feedback.
- Workspace state is persisted through case workspace API.

**Gaps / inconsistencies**
- EvidenceUpload UI says files are parsed locally and never uploaded, but the same component calls the backend upload API.
- Small files are uploaded to the backend and then browser-parsed; large files may use only backend processing. Folder uploads queue individual backend tasks and also run a separate browser batch parser.
- EvidenceSummary can fall back to browser-local results when backend summary data is absent.
- Reports are generated from browser-local results, not the authoritative backend parsed evidence/report records.
- Backend `process_evidence` sets evidence status to `parsed`, but frontend `mapEvidence` maps only `completed` to Analyzed and `analyzing` to Processing; `parsed` currently falls through to Pending.
- Frontend has no test files in the inspected source tree; frontend build/runtime behavior has not been independently re-run as part of this audit.

## 6. Database, migrations and persistence audit

### SQLAlchemy/PostgreSQL models found
- `User`
- `Case`
- `CaseWorkspace`
- `CaseNote`
- `EvidenceFile`
- `AgentStatus`
- `CrossCaseAlert`
- `AuditLog`

### Missing normalized persistence models
No dedicated relational models were identified for:
- Evidence artifacts and parent-child artifact relationships.
- Parsed records and parser execution versions.
- Forensic findings and supporting source references.
- Processing runs and per-stage status history.
- Chain-of-custody events.
- Active-learning feedback and review history.
- Model/dataset versions and evaluation runs.
- Report metadata and immutable report versions.

Backend Alembic currently contains one migration for case ownership/workspaces. The root-level SQL migration is a separate InsForge-oriented schema for cases/evidence/entities and should not be confused with the FastAPI backend schema. Startup currently calls SQLAlchemy `create_all` and then applies Alembic migrations; this schema ownership/order should be reviewed before adding migrations.

## 7. Test and runtime evidence

Evidence available from the current project work:

- Backend unittest discovery: **74 tests run, 74 passed** (322.444 seconds), using the local source after the financial evidence-validation test correction.
- Corrected financial validation test passed independently.
- `pip check` reported no broken requirements.
- Agent registry diagnostics previously reported 8 registered/ready agents, with the Vault RF model explicitly schema-blocked; readiness is not equivalent to full capability.
- Live isolated Neo4j integration checks passed for temporary case/entity/relationship writes and cleanup.
- PostgreSQL, Redis and Neo4j connectivity were previously verified in the development environment.
- `python-magic`/libmagic was unavailable in the recorded test environment, so extension fallback was used.
- No pytest installation was reported; unittest is the current test runner.
- Full upload-to-report frontend/backend end-to-end workflow and frontend build were not independently verified in this audit.

## 8. Prioritized architecture risks

| Priority | Finding | Why it matters |
|---|---|---|
| P0 | Three overlapping processing paths (backend upload, backend manual analysis, browser parser) | Results and status can disagree; analysts may see a different result from what backend agents/graph persisted |
| P0 | File type support is not content-signature validated; unsupported files route to EncryptedParser | Unsupported/corrupt evidence can be misclassified and processed under an incorrect interpretation |
| P0 | ZIP extraction lacks resource limits and robust path/symlink validation | Archive bombs, memory exhaustion and path traversal risks in untrusted evidence processing |
| P1 | Evidence metadata/status model is too small for validation, provenance and processing stages | No reliable end-to-end evidence lifecycle or traceable artifacts/findings |
| P1 | Default upload pipeline and manual analysis pipeline have different agent, active-learning and reporting behavior | Features appear implemented but are not consistently used |
| P1 | Active learning is only partially connected | Analyst feedback does not influence the default upload processing pipeline and no model governance exists |
| P1 | Reports are split between browser and legacy backend pipeline | Reports may omit authoritative backend findings and chain-of-custody details |
| P1 | No vector retrieval implementation found | Required semantic evidence retrieval is absent |
| P1 | File storage is local filesystem only and evidence deletion is coupled to case deletion | Deployment portability and forensic retention need a designed policy |
| P2 | Agent result aggregation is incomplete for multi-file processing | Findings from later files can be omitted for some agents |
| P2 | Documentation has drifted from implementation | Next.js/InsForge/old agent status descriptions conflict with current Vite/FastAPI code |
| P2 | No frontend automated test suite found | UI/API contract regressions may go undetected |

## 9. Exact Phase 1 implementation plan

Phase 1 is **Universal Evidence Upload and Identification**. Do not start broad parser/extraction refactoring in Phase 1. Preserve the existing backend and UI while establishing one trustworthy upload/identification contract.

### Phase 1.1 — Establish the authoritative upload contract
- Make FastAPI the authoritative evidence ingestion and processing source.
- Frontend upload must not independently parse the same file to create competing findings.
- Retain the existing workspace and UI design; replace browser-derived evidence results with API-backed status/results incrementally.
- Define consistent lifecycle states: received, hashing, stored, validating, identified, queued, processing, parsed/partial, unsupported, corrupt, failed.
- Ensure frontend maps backend states exactly.

### Phase 1.2 — Content-based identification and validation
- Update FileDetector to report extension, detected MIME, signature/format, category, support status and mismatch/validation details separately.
- Use libmagic where available, but implement safe signature checks for supported binary/container formats so extension-only fallback does not claim validation.
- Treat text formats with explicit heuristic/encoding validation and clearly mark confidence/limitations.
- Detect extension/MIME/signature conflicts and mark them as `type_mismatch`; do not silently select a parser.
- Distinguish recognized-but-corrupt, unsupported, and unknown binary evidence.
- Do not infer encryption from an unknown extension or high entropy.

### Phase 1.3 — Evidence metadata and integrity
- Review an additive Alembic migration for fields needed to persist detected format/category and validation state.
- Record the authenticated uploader and create structured chain-of-custody events for receipt, hash, storage, validation and processing transitions.
- Verify stored SHA-256 before processing and expose integrity status.
- Only mark an evidence object read-only when the permission operation actually succeeds; otherwise record a warning/failure accurately.
- Define retention/deletion behavior before changing existing case deletion logic.

### Phase 1.4 — Upload workflow
- Keep streaming upload and existing 50 GiB per-file limit as an initial configurable limit.
- Add a batch upload contract so multiple evidence files can be registered consistently.
- Design resumable/chunked upload for large evidence as a separate explicit capability; do not claim it is implemented by ordinary streaming.
- Preserve investigation ownership checks and prevent a task from being queued against an unregistered file.
- Store original evidence immutably; all validation operates on the stored original read-only.

### Phase 1.5 — Tests and acceptance
Add tests for:
- Correct signatures and MIME types for representative supported formats.
- Misleading extensions and MIME/signature conflicts.
- Empty, truncated, malformed and corrupt files.
- Unknown and unsupported file types.
- SHA-256 stability and tamper detection.
- Read-only permission success/failure behavior.
- Upload size boundaries and interrupted upload cleanup.
- Case ownership and unauthorized upload attempts.
- Batch upload partial failures and per-file status.
- Unsupported evidence is never reported as successfully parsed or encrypted merely because no parser exists.

**Phase 1 acceptance:** An authenticated analyst can upload one or more evidence files through the active frontend. The backend stores the original, calculates and verifies SHA-256, identifies format from content rather than filename alone, records validation and processing status, and reports unsupported/mismatched/corrupt evidence accurately. No browser-side parser may overwrite or contradict backend findings.

## 10. Phase 0 completion decision

The required Phase 0 deliverables are now present in this document:
- Repository and Git audit.
- High-level architecture map.
- Six-module implementation audit.
- Capability-by-capability gap analysis.
- Prioritized risk list.
- Exact Phase 1 implementation plan.

**Phase 0 status: COMPLETE — audit and planning deliverable.**

This does not mean the product is complete or that the identified gaps have been fixed. Those are implementation work for the later phases. No application code, database schema, dependency, or runtime infrastructure was changed during Phase 0.

## 11. Rules for the next phases

- Work only on the authorized feature branch; do not merge into `main` without explicit approval.
- Preserve the user's local `backend/docker-compose.yml` modification and existing Git stash.
- No force push, destructive restore, stash pop/drop, or destructive database migration.
- Do not install dependencies without approval.
- Implement one bounded task at a time with tests.
- Report changed files, database changes, dependencies, test commands/results and remaining limitations.
- A capability is complete only when implementation, integration, tests and limitations have been verified.

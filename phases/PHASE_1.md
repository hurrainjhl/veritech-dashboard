# Phase 1 — Universal Evidence Upload and Identification

**Status:** IN PROGRESS  
**Baseline:** Phase 0 audit  
**Scope rule:** Establish a trustworthy ingestion and identification contract. Do not attempt broad parser rewrites in this phase.

## Objective

An authenticated analyst can submit evidence through the active frontend; the backend stores the original, calculates and verifies its SHA-256, identifies its format from content, records validation and lifecycle status, and accurately reports unsupported, mismatched, corrupt or failed evidence.

The backend must become the authoritative source of evidence processing status and results. Browser-side parsing must not create competing findings or overwrite backend results.

## Work packages

### 1.1 Authoritative upload contract
- Map the active upload API, task lifecycle and frontend consumers.
- Define lifecycle states: `received`, `hashing`, `stored`, `validating`, `identified`, `queued`, `processing`, `parsed`, `partial`, `unsupported`, `corrupt`, `type_mismatch`, `failed`.
- Keep API and frontend status mapping consistent.
- Migrate away from browser-side parsing incrementally, preserving the existing investigation workspace.

### 1.2 Content-based identification
- Return extension, detected MIME, content signature/format, category, parser support, validation status, identification basis and diagnostic details as separate fields.
- Use libmagic as one signal, not as the sole authority.
- Add safe signature checks for supported binary/container formats.
- Validate text using bounded content sampling and explicit encoding/printability checks.
- Identify extension/content conflicts as `type_mismatch`; never silently route them to a parser.
- Distinguish recognized-but-unsupported, corrupt, unknown and binary-unknown formats.
- High entropy or an unknown extension must never be treated as proof of encryption.

### 1.3 Evidence metadata and integrity
- Review additive Alembic changes before modifying persistent schema.
- Record the authenticated uploader and structured chain-of-custody events.
- Verify the stored SHA-256 before processing and expose integrity outcomes.
- Mark evidence read-only only after the permission operation succeeds; record warnings otherwise.
- Document retention/deletion policy before changing deletion behavior.

### 1.4 Upload workflow
- Preserve streaming upload and the current 50 GiB per-file limit as the initial baseline.
- Add a batch upload contract with per-file outcomes.
- Treat resumable/chunked uploads as a separate capability.
- Preserve case ownership checks and ensure workers only process registered evidence.
- Keep original evidence immutable; validation and parsing operate on controlled copies or read-only handles.

### 1.5 Tests and acceptance
Test correct signatures, misleading extensions, MIME/signature conflicts, empty/truncated/corrupt files, unknown and unsupported formats, SHA-256 stability/tampering, read-only success/failure, size boundaries, interrupted upload cleanup, authorization, batch partial failures and parser-routing safety.

## Acceptance criteria

- [ ] Authenticated single-file upload is backend-authoritative.
- [ ] Batch upload returns independent status for each file.
- [ ] Original evidence is stored without content mutation.
- [ ] SHA-256 is calculated and re-verified before processing.
- [ ] Format identification is based on content, not filename alone.
- [ ] Extension/MIME/signature conflicts are explicitly surfaced.
- [ ] Unsupported and corrupt files are not reported as parsed.
- [ ] Unknown files are not automatically classified as encrypted.
- [ ] Lifecycle states are consistent across API, worker and frontend.
- [ ] Browser parsing cannot overwrite or contradict backend findings.
- [ ] Automated tests cover the validation and security boundaries.

## Exclusions

- Full PDF, PCAP, disk-image and other new parser implementations.
- ZIP bomb/path traversal hardening beyond any narrowly necessary immediate mitigation.
- Broad agent redesign, graph redesign, model training or report redesign.
- Resumable upload implementation.
- Case deletion/retention redesign before policy approval.

## Implementation log

No Phase 1 application-code change is recorded in this specification yet. Update this section only after each bounded change is committed and its tests have been run or explicitly marked unverified.

## Known risks carried from Phase 0

- FileDetector currently permits extension OR MIME matches to claim support.
- libmagic may be unavailable; extension fallback is not content validation.
- PDF and PCAP may be labelled supported despite no matching parser route.
- Unknown categories currently fall through to EncryptedParser in the worker.
- Read-only permission failure can be represented inaccurately in evidence metadata.
- Browser-side parsing overlaps with backend processing.

## Completion rule

Phase 1 is complete only when all acceptance criteria are verified in the active backend/frontend workflow. Documentation-only changes do not count as implementation completion.

## Implementation log — first bounded implementation set

The following source changes have been committed on the active feature branch:

- Reworked `FileDetector` to identify content using file signatures, bounded text inspection and optional libmagic hints. Its result now separates detected MIME, extension, detected format, category, parser support, validation status, identification basis and diagnostics.
- Added explicit outcomes for `identified`, `unsupported`, `type_mismatch`, `corrupt`, `unknown` and `failed`. Empty files, truncated known headers and malformed ZIP containers are not treated as valid evidence.
- Added extension/content mismatch handling and compatibility handling for common text, email, ZIP and Office MIME hints.
- PDF and PCAP formats can be identified but are reported unsupported until a compatible parser is actually registered.
- Unknown binary data is not classified as encrypted. The worker no longer sends an unknown category to `EncryptedParser`.
- The worker re-identifies the stored bytes and stops before parser/agent execution for invalid, unsupported or mismatched evidence.
- The upload route no longer trusts the client-supplied Content-Type, queues analysis only for identified formats with a parser route, and records the actual read-only permission operation result.
- Evidence rows now persist detected format/category, validation state, identification basis/details, uploader ID and read-only warning. The status/list schema exposes these fields.
- Upload receipt/validation and worker integrity/processing transitions are appended to the existing audit log.
- Added an additive Alembic migration: `0002_evidence_validation_metadata`.
- Added focused detector regression tests in `backend/tests/test_file_detector_validation.py`.

### Validation status

**Implementation committed; automated tests are not yet executed.** This repository has no GitHub Actions workflow configured, and the remote source-editing session does not provide the project's Python runtime or database. Do not treat the new tests or migration as passing until they are run locally after syncing the branch.

### Remaining Phase 1 work

- [ ] Run new detector tests and the complete backend unittest suite; fix all regressions.
- [ ] Review and apply the additive Alembic migration in the local development environment.
- [ ] Verify upload → status API → Celery worker behavior with supported, unsupported, corrupt and mismatched fixtures.
- [ ] Align active frontend status mapping with the backend lifecycle.
- [ ] Remove the browser-side parser as a source of competing evidence findings, without removing useful workspace UI.
- [x] Implement batch upload contract and per-file outcomes; focused route tests cover partial failure isolation and the 100-file limit. Runtime end-to-end verification remains part of the outstanding workflow checks.
- [ ] Verify read-only permission success/failure behavior and audit-log contents.
- [ ] Reassess acceptance criteria after end-to-end validation.

## Follow-up correction and frontend status alignment

- Corrected truncated-signature classification so a sufficiently distinctive partial prefix of a known file signature (including a four-byte PNG prefix) is classified as `corrupt`, rather than falling through to an extension mismatch.
- Added a focused regression test for the partial PNG signature.
- Updated frontend evidence-row mapping to preserve backend validation metadata and distinguish `unsupported`, `corrupt`, `type_mismatch` and `unknown` from ordinary pending/processing states.
- Updated the Evidence Workspace status filters and integrity copy to describe backend-side SHA-256 recording and content validation.
- Added an authenticated batch evidence-upload endpoint that reuses the single-file ingestion path and returns independent per-file success/failure outcomes (maximum 100 files per request).
- Added async route tests covering partial batch failure isolation and the 100-file request limit.

**Verification:** Follow-up commits were subsequently tested locally. The current verified test totals are recorded in the latest test-evidence section below.

### Known limitations after this implementation set

- Signature identification is not a substitute for full parser-level structural validation; a recognized file may still fail parsing.
- Text identification is a bounded heuristic, not a semantic validation of every text-based format.
- ZIP extraction resource limits and full path/symlink hardening remain Phase 2 work.
- Frontend migration to backend-authoritative ingestion is documented in the later section below; live end-to-end upload verification remains outstanding.
- Batch upload is implemented with independent per-file outcomes (maximum 100 files); resumable/chunked uploads remain unimplemented.

### Test-driven correction after first local run

The first local test run reported 11/12 focused detector tests passing and 85/86 tests in the full backend suite. The failing case showed that a permissive text-category fallback allowed plain text to override known binary/container extensions such as `.pdf`. The fallback has been removed: known extensions now require their explicitly accepted MIME type, while unrecognized extensions can still be identified from content. Additional regression cases cover misleading `.pdf`, `.png` and `.zip` filenames.

**Correction committed; rerun required.** The updated focused and full suites have since been rerun successfully; see the latest test evidence below.

### Local verification and agent-execution optimization — 2026-12-25

The following additional changes were committed on `feature/location-financial-forensics`:

- Added preflight checks so the timeline, financial, location and vault agents skip local LLM inference when the parsed evidence has no relevant explicit signal. Structured parser output continues to take precedence where available.
- Communication sentiment inference is now limited to identifiable communication evidence. Generic text skips DistilBERT; structured/nested message fields are recognized and extracted for sentiment analysis.
- Preserved evidence-quote validation and deterministic location/financial analysis. These preflight checks are routing optimizations, not proof that every possible artifact format is recognized.
- Added per-agent timing/call/failure summaries to the evidence worker and per-call local LLM inference duration logging. These measurements are intended to identify real bottlenecks; no end-to-end speed improvement is claimed until a fresh upload is benchmarked.
- Relevant commits include `295a4da`, `3dace0b`, `ae6cdca`, `f8300b4`, `58ecc64`, `9f5489e`, `2636bb6`, `282fbb3`, `8072652`, `b0ddc6d`, `a9f082c`, `7902862`, `6abab4c`, `8e41836`, `e995134`, `83f1cb7` and `9e8b02f`.

#### Automated test evidence

**Verified locally by the project owner after syncing commit `9e8b02f`:**

- `tests.test_individual_agents`: 10 tests passed.
- `tests.test_llm_service`: 21 tests passed.
- Full backend discovery: 95 tests passed, 0 failures, in 327.179 seconds.
- The `python-magic/libmagic unavailable` warning remains non-fatal; the file detector uses its signature/text fallback.
- Test logs include expected mocked-unavailable-service diagnostics; these did not fail the suite.

#### Remaining Phase 1 verification

- [ ] Restart API and Celery worker from the latest branch and confirm both become ready.
- [ ] Run a fresh supported evidence upload through the frontend and verify the task is consumed by the worker.
- [ ] Capture upload-to-completion duration and inspect the new per-agent and per-LLM timing logs. Do not infer performance gains from unit tests.
- [ ] Verify unsupported, mismatched and corrupt outcomes through the live API/worker workflow, including a fresh truncated-signature fixture after the detector correction.
- [ ] Verify batch upload behavior end-to-end, not only through route unit tests.
- [ ] Confirm the active frontend no longer creates competing browser-side forensic findings.
- [ ] Reassess every Phase 1 acceptance criterion after end-to-end validation.

**Phase status remains IN PROGRESS.** Passing automated tests validate covered code paths but do not establish full upload-to-analysis integration or complete Phase 1 acceptance.

### Backend-authoritative frontend ingestion — 2026-12-25

The frontend evidence workspace has now been changed to stop running its own competing forensic analysis after an upload:

- Removed the `parseEvidence` and `parseFolderEvidence` execution paths from `EvidenceUpload.tsx`; the page no longer calls `saveResult` to persist browser-generated findings after an upload.
- Single-file uploads now send the original browser `File` directly to the backend upload endpoint. This avoids an unnecessary browser-side `ArrayBuffer`/`Blob` copy and leaves content identification, hashing and parser selection to the backend.
- Multi-file and folder selections now submit one multipart request to the existing authenticated batch endpoint (`POST /api/cases/{case_id}/evidence/batch`) instead of uploading files one by one and parsing them again in the browser.
- Added a typed frontend batch API helper. After the batch response, the page reloads evidence rows from the backend and reports the backend's stored/failed totals.
- Added five-second refresh while evidence rows remain pending or processing, so the workspace can reflect worker-owned lifecycle changes without a manual page reload.
- Updated upload copy and pending-state labels to describe server-side validation and queueing. The upload view no longer generates local cross-case alert estimates or displays a fabricated zero count; persisted cross-case alert review remains in the Dashboard.

**Commits:** `821b906` (batch API client), `0abda53` (backend-authoritative upload flow), `7fea76c` (status refresh and UI messaging), `fa29b61` (avoid showing an unverified cross-case alert count), `c6bb5aa` (warn on unsupported and unknown upload outcomes).

**Verification status (updated 2026-12-25):** The project owner ran `npm run build` after syncing commit `4f04ef8`; TypeScript and Vite production compilation passed (3,699 modules transformed; build completed in 3.69 seconds). Live single/batch upload checks have **not** yet been executed. Do not mark the frontend acceptance criterion complete until those checks pass.

**Remaining checks added/retained:**
- [x] Run `npm run build` in `frontend` to verify TypeScript and Vite compilation (passed in 3.69 seconds after syncing `4f04ef8`).
- [ ] Verify one supported upload is queued once and produces only backend-persisted findings; also verify the UI distinguishes a stored file from a Celery queue-dispatch failure.
- [ ] Verify a multi-file upload uses the batch endpoint and reports independent per-file outcomes.
- [ ] Confirm polling reflects worker completion and terminal validation states.
- [ ] Verify persisted cross-case alerts remain visible through the Dashboard workflow.

### Frontend build verification and upload queue-failure handling — 2026-12-25

- The project owner synchronized commit `4f04ef8` and ran `npm run build` in `frontend`. TypeScript compilation passed and Vite transformed 3,699 modules; production build completed successfully in 3.69 seconds.
- The project owner also reran the backend verification from the same development cycle: 10 individual-agent tests, 21 LLM-service tests and the full backend suite (95 passed, 0 failures; 327.179 seconds).
- Code review found an important single-file edge case: the backend commits evidence before dispatching Celery, and can return HTTP 503 if dispatch fails. The frontend previously displayed this as a generic failed upload even though the evidence was already safely stored. The single-file upload flow now recognizes that specific response, removes the misleading pending-error row, refreshes the evidence list, and tells the analyst that the evidence is stored but requires processing recovery.
- **Commit:** `3d0d71f` (distinguish stored evidence from failed analysis queueing).
- **Still unverified:** this latest queue-failure UI branch has not yet been rebuilt locally, and no live single-file or batch upload has yet been performed. The previous successful build was against `4f04ef8`, before `3d0d71f`.

### Latest frontend build verification — 2026-12-25

- The project owner fast-forwarded the local feature branch from `4f04ef8` to `a27f7f0` using `git pull --ff-only origin feature/location-financial-forensics`.
- After the update, `npm run build` completed successfully against `a27f7f0`: TypeScript passed, Vite transformed 3,699 modules, and the production build completed in **2.89 seconds**.
- This verifies compilation of the single-upload queue-failure handling change committed as `3d0d71f`.
- **Still outstanding:** live single-file upload, Celery task consumption/completion, batch upload, and validation-outcome checks. Phase 1 remains IN PROGRESS until those runtime acceptance checks are verified.

### Email false-positive correction — 2026-12-25

A live synthetic .txt upload was persisted, but the detector classified it as message/rfc822 because its bounded text heuristic treated a standalone Date: line as sufficient evidence of an email. The upload was therefore safely retained as type_mismatch and was not queued.

Correction committed:

- Email identification now requires a plausible RFC-style header block at the beginning of the document, a blank-line separator before the body, at least two distinct headers, and at least one meaningful anchor header (From, Sender, Subject, Return-Path or Received).
- Ordinary text containing a date field and sender/recipient-like labels is no longer sufficient to classify a file as EML.
- Added regression tests for the exact synthetic report pattern and a valid RFC-style email header block.

**Commits:** b3cf2dc (detector correction), 54edd28 (regression tests).

**Verification status:** The correction and tests are committed remotely but have not yet been executed in the local Python environment. The live evidence record f20c5a58-d2ec-4173-b600-ba0e56c0cdbc remains stored with its original type_mismatch result; no existing evidence record was modified. After syncing, run the focused detector tests before performing a new positive upload test.

### Regression-fixture correction — 2026-12-25

The first local run exposed a defect in the newly added positive EML test fixture, not in the email detector: its byte strings contained literal backslash-n characters instead of actual line breaks, so the required header/body separator was absent. The fixture now uses real newline escape sequences. Commit: 7337da2. The focused and full suites must be rerun locally after syncing; no passing result is claimed yet.

### Latest detector and backend regression verification — 2026-12-25

The project owner fast-forwarded the local branch to `ad7c709` and reran both the focused detector suite and the complete backend suite.

- `python -m unittest tests.test_file_detector_validation -v`: **16 tests passed, 0 failures** (0.062 seconds).
- `python -m unittest discover -s tests -p "test_*.py" -v`: **97 tests passed, 0 failures**. The first complete run took 310.368 seconds; a repeat complete run took 106.226 seconds.
- The email header-block regression now passes, including both the ordinary text false-positive case and the valid RFC-style email fixture.
- The test output includes expected mocked service-unavailable diagnostics. The `python-magic/libmagic unavailable` warning is non-fatal; signature and text heuristics were used.
- This is automated test evidence only. It does not prove that the current live evidence row has a matching SHA-256, that its Celery task completed, or that parsed artifacts and audit events are persisted correctly.

#### Next runtime verification

- [ ] Query PostgreSQL for the synthetic evidence row and confirm detected format/category, validation status, analysis status, task ID and stored SHA-256.
- [ ] Independently calculate SHA-256 for the original test file and compare it with the database value.
- [ ] Verify the matching audit-log events and persisted parser/agent output.
- [ ] Verify the corrected plain-text file can now be uploaded and queued as supported text evidence.
- [ ] Continue live batch, unsupported, corrupt and mismatched upload checks.

**Phase status remains IN PROGRESS.**
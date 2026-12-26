# Phase 3 — Eight-Agent Forensic Orchestration

**Status:** IN PROGRESS — worker recovery and E01 runtime setup committed; local verification pending  
**Dependency:** Phase 2 normalized artifacts

## Objective

Preserve and mature the eight original specialist agents through evidence-aware routing, reliable execution, multi-file aggregation and finding-level provenance.

## Agents retained

1. Entity Extraction
2. Communication Analysis
3. Timeline Reconstruction
4. Location Analysis
5. Financial Analysis
6. Steganography Detection
7. Encrypted File Detection
8. Vault Application Detection

## Scope

- Define common agent input/output schemas and capability declarations.
- Route only relevant agents to eligible artifact types while recording why an agent was or was not run.
- Isolate timeouts and failures; support bounded concurrency and cancellation.
- Aggregate results across all artifacts without silently dropping later-file results.
- Give each finding a stable identifier, confidence/assessment semantics, evidence and artifact references, exact source quote/offset where available, agent/model version and limitations.
- Separate deterministic indicators from model-generated hypotheses.
- Retain local Ollama inference as the preferred local model path where configured; do not silently substitute a remote model.
- Ensure no agent output alone is represented as proof of criminality, identity, presence or intent.

## Acceptance criteria

- [ ] All eight agents remain registered and individually testable.
- [ ] Agent routing decisions and execution states are persisted.
- [ ] Multi-file results are aggregated deterministically.
- [ ] Findings are traceable to source artifacts and evidence.
- [ ] Agent failure does not corrupt unrelated evidence processing.
- [ ] Confidence and limitations are consistently represented.


## Implementation log — worker reliability and E01 runtime recovery

The following bounded changes are committed on the active feature branch:

- `3ef418f`, `2d0b38e` — Celery tasks now resolve their case and evidence IDs against persisted PostgreSQL records before touching files or agent state. Stale Redis messages with missing evidence rows, mismatched case IDs or missing cases are ignored rather than processing arbitrary paths or creating foreign-key violations.
- The worker takes the stored path, filename and SHA-256 from the evidence row as authoritative values. It resolves a case-scoped storage fallback for a shared Linux worker mount; it does not search arbitrary paths.
- Agent status persistence checks that the parent case exists and rolls back failed writes. Pipeline stops now mark the failing ingestion agent as failed and agents that did not run as skipped, while preserving agents already completed by another evidence item.
- `3ef418f`, `f94620a` — Removed custom Celery `FAILURE` state metadata that omitted Celery's required exception envelope. Original exceptions are now re-raised for standard backend serialization.
- `4a6a9fb` — New Celery result keys use the `veritech_v2_` Redis key prefix to isolate malformed task-result metadata left by older worker code. The existing Redis broker/queue is unchanged.
- `42ec67d`, `8bc71d0`, `e1867ea` — E01 format identification is separated from worker runtime capability checks. The API can identify and queue an E01 even when it runs on Windows; the actual worker checks for both `pyewf` and `pytsk3` before extraction and returns an explicit unsupported reason if either is missing.
- `118c0a6`, `385462d`, `dd99cc6`, `ddc7bed`, `ee4c259` — Added an optional Linux Docker worker image and backend Compose overlay. It installs libewf and Sleuth Kit system libraries plus the Python bindings, and shares `backend/storage` with the Windows API process. The existing root Compose file is not modified.
- `9e34734`, `b3af87d`, `8c715a3`, `ee7dcf0` — Added E01 runtime capability and API/worker separation regression tests.
- `61d9626`, `f96f1a6` — Added worker guard tests for stale messages, mismatched case IDs, missing cases, orphan agent status prevention and case-scoped storage path resolution.
- `5725dc7` — Added [FORENSIC_WORKER.md](../backend/FORENSIC_WORKER.md) with safe start/stop and verification instructions.

### Verification still required

- [ ] Pull the feature branch on the Windows checkout.
- [ ] Run `python -m unittest tests.test_file_detector_validation -v`.
- [ ] Run `python -m unittest tests.test_worker_task_guards -v`.
- [ ] Run the full backend test suite.
- [ ] Stop the Windows Celery worker before starting the Linux worker.
- [ ] Build the optional worker with `docker compose -f docker-compose.yml -f docker-compose.worker.yml up -d --build forensic-worker`.
- [ ] Verify `pyewf` and `pytsk3` import successfully inside the container.
- [ ] Verify the worker can see the same case-scoped evidence file through the shared storage mount.
- [ ] Confirm stale Redis messages are ignored and the two existing E01 task IDs are consumed or receive a clear terminal outcome.
- [ ] Confirm evidence status, all eight agent statuses, persisted entities, timeline and graph are consistent after processing.

### Current operational findings

The 26-Dec-2026 worker log showed a stale task referring to a case/evidence path absent from the current database, a foreign-key failure while writing agent status, and a second Celery crash caused by malformed failure metadata. The current case has two E01 records with the same SHA-256; these remain separate evidence records and are not automatically deleted or merged. The Windows environment reported neither `pyewf` nor `pytsk3`; the optional Linux worker is the supported runtime path for E01 extraction.

The current evidence rows must not be re-uploaded to test this fix. The worker should first consume the existing queue safely. No local tests, Docker image build or successful E01 extraction have yet been verified in this development session.


- `5f21d9a` — The worker Compose overlay now optionally reads `backend/.env` for model and runtime settings while explicitly overriding container-local database, Redis, Neo4j and storage addresses.
- `7b84923` — E01 upload identification now explains that native extraction dependencies are checked by the assigned worker, rather than implying the Windows API host itself performs extraction.
- The non-fatal Windows `python-magic/libmagic` warning remains a fallback-only warning; the Linux worker image installs `libmagic1` and uses signature checks regardless.


- `185b68e`, `6f03e75`, `ba85f2c` — The worker overlay now lives beside the existing user-modified `backend/docker-compose.yml`. It joins that Compose project's default network and intentionally has no dependency startup entries, so it does not recreate the existing PostgreSQL, Redis or Neo4j containers. The root Compose file remains untouched.


### 26-Dec-2026 local verification update

- The focused detector suite passed all 19 tests. The worker guard suite had 4 passing tests and one Windows-only path assertion failure caused by comparing equivalent long/8.3 short path spellings; the test now uses `Path.samefile()` to compare the actual file identity.
- The full backend suite ran 107 tests: 106 passed and the same path-alias assertion failed. This is a test portability issue, not evidence of a worker path-resolution failure; rerun both suites after pulling the correction.
- The optional Linux worker image build failed before container creation because `Dockerfile.worker` used Python 3.11 while `requirements.txt` pins scikit-learn 1.10, whose available releases require Python >=3.12. The worker base image is being moved to Python 3.12; rebuild and native-binding checks remain pending.
- The Windows `python-magic/libmagic` warning is non-fatal for the test suite; signature and bounded-text heuristics were used.
- Docker reported no `veritech-forensic-worker` container because the image build failed. Do not retry the `docker exec` dependency check until the build and service startup succeed.


### Focused regression verification — user-run on Windows

- [x] `python -m unittest tests.test_file_detector_validation tests.test_worker_task_guards -v` — **25 tests passed, 0 failures, 0.256 seconds** (user-provided PowerShell output).
- The Windows path alias test now passes with `Path.samefile()`.
- The `python-magic/libmagic unavailable` warning remains non-fatal; signature and bounded-text detection fallback is active.
- [ ] Full backend test suite remains to be rerun.
- [ ] Linux worker image build, native EWF imports and processing of existing queued evidence remain unverified.


### Docker worker verification — user-run, 26-Dec-2026

- [x] Docker Engine is available (Docker Desktop, Linux engine; 8 CPUs, approximately 7.7 GiB memory).
- [x] `veritech-forensic-worker` is running alongside the existing PostgreSQL, Redis and Neo4j containers.
- [x] `pyewf` and `pytsk3` both import successfully inside the worker container.
- [x] Worker logs show two tasks returning `parsed_and_analyzed`, each with one parsed file and persisted parsed-data/summary output paths.
- [ ] The same log excerpt shows Entity and Timeline LLM inference failures, and Location LLM extraction unavailable, because `host.docker.internal:11434` was rejected by the loopback-only Ollama URL guard. These failures do not invalidate the parser-task success, but they mean model-assisted agent analysis is not verified.
- [ ] Confirm Ollama host reachability, rebuild the worker with the restricted Docker-host opt-in, run the new LLM URL security tests, and verify model availability from inside the worker.
- [ ] Confirm E01 extraction against a known existing E01 evidence row; the provided task logs are ordinary JSON/text files, not proof of E01 extraction.

### Restricted Docker-host Ollama connectivity correction

Commits:
- `e929006` — add a disabled-by-default `OLLAMA_ALLOW_DOCKER_HOST` setting.
- `1e8eb09` — permit the exact `host.docker.internal` hostname only on port 11434 when the opt-in is enabled; loopback remains the default and arbitrary non-loopback URLs remain rejected.
- `35265fa` — enable the opt-in only in the optional Linux worker Compose overlay.
- `f2768e3` — add tests for default rejection, explicit opt-in and nonstandard-port rejection.
- `50e791f` — document safe host reachability checks and Windows Firewall caution.

This correction is committed but not yet pulled, rebuilt or tested in the user's local environment. Do not assume Ollama is reachable until the container-side check succeeds.


### Ollama connectivity and worker rebuild — user-run, 26-Dec-2026

- [x] Windows host check: TCP port 11434 reachable over IPv4 at 127.0.0.1. The IPv6 localhost probe failed, but the IPv4 probe succeeded and is the endpoint used for this test.
- [x] `ollama list` confirms `llama3.1:8b` is installed.
- [x] `python -m unittest tests.test_llm_service -v` — **24 tests passed, 0 failures, 6.523 seconds**.
- [x] Optional worker image rebuilt successfully and `veritech-forensic-worker` started.
- [x] Inside the worker, `llm_service.check_provider_sync()` returned `{'status': 'ready', 'provider': 'ollama', 'model': 'llama3.1:8b', 'error': None}`.
- [x] Worker logs show connection to Redis, both task registrations, concurrency 1, and Celery ready.
- [ ] Actual model generation from inside the worker has not yet been tested; provider readiness only verifies the Ollama tags/model-list endpoint.
- [ ] Process a known evidence item after the worker is running and verify all applicable agent outputs, statuses and persisted findings.
- [ ] Run a known E01 through the Linux worker and verify extracted filesystem artifacts and source provenance.
- [ ] The worker log emits Celery's superuser/root warning. This is not a startup failure, but the container should be changed to a non-root runtime user after validating shared-volume ownership and write access.

The Compose warning about the obsolete `version` key is non-fatal and comes from the user's existing `backend/docker-compose.yml`; that local file has not been modified.


### End-to-end Ollama inference and worker readiness — user-run, 26-Dec-2026

- [x] Neutral model-generation smoke test executed inside veritech-forensic-worker: llm_service.generate_text with a harmless arithmetic system prompt returned exactly 4.
- [x] Worker logs show Redis connection, registered process_evidence and run_evidence_analysis tasks, concurrency 1, and Celery ready.
- [x] Compose status confirms veritech-forensic-worker, PostgreSQL, Redis and Neo4j are running; PostgreSQL and Redis report healthy.
- [ ] Run the full backend regression suite after the focused 25/25 and LLM 24/24 results.
- [ ] Verify existing evidence rows and task IDs, then confirm queued work reaches terminal states without re-uploading or clearing Redis.
- [ ] Verify substantive agent outputs, persisted entities, timeline events and graph relationships for a known case.
- [ ] Verify E01 extraction with a known image and compare extracted artifact hashes/provenance.
- [ ] Harden the worker from root to a non-root user only after checking storage/model directory ownership and write permissions.
- [ ] Existing local backend/docker-compose.yml reports the Compose v2 obsolete version warning. It is a local user modification and has not been changed.

The earlier forensic-system-prompt smoke test returned a safety refusal; the neutral arithmetic test with a dedicated harmless system prompt returned 4. This confirms the Ollama model can generate text from inside the worker; it does not indicate a forensic-agent defect.


- `633a8be`, `4b4f5dc` — manual case analysis now uses the canonical `process_evidence` worker task instead of the legacy `run_evidence_analysis` path. The API commits `analyzing` before queue dispatch to prevent a stale status write racing with a fast worker, then persists the new task ID. Queue failures are marked failed and returned as an explicit 503. Tests were added; local execution is pending.


### User verification — 26-Dec-2026

- New regression tests passed (7/7); complete backend suite passed (117/117, 319.754 seconds).
- Worker image rebuilt and Celery became ready on Redis with the canonical processing task registered.
- Existing `zip-01` query shows three individual JSON evidence uploads parsed successfully. Entity Extraction and Timeline Reconstruction failed on the earlier 09:45 UTC run due to the Ollama host URL guard. Since the worker container was rebuilt at 10:35 UTC, those earlier statuses predate the rebuilt worker and must be re-tested after verifying effective container configuration and Ollama reachability.
- Phase 3 is not complete: successful live execution and persisted findings remain to be verified.


### Docker-to-Ollama connectivity verified — 26-Dec-2026

- User confirmed the rebuilt worker has `OLLAMA_BASE_URL=http://host.docker.internal:11434`, `OLLAMA_ALLOW_DOCKER_HOST=True`, and model `llama3.1:8b`.
- From inside the worker, `/api/tags` returned HTTP 200 and listed `llama3.1:8b`.
- `llm_service._base_url()` accepted the explicitly opted-in Docker host URL.
- The displayed agent statuses remain from the earlier 09:45 UTC execution and predate the 10:35 UTC worker rebuild. A new manual analysis run is still required to verify entity/timeline agent execution with the rebuilt worker.
- Compose overlay commands must be run from `E:\\veritech-dashboard\\backend`, where `docker-compose.worker.yml` resides.


### Analyst-triggered case re-analysis — implementation, 26-Dec-2026

The user supplied a fresh Case Workspace screenshot that still displayed Entity Extraction and Timeline Reconstruction as failed with the historical localhost restriction. The database timestamps/task IDs remained the earlier 09:45 UTC run; the rebuilt worker started at 10:35 UTC and passed direct Ollama connectivity/inference checks. The case had not actually been re-queued, and the UI did not expose a manual re-analysis action.

Corrections committed:
- Manual re-analysis now queues every explicitly selected eligible evidence record rather than only the first record in the case.
- Only records with `validation_status=identified`, a file category, and no active `analyzing` status are eligible.
- All selected evidence records are set to analyzing and committed before task dispatch, preventing stale status overwrites.
- Partial queue failures are reported; fully failed dispatch returns an explicit 503.
- Added authenticated frontend API method and an Evidence Workspace button: `Re-run analysis (N)`, shown only when eligible identified records exist.
- Added a regression test for dispatching all selected evidence records.

Verification pending: run the new backend test, complete backend suite, frontend build, then use the new button to reprocess the three existing JSON records. Case-scoped agent statuses represent the most recently processed evidence item; verify persisted entities/timeline and per-evidence results separately.

### Multi-file agent-result persistence correction — 27-Dec-2026

- `6b7ec7d` — The worker now retains each registered agent's result per parsed source file, including source filename, category, success state, confidence, structured findings and error. A later applicable successful result now replaces an earlier successful-but-not-applicable skip when selecting the representative agent result.
- The worker merges multi-file entity, timeline, communication, location, financial, steganography and vault-app findings into their backwards-compatible top-level agent result. Encrypted-file results remain individually available through their per-file records because entropy and classification are artifact-specific.
- Timeline events from every parsed member are now written into `agent_analysis.timeline.findings.timeline_events`, which is the persisted structure consumed by the case Timeline API. Location and financial aggregate analyses are attached to their respective agent findings.
- `58fd1b3` — Added focused regression tests for later-file timeline events, communication indicators, financial/location/steganography/vault aggregation, per-file encrypted-file results and applicable-result selection.
- `b9a3254`, `2aaf562` — Case report generation now includes each per-file agent result and the deterministic case-upload financial/geospatial analyses.
- `8aed719` — PDF agent-finding entries now identify the archive member/source artifact as well as the uploaded evidence record. `1136a2e` — Long structured findings are bounded in the PDF while the complete per-file findings remain available in the JSON report.

**Verification pending:** Run `python -m unittest tests.test_agent_result_aggregation tests.test_processing_pipeline_regressions -v`, then the full backend suite. Verify a multi-member archive where the first member has no timeline timestamp and a later member does; confirm the Timeline API returns the later event and the generated report preserves its source filename. No test execution is claimed by this GitHub editing session.

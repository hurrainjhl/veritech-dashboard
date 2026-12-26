# Phase 2 — Universal Parsing and Artifact Normalization

**Status:** PLANNED  
**Dependency:** Phase 1 acceptance

## Objective

Turn validated evidence into structured, durable, source-linked artifacts through a safe and extensible parser-adapter architecture.

## Scope

- Inventory formats and parser coverage; distinguish identified, supported, partially supported, encrypted, corrupt and unsupported.
- Define a versioned parser interface with deterministic input/output contracts, bounded resource use, error isolation and capability declarations.
- Add or improve adapters in priority order for text, email, office documents, PDF, images, archives, network captures, databases, logs and disk-image formats.
- Persist artifacts and parsed records with stable IDs, parent-child relationships, evidence IDs, source offsets/paths, parser name/version and extraction timestamps.
- Preserve archive and disk-image extraction manifests and parent-child provenance.
- Apply archive safety controls: path containment, symlink/special-file policy, member count, expanded size, compression ratio, recursion and time limits.
- Ensure parsers never modify original evidence.
- Normalize timestamps, addresses, identifiers and transaction fields without discarding original values or source context.

## Acceptance criteria

- [ ] Parser registry exposes supported formats and limitations.
- [ ] Every extracted artifact links to its parent evidence/artifact.
- [ ] Parsed records retain source references and parser version.
- [ ] Corrupt/partial extraction is reported explicitly.
- [ ] Resource limits and archive path protections are tested.
- [ ] Reprocessing is reproducible and does not duplicate artifacts silently.

## Exclusions

Agent redesign, graph correlation, model training and final report redesign belong to later phases.

- `633a8be` and `31e6213` — manual case re-analysis now dispatches the same ZIP/E01-aware `process_evidence` task as normal uploads. It persists the `analyzing` state before dispatch and only writes the new task ID afterward, preventing a fast worker completion from being overwritten by a stale API status update. Queue failures now mark the evidence failed and return an explicit 503. Regression tests cover dispatch selection and commit ordering.


### User verification — 26-Dec-2026

- Focused processing/manual-dispatch regressions: **7 tests passed**.
- Full backend suite: **117 tests passed, 0 failures** (319.754 seconds).
- Docker forensic-worker image rebuilt successfully and container started; Celery connected to Redis and registered both `process_evidence` and legacy `run_evidence_analysis` tasks.
- The user's database query shows three separate evidence rows (`manifest.json`, `ground_truth.json`, `case.json`), each parsed successfully. The records are separate uploads, not one ZIP archive.
- The associated agent statuses/audit events were timestamped 09:45 UTC, before the new worker started at 10:35 UTC. At that earlier run, Entity Extraction and Timeline Reconstruction failed because the worker rejected its Ollama host URL; other applicable agents completed and non-applicable agents were skipped. Therefore this output does not yet verify the rebuilt worker's Docker-host opt-in.
- The runtime case must be re-analyzed after verifying the worker's effective Ollama environment and connectivity. Do not interpret the historical 09:45 UTC agent statuses as the result of the rebuilt worker.
- Non-fatal local test warning: python-magic/libmagic unavailable in the Windows venv; signature and text heuristics were used.


### Case-wide reprocessing control — 26-Dec-2026

Manual re-analysis now queues every explicitly selected eligible evidence record rather than silently processing only the first item. Eligibility requires an identified format, a parser category, and no active processing state. The Evidence Workspace now exposes an authenticated `Re-run analysis (N)` control for eligible records. Task state is committed before dispatch; partial queue failures are reported explicitly. Backend and frontend verification are pending.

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


## Processing-pipeline reliability corrections — 26-Dec-2026

The full backend suite was reported by the user as 110 tests passed, 0 failures. A code review of the live processing path then identified gaps not covered by that suite:

- Invalid JSON could be returned as raw text with a `parse_error`, but `TextParser.parse()` unconditionally overwrote the result with `success=True`. It now preserves failure when a parse error exists.
- ZIP/E01 member parser failures were silently omitted from the aggregate result. The worker now records each failed member's source path, detected category and error in parsed output and summary metadata.
- An upload/archive with zero successfully parsed members could previously continue into the agent phase and be marked parsed. A new guard now fails the task explicitly, records the evidence as failed through the worker failure handler, and marks agents that did not run as skipped.
- Partial archives continue when at least one member parses, but the output now carries `processing_outcome=partial`, `files_failed` and `parse_failures` for analyst review.
- Timeline preflight previously inspected only immediate JSON child values. It now scans the same bounded serialized parser output sent to the model, so nested JSON timestamps are not silently skipped.

Commits:
- `f8e7f15` — malformed JSON is no longer treated as a successful structured parse.
- `c5fd1e0` — nested structured timestamps are considered by TimelineAgent.
- `3d82f58` — worker records parse failures and rejects zero-success parses.
- `8bd5984` — extracted a testable empty-parse guard.
- `94179df` — added regression tests for malformed JSON, partial/empty parse handling and nested JSON timeline extraction.

### Verification pending

- [ ] Pull the latest branch and run `python -m unittest tests.test_processing_pipeline_regressions -v`.
- [ ] Run the full backend test suite.
- [ ] Rebuild/restart the worker so it loads the updated parser and task code.
- [ ] Process a controlled ZIP containing nested JSON with known entity, timestamp and transaction fields.
- [ ] Confirm parsed output includes per-member results and any partial failures.
- [ ] Confirm entities, timeline events, transactions and graph nodes are persisted and visible in the case workspace.

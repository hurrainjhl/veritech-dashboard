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

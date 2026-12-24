# Phase 4 — Knowledge Graph and Cross-Evidence Correlation

**Status:** PLANNED  
**Dependency:** Phase 2 artifacts and Phase 3 findings

## Objective

Build a provenance-aware knowledge graph that connects cases, evidence, artifacts, records, entities, events, locations, transactions and findings without losing the source basis of any relationship.

## Scope

- Define stable graph identity and typed node/relationship contracts.
- Link graph entities and relationships to evidence, artifact, parsed-record and finding IDs.
- Preserve source references, timestamps, extraction method and relationship basis.
- Support same-case entity resolution and carefully scoped cross-case matching with access controls.
- Add timeline, communication, location and financial correlation with explicit uncertainty.
- Distinguish device observations from person presence; calculated proximity from proof of co-location; candidate movement from proof of travel.
- Define retry, idempotency, reconciliation and graph-write status behavior.
- Evaluate vector/semantic retrieval as a separate, justified capability; do not imply a vector database exists until implemented and tested.

## Acceptance criteria

- [ ] Every graph fact is traceable to source evidence.
- [ ] Reprocessing is idempotent or safely reconciled.
- [ ] Cross-case access respects case ownership and authorization.
- [ ] Correlation outputs include their method and uncertainty.
- [ ] Graph failures are visible and recoverable.
- [ ] Timeline and graph views are based on persisted backend data.

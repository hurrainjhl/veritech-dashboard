# Phase 3 — Eight-Agent Forensic Orchestration

**Status:** PLANNED  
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

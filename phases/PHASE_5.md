# Phase 5 — Analyst Feedback and Controlled Model Evaluation

**Status:** PLANNED  
**Dependency:** Stable findings and provenance from Phases 2–4

## Objective

Make analyst review auditable and useful for measuring and improving system quality without treating feedback as automatic model training.

## Scope

- Persist review actions against stable finding/artifact IDs.
- Support confirm, correct, reject/false-positive, inconclusive and needs-investigation outcomes where appropriate.
- Record reviewer identity, timestamp, prior value, corrected value, rationale and case scope.
- Version datasets, prompts, rules, models and evaluation runs.
- Build representative, permissioned evaluation datasets and metrics per agent/capability.
- Require offline evaluation and approval gates before changing production model/rule versions.
- Keep sensitive case data isolated and prevent cross-case training leakage.
- Clearly distinguish retrieval of prior feedback from actual model-weight training.

## Acceptance criteria

- [ ] Feedback is linked to a stable finding and source.
- [ ] Review history is immutable/auditable.
- [ ] Evaluation is repeatable and versioned.
- [ ] Model/rule changes require an evaluation gate.
- [ ] Feedback is never described as training unless a measured training workflow exists.

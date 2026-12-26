# VERITECH — Phased Implementation Roadmap

This directory is the project execution plan. Each phase has its own Markdown specification with scope, deliverables, acceptance criteria, dependencies and explicit exclusions.

## Phase index

| Phase | Name | Purpose | Status |
|---|---|---|---|
| 0 | Existing Project Audit | Establish the verified baseline, architecture, gaps and safe implementation order. | Complete — audit only |
| 1 | Universal Evidence Upload and Identification | Make backend ingestion authoritative; validate evidence identity, integrity and lifecycle. | In progress |
| 2 | Universal Parsing and Artifact Normalization | Build safe, versioned parser adapters and durable artifact/record provenance. | Planned |
| 3 | Eight-Agent Forensic Orchestration | Improve evidence-aware routing, execution, aggregation and finding provenance while preserving all eight agents. | In progress — stale-task guards, case-safe status updates, Celery result isolation and Linux E01 worker committed; verification pending |
| 4 | Knowledge Graph and Cross-Evidence Correlation | Establish a provenance-aware graph and reliable cross-evidence/cross-case correlation. | Planned |
| 5 | Analyst Feedback and Controlled Model Evaluation | Turn review feedback into auditable, versioned evaluation data and controlled model improvements. | Planned |
| 6 | Forensic Reporting and Case Documentation | Produce reproducible reports tied to evidence, hashes, source references, tools and limitations. | In progress — backend report snapshots, PDF/JSON manifests and audit versioning committed; verification pending |
| 7 | Authoritative Investigation Workspace | Align frontend workflows, status, findings, graph, timeline and reports with backend-persisted data. | In progress — UX refresh and data-source reconciliation |
| 8 | Security, Validation and Operational Readiness | Complete end-to-end validation, access controls, resilience, deployment and operational safeguards. | Planned |

## Execution rules

1. Work only on the authorized feature branch. Do not merge into `main` without explicit approval.
2. Implement one bounded work item at a time; inspect the current code before editing.
3. Preserve existing functionality and the original eight forensic agents unless a documented migration explicitly replaces a path.
4. Keep original evidence immutable. Never silently overwrite source evidence or user data.
5. Do not install dependencies, run destructive database operations, alter stashes, force-push or discard local changes without approval.
6. A feature is not complete because code exists or a service reports ready. Completion requires tests, integration evidence and documented limitations.
7. Distinguish confirmed facts, deterministic indicators, model-generated hypotheses and analyst conclusions.
8. Never claim that VERITECH proves a person's identity, presence, intent, encryption, fraud or criminality beyond what the evidence supports.
9. Keep each phase document updated with implementation notes, commits, tests, unresolved risks and acceptance status.
10. Phase status describes verified completion only; planned work and partially implemented work must remain clearly labelled.

## Source of truth

- Phase 0 baseline: [PHASE_0_AUDIT.md](../PHASE_0_AUDIT.md)
- Phase specifications: the files in this directory.
- The current implementation is the code on the active feature branch; phase documents do not themselves prove implementation.


## Latest Phase 7 work

The case Entities page, AI Analyst Chat, Knowledge Graph and Investigation Timeline are being aligned with backend-persisted case data. The graph/timeline frontend integration is committed but awaits local build and browser/API verification. See [PHASE_7.md](PHASE_7.md) for implementation details and remaining checks.


The latest Phase 7 pass also reconciles the embedded Case Dashboard timeline, graph and agent-status sources. The root Dashboard now labels its browser-local preview separately from backend processing and no longer infers backend agent completion from local parsing. These changes are committed but still require a fresh local frontend build and browser/API verification. See [PHASE_7.md](PHASE_7.md).


The Evidence Summary page now also treats successful empty backend responses as authoritative and uses browser-local summaries only as a clearly labelled failure fallback. The separate Reports page remains on the Phase 7 reconciliation list. All recent frontend changes still require a fresh local build and browser verification.


The Reports workspace now uses case-scoped persisted entities, timeline, summary and graph sources, with explicit partial-source and local-fallback states. Its interface and preliminary PDF export were refreshed without replacing the existing theme. The local frontend build and browser review remain pending. The wider Phase 7 appearance refresh is still in progress across Dashboard, Evidence, navigation and analytical workspaces; see [PHASE_7.md](PHASE_7.md).

The Evidence Analysis Dashboard has also received a first layout refresh: a clearer investigation header, explicit browser-preview status and responsive preview metric cards. These are presentation-only changes and still require local build/browser verification. The wider visual refresh continues across the evidence, case and analytical workspaces.

Reports wording has been refined to use straightforward investigator-facing language in the page and PDF. Case names and evidence metadata remain unchanged from their saved records. Local build and PDF review are pending.

The persistent sidebar has been regrouped around investigator workflows: Overview, Investigation, and Analysis & review. Existing routes and theme controls are retained. The navigation refinement is committed but awaits local build and visual verification; see [PHASE_7.md](PHASE_7.md).


The Phase 7 design baseline is now documented in the root `DESIGN.md` and `UX-CONTRACT.md`. It preserves the current VERITECH logo, navy/slate and gold identity, and Dark/Light/Cyber themes while setting an analyst-first direction: simpler navigation, clearer case context, readable evidence review and progressive disclosure. This documentation does not mark the redesign complete; implementation and local visual/build verification remain outstanding. See [PHASE_7.md](PHASE_7.md).


Phase 7 has moved from design baseline into the first analyst-facing UI implementation pass: the shared header and shell, case list/create flow, evidence workspace controls, sidebar labels, brand subtitle and shared card/scrollbar styling were refined without changing the existing logo or theme palette. The changes are committed but still require a local frontend build and browser checks across Dark, Light and Cyber themes. See [PHASE_7.md](PHASE_7.md) for the exact commit list and outstanding verification.


The Case Dashboard now uses plain-language source labels and clearer refresh feedback, and search controls have a single explicit clear action. These remain part of the in-progress Phase 7 UX refresh and await local build/browser verification. See [PHASE_7.md](PHASE_7.md).


The Evidence Analysis landing screen has also been refined: its layout is more restrained and information-dense, its graph follows the selected theme, folder groups are keyboard-operable, and browser-local preview outputs are explicitly distinguished from saved case findings and backend agent execution. The changes are committed but await local build and browser verification. See [PHASE_7.md](PHASE_7.md).


The Case Workspace's graph, timeline, agent status and analyst feedback panels now follow the shared theme tokens and use clearer investigator-facing language. Graph controls and timeline event selection have improved keyboard/accessibility behavior, and the case header exposes saved case metadata where available. These changes are committed but still require local build and interaction verification. See [PHASE_7.md](PHASE_7.md).


A TypeScript issue reported during local build verification was corrected by giving all sidebar navigation groups a shared optional-property item type. The fix is committed; a fresh local build is still required to confirm it and reveal any further errors.


## Latest Phase 6 work

The first FYP-II technical reporting foundation is committed: authenticated case-scoped report generation, PDF/JSON artifacts, evidence SHA-256 rechecks, source-linked parser findings, audit history, version receipts and a backend-only Reports workspace. The D-case-file sample's Type mismatch and Unknown evidence states are preserved rather than presented as analysed. Local tests, backend restart, report download/hash verification and frontend build remain pending. Formal Pakistani courtroom custody workflows and legal templates are deferred to FYP-III. See [PHASE_6.md](PHASE_6.md).


Report generation was tightened to require matching case/evidence references and source SHA-256 for parser artifacts, and the UI now warns on evidence-validation and scope limitations. Local test/build verification remains pending. See [PHASE_6.md](PHASE_6.md).


## Latest Phase 3 work

The worker now validates queued tasks against persisted evidence/case rows, uses the evidence row's stored path and hash, avoids orphan agent-status writes, reports unrun agents as skipped, and relies on Celery's standard exception serialization. An optional Linux Docker worker provides native EWF/Sleuth Kit dependencies while sharing the existing evidence storage. Local tests, image build and E01 processing remain unverified. See [PHASE_3.md](PHASE_3.md) and [backend/FORENSIC_WORKER.md](../backend/FORENSIC_WORKER.md).

The 26-Dec-2026 Phase 3 verification identified two environment-specific issues: the worker Docker image's Python 3.11 base was incompatible with the project's scikit-learn 1.10 requirement (now corrected to Python 3.12), and a Windows test compared equivalent long/8.3 short path strings instead of file identity (now corrected with `Path.samefile()`). The focused and full suites must be rerun after pulling these fixes; the failed image build did not create a worker container. See [PHASE_3.md](PHASE_3.md) for exact results and next checks.

Latest Phase 3 check: the user ran the focused Windows detector and worker-guard suites successfully (25/25 tests). Full backend tests and Linux worker build/runtime checks are still pending; see [PHASE_3.md](PHASE_3.md).


Latest Phase 3 runtime check: Docker worker is running, native EWF/Sleuth Kit Python bindings import, and two ordinary evidence tasks completed parsing. Model-assisted agents exposed a Docker host Ollama URL policy mismatch; a narrowly scoped, opt-in host-alias allowance and regression tests are committed but await local pull/rebuild/test. E01 extraction itself remains unverified. See [PHASE_3.md](PHASE_3.md).


Latest Phase 3 verification: 24 LLM service tests pass; the Linux worker image rebuilds and starts, reaches Redis, and reports the configured local Ollama model ready. Actual model generation, evidence reprocessing, and E01 extraction remain to be verified. The worker currently emits a Celery root-user warning; non-root hardening is pending shared-volume permission review. See [PHASE_3.md](PHASE_3.md).


Latest Phase 3 check: the user verified actual Ollama generation from inside the Linux worker (neutral arithmetic prompt returned 4), and Compose shows the worker plus PostgreSQL, Redis and Neo4j running. The Celery root-user warning remains a hardening item; substantive evidence/agent results and E01 extraction are still unverified. See [PHASE_3.md](PHASE_3.md).


Additional pipeline correction: manual re-analysis now uses the same canonical worker task as uploads and persists lifecycle state before queueing to avoid stale-status races. New tests cover malformed JSON, nested timeline timestamps, empty/partial archive parsing and manual task dispatch. See [PHASE_2.md](PHASE_2.md) and [PHASE_3.md](PHASE_3.md).


26-Dec-2026 verification: the user reports 117/117 backend tests passing, and the forensic-worker image rebuilt successfully. Existing case results show three separate JSON evidence uploads parsed, but two agent failures were recorded before the rebuild due to Ollama host restriction. Live re-analysis against the rebuilt worker remains pending. See PHASE_2.md and PHASE_3.md.


Docker-to-Ollama connectivity is now verified from inside the forensic worker (HTTP 200; configured model visible; explicit host URL validation passes). Existing agent statuses predate the rebuilt worker, so live re-analysis is still required. Run overlay Compose commands from the backend directory.


Case-wide re-analysis control added: the Evidence Workspace can now queue every eligible identified evidence item in a case; the previous manual endpoint only processed the first record. New regression coverage and local frontend/backend verification are pending. See PHASE_2.md and PHASE_3.md.

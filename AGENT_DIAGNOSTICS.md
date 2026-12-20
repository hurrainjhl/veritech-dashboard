# Agent Diagnostics Report (`AGENT_DIAGNOSTICS.md`)

**Date:** 2026-12-21  
**Scope:** Phase 7 — Full investigation, repair, individual testing, live Celery/PostgreSQL verification, and frontend dashboard status alignment for all 8 VERITECH AI agents.

## Summary Counts

- **Total agents identified:** 8
- **Agents working with verified real local inference:** 2 (`CommunicationAgent` via cached DistilBERT SST-2 + literal rules; `EncryptedFileAgent` via 257-feature `encrypted_file_rf.pkl` — optional LLM summary unavailable when Ollama is offline)
- **Agents genuinely failing due to code bugs:** 0 (all code/UI/mapping/serialization bugs repaired)
- **Agents blocked by external requirements (Ollama / gated Llama 3.1 base weights / missing 14-feature vault RF schema):** 6 (`EntityAgent`, `TimelineAgent`, `LocationAgent`, `FinancialAgent`, `SteganographyAgent`, `VaultAppAgent`)

> **Important Configuration Finding:** Live probe of `GET /api/agents/status` revealed that the local untracked `backend/.env` file sets `OLLAMA_MODEL="llama3"` (and an unused legacy `USE_LORA_MODEL=false`), overriding the code default `llama3.1:8b`. In addition, the `ollama` executable is **not installed** anywhere on this host (not in `PATH`, `%LOCALAPPDATA%\Programs\Ollama`, `C:\Program Files\Ollama`, `C:\Ollama`, or Docker images), and `meta-llama/Llama-3.1-8B` is gated and absent from `~/.cache/huggingface/hub`.

## Per-Agent Diagnostic Table

| Agent | Assigned Model | Initialization | Inference | API Integration | Final Status |
|---|---|---|---|---|---|
| `EntityAgent` (`Entity Extraction`) | `ollama (llama3)` (configurable; code default `llama3.1:8b`) or optional `transformers_lora` | OK (`create_agents()`) | **Blocked** — Ollama not installed / port `11434` closed; gated Llama base weights not cached | OK (`/api/agents/status`, `/api/cases/{id}/agents`) | **UNAVAILABLE** (external model missing) |
| `TimelineAgent` (`Timeline Reconstruction`) | `ollama (llama3)` or optional `transformers_lora` | OK | **Blocked** — Ollama not installed / gated base weights not cached | OK | **UNAVAILABLE** (external model missing) |
| `CommunicationAgent` (`Communication Analysis`) | Transparent literal indicator rules + `distilbert/distilbert-base-uncased-finetuned-sst-2-english` (SST-2 sentiment only) | OK (process-wide thread-safe singleton cache) | **Passed** — real cached DistilBERT SST-2 inference verified in unit tests and live Celery run on `manifest.json` (`NEGATIVE`) | OK (fixed wrong frontend lookup key `'Network Analysis'` → `'Communication Analysis'`) | **READY / COMPLETED** |
| `LocationAgent` (`Location Analysis`) | `ollama (llama3)` or optional `transformers_lora` (+ image EXIF GPS) | OK | **Blocked** — LLM call fails with Ollama unavailable | OK (fixed wrong frontend lookup key `'Image Forensics'` → `'Location Analysis'`) | **UNAVAILABLE** (external model missing) |
| `FinancialAgent` (`Financial Analysis`) | `ollama (llama3)` or optional `transformers_lora` | OK | **Blocked** — Ollama not installed / gated base weights not cached | OK | **UNAVAILABLE** (external model missing) |
| `SteganographyAgent` (`Steganography Analysis`) | `ollama (llama3)` or optional `transformers_lora` (image metadata only) | OK | **Skipped accurately (`ready`)** on non-images; **Blocked** on images without Ollama/Llama | OK | **UNAVAILABLE** for images (external model missing) |
| `EncryptedFileAgent` (`Encrypted File Analysis`) | `backend/app/models/encrypted_file_rf.pkl` (257 features) + optional `ollama (llama3)` | OK (`ml_model_service` singleton) | **Passed** — real RF inference verified; uncalibrated class scores, `is_encrypted: None` / `encryption_status: "unconfirmed"`; optional LLM summary unavailable | OK | **READY** (RF verified; optional LLM unavailable) |
| `VaultAppAgent` (`Vault App Analysis`) | `ollama (llama3)` + `backend/app/models/vault_app_rf.pkl` (14 features, schema-blocked) | OK | **Blocked** — Ollama absent **and** `vault_app_rf.pkl` has no `feature_names_in_`, training script, or preprocessing pipeline | OK | **UNAVAILABLE** (external LLM + missing 14-feature schema) |

## Root Causes Found & Repairs Implemented

### 1. Wrong Frontend Lookup Keys in Dashboard (`CaseAgentStatus.tsx`)
- **Original error:** `Communication Analysis` always showed **Pending** and `Location Analysis` never reflected backend status on the Case Dashboard.
- **Root cause:** `frontend/src/components/dashboard/CaseAgentStatus.tsx` mapped `'Communication Analysis'` to lookup key `'Network Analysis'` and `'Location Analysis'` to `'Image Forensics'`.
- **Files responsible:** `frontend/src/components/dashboard/CaseAgentStatus.tsx`, `frontend/src/pages/CaseDashboard.tsx`.
- **Fix implemented:** Aligned all 8 keys to the canonical names exported by `backend/app/services/agent_registry.py` (`DISPLAY_NAME_BY_KEY`). Added support for `INITIALIZING`, `READY`, `RUNNING`, `COMPLETED`, `UNAVAILABLE`, `FAILED`, and `PENDING` statuses, plus inline diagnostic detail strings and assigned model labels.
- **Test performed:** `npm run build` (`tsc && vite build`, 0 errors) and live `/api/agents/status` integration check.
- **Final result:** Fixed.

### 2. Missing JSON (`dict`/`list`) Handling in `CommunicationAgent`
- **Original error:** Uploading `manifest.json` (`test-01`, evidence `aeba6da9-2924-4909-b253-056d4b6ce250`) resulted in `text_analyzed_length: 0`, `threat_assessment_status: "not_assessed_no_text"`, and `sentiment_model: {"status": "unavailable", "reason": "No communication text."}`.
- **Root cause:** `CommunicationAgent._extract_communication_text()` only accepted `str` values for `content`, ignoring `dict`/`list` JSON parser output.
- **File responsible:** `backend/app/services/agents/communication_agent.py`.
- **Fix implemented:** Serialized `dict`/`list` `content` with `json.dumps(..., ensure_ascii=False, default=str)` matching `EntityAgent`.
- **Test performed:** `test_communication_agent_handles_json_dict_content_and_reuses_distilbert` and live Celery re-run on `test-01`.
- **Final result:** Fixed — live PostgreSQL row now records `completed | Literal indicators + DistilBERT SST-2 (NEGATIVE) on 1 file(s).`

### 3. DistilBERT Reloaded on Every Celery Task
- **Original error:** Instantiating `CommunicationAgent()` per Celery task caused repeated weight loading from disk.
- **Root cause:** `_bert` cache was stored on `self` (instance attribute) instead of module scope.
- **File responsible:** `backend/app/services/agents/communication_agent.py`.
- **Fix implemented:** Added thread-safe module-level `_BERT_BUNDLE` cache + `get_cached_distilbert_status()` readiness helper.
- **Test performed:** `test_communication_agent_handles_json_dict_content_and_reuses_distilbert` asserts `agent_a._bert[1] is agent_b._bert[1]`; subsequent `test_distilbert_runs_from_local_cache` ran without reloading weights.
- **Final result:** Fixed.

### 4. Misleading `failed` / `completed` Status Classification in Worker Pipeline
- **Original error:** LLM unavailability was persisted identically to code crashes (`failed`), and non-applicable agents (`SteganographyAgent` / `EncryptedFileAgent` on `.json`) were persisted as `completed | Processed 1 parsed file(s)`.
- **Root cause:** `backend/app/worker/tasks.py` checked only `agent_result.get("success")` without inspecting `findings.applicable`, `findings.llm_error`, or provider-unavailability errors.
- **Files responsible:** `backend/app/worker/tasks.py`, new `backend/app/services/agent_registry.py`.
- **Fix implemented:** Centralized all 8 agents in `agent_registry.py` with `classify_agent_execution_status()` and `inspect_agents_health()`. Worker now writes `initializing` → `running` → accurate final status (`completed`, `ready` for skipped non-applicable file types, `unavailable` for missing LLM providers, or `failed` for true errors) with explicit details. Also surfaced `llm_error` on `EncryptedFileAgent` instead of silently hiding it.
- **Test performed:** Live Celery task `878f8e4b-7a29-4736-a476-5f95a13cecde` on `test-01` verified in PostgreSQL.
- **Final result:** Fixed.

### 5. Missing Global Agent Readiness Endpoint & Slow Fail on Offline Ollama
- **Original error:** Before evidence upload, dashboard only showed `Pending`; each LLM agent waited for the full request timeout against offline localhost port `11434`.
- **Root cause:** No `/api/agents/status` readiness endpoint existed, and `LLMService.generate_text()` used a single timeout for both connect and read.
- **Files responsible:** `backend/app/services/llm_service.py`, `backend/app/api/routes/data.py`, `backend/app/api/__init__.py`, `frontend/src/services/api.ts`, `frontend/src/pages/CaseDashboard.tsx`.
- **Fix implemented:** Added `connect=3.0s` timeout and `LLMService.check_provider_sync()`; exposed `GET /api/agents/status`; merged live readiness into `CaseDashboard.tsx` for `pending` agents without faking inference or hiding real failures.
- **Test performed:** Live HTTP probe against `http://127.0.0.1:8000/api/agents/status` returned `total: 8, ready: 2, unavailable: 6, failed: 0`.
- **Final result:** Fixed.

## Live Verification Snapshot

### `GET http://127.0.0.1:8000/api/agents/status`
- `llm_provider`: `unavailable` (`provider: "ollama"`, `model: "llama3"`, error: `"Unable to connect to the local Ollama service."`)
- `distilbert`: `ready` (`model: "distilbert/distilbert-base-uncased-finetuned-sst-2-english"`)
- `counts`: `total: 8`, `ready: 2`, `unavailable: 6`, `failed: 0`

### PostgreSQL `agent_statuses` after live Celery re-run (`test-01`)
```text
Communication Analysis  | completed   | Literal indicators + DistilBERT SST-2 (NEGATIVE) on 1 file(s).
Encrypted File Analysis | ready       | Skipped for current evidence: Only applicable to unknown binary files.
Entity Extraction       | unavailable | Unable to connect to the local Ollama service.
Financial Analysis      | unavailable | Unable to connect to the local Ollama service.
Location Analysis       | unavailable | Unable to connect to the local Ollama service.
Steganography Analysis  | ready       | Skipped for current evidence: Only applicable to images
Timeline Reconstruction | unavailable | Unable to connect to the local Ollama service.
Vault App Analysis      | unavailable | Unable to connect to the local Ollama service.
```

## Remaining External Blockers (Cannot Be Fixed in Code)
1. **Install Ollama & pull a model:** Install Ollama locally and run `ollama pull llama3.1:8b` (also update local `backend/.env` `OLLAMA_MODEL="llama3.1:8b"` if you want the 3.1 model instead of `llama3`), **OR**
2. **Enable PEFT LoRA adapter provider:** Accept the gated Hugging Face license for `meta-llama/Llama-3.1-8B`, authenticate via `hf auth login` or set `HF_TOKEN` in local `backend/.env`, run `hf download meta-llama/Llama-3.1-8B`, and set `LLM_PROVIDER=transformers_lora`. Note: the LoRA adapter's training task/dataset remain unknown from supplied metadata (`trainer_state.json`: 160/619 steps).
3. **Vault RF training schema:** Supply the original training script, feature-name CSV/JSON, and preprocessing pipeline defining the exact 14 input features for `backend/app/models/vault_app_rf.pkl`.

## Automated Test Results
- **Backend unit + individual agent suite:** `.\venv\Scripts\python.exe -m unittest discover -s tests -p "test_*.py" -v` → **`Ran 50 tests in 56.278s — OK`** (includes 10 new tests in `backend/tests/test_individual_agents.py`).
- **Frontend build:** `npm run build` (`tsc && vite build`) → **0 errors, built in 5.89s**.

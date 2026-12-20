# Backend Services (`backend/app/services`)

Business logic, local LLM/ML orchestration, evidence parsing, graph integration, file integrity handling, and forensic reporting.

## Files & Subdirectories

| Entry | Description |
|---|---|
| `__init__.py` | Package marker. |
| `agent_registry.py` | Canonical 8-agent registry, model mapping, execution status classification (`initializing`/`ready`/`running`/`completed`/`unavailable`/`failed`), and live readiness probe (`GET /api/agents/status`). |
| `ai_service.py` | Orchestrates case-context assembly and forensic chat queries across the active LLM provider or keyword fallback. |
| `chat_fallback.py` | Bounded keyword-based evidence query responder used only when the configured LLM provider is unavailable. |
| `file_service.py` | Streaming SHA-256 checksum computation, read-only storage handling, and integrity verification. |
| `llm_service.py` | Unified local generative inference provider supporting `ollama` (loopback-enforced) and opt-in `transformers_lora` (lazy-loaded PEFT + base model with `HF_TOKEN` env handling and thread lock). |
| `ml_model_service.py` | Lazy loader and strict validator for scikit-learn `.pkl` classifiers (`encrypted_file_rf.pkl`, `vault_app_rf.pkl`). |
| `model_status_service.py` | Inspects local PEFT adapter assets and Hugging Face cache without triggering gated downloads. |
| `neo4j_service.py` | Neo4j driver wrapper and React Flow graph formatter; returns explicit unavailable/empty states when disconnected. |
| `ollama_runtime.py` | Best-effort detached local Ollama startup and optional `OLLAMA_AUTO_PULL` model download + tag verification. |
| `report_service.py` | Generates preliminary JSON and PDF forensic reports into `REPORTS_STORAGE_DIR`. |
| [`agents/`](agents/README.md) | Eight evidence-analysis agents invoked by the Celery pipeline. |
| [`parsers/`](parsers/README.md) | File-type detection and read-only evidence parsers. |

## AI Models & Interactions

- `llm_service.py` serves generative agents and chat via Ollama (`llama3.1:8b` default) or optional `meta-llama/Llama-3.1-8B` + local LoRA adapter.
- `ml_model_service.py` serves `encrypted_file_rf.pkl` (257 features) and loads metadata for `vault_app_rf.pkl` (14 features, schema-blocked).
- `agents/communication_agent.py` loads cached DistilBERT SST-2 for sentiment only.

## Testing

From `backend/`:

```powershell
.\venv\Scripts\python.exe -m unittest tests.test_llm_service tests.test_ollama_runtime tests.test_ml_model_integration tests.test_neo4j_service tests.test_chat_fallback -v
```

## Status

- **Implementation status:** Complete.
- **Test status:** All unit tests above pass. Live Ollama and gated Llama 3.1 LoRA generation remain blocked in this environment (Ollama not installed; base weights not cached).

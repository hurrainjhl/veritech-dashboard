# Backend Test Suite (`backend/tests`)

Unit, integration-mock, and optional live smoke/pipeline tests covering parsers, agents, local ML/LLM services, Neo4j fallback handling, health reporting, and API visualization routes.

## Files

| File | Scope |
|---|---|
| `__init__.py` | Package marker. |
| `test_agents.py` | Unit tests for the eight evidence-analysis agents. |
| `test_individual_agents.py` | Individual diagnostic tests for all 8 registered agents (init, validation, real DistilBERT SST-2 + JSON dict handling + process-wide model reuse, real `encrypted_file_rf.pkl` inference, `vault_app_rf.pkl` schema-block check, and honest `unavailable`/`ready` classification). |
| `test_chat_fallback.py` | Bounded keyword fallback behavior for email, suspicious-indicator, and timeline queries. |
| `test_data_routes.py` | Unit tests for owner-scoped timeline, GPS, and explicit `not_implemented` network routes. |
| `test_health.py` | `/health` status tests for available and degraded DB/AI states. |
| `test_integration_pipeline.py` | Mocked end-to-end parser-to-agent pipeline test. |
| `test_llm_service.py` | Provider routing (`ollama` vs `transformers_lora`), loopback validation, JSON validation, quote grounding, and chat status reporting. |
| `test_ml_model_integration.py` | Actual inference tests for cached DistilBERT SST-2 and 257-feature `encrypted_file_rf.pkl`; confirms `vault_app_rf.pkl` stays schema-blocked and SST-2 is separated from threat scoring. |
| `test_neo4j_service.py` | Neo4j disconnected/unavailable state handling. |
| `test_ollama_runtime.py` | Ollama startup, model detection, and optional `OLLAMA_AUTO_PULL` behavior with mocked subprocess/HTTP calls. |
| `test_parsers.py` | Evidence parser tests with backend imports. |
| `test_parsers_standalone.py` | Standalone parser tests. |
| `test_pipeline.py` | Optional live pipeline script requiring PostgreSQL, Redis, FastAPI, Celery worker, and `VERITECH_TEST_EVIDENCE_FILE`. |
| `test_api_endpoint.py` | Manual/scripted API endpoint check. |
| `smoke_test_llm.py` | Optional live smoke test requiring a running Ollama server and pulled model. |
| `create_test_data.py` | Helper script to generate synthetic test data. |

## Execution

From `backend/`:

```powershell
# Automated unit suite (no live DB/Redis/Ollama required)
.\venv\Scripts\python.exe -m unittest discover -s tests -p "test_*.py" -v

# Optional live Ollama smoke test
.\venv\Scripts\python.exe -m tests.smoke_test_llm
```

## Status

- **Automated unit suite:** All 50 discovered tests pass (including 10 individual agent diagnostic tests in `test_individual_agents.py`).
- **Live scripts (`test_pipeline.py`, `smoke_test_llm.py`, `test_api_endpoint.py`):** Blocked/untested in this environment because PostgreSQL, Redis, Neo4j, and Ollama are offline.

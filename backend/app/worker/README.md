# Celery Evidence Processing Worker (`backend/app/worker`)

Implements asynchronous evidence ingestion, integrity verification, parsing, multi-agent analysis, Neo4j graph updates, cross-case alert detection, and report generation.

## Files

| File | Description |
|---|---|
| `__init__.py` | Package marker. |
| `tasks.py` | Defines Celery tasks (`process_evidence`, `run_evidence_analysis`) coordinating checksum verification, `parsers`, all eight `agents`, `neo4j_service`, DB `AgentStatus` updates, and `report_service`. |

## Dependencies & AI Integration

- Depends on `app.core.celery_app`, `app.core.database`, `app.core.config`, `app.models.sql_models`, `app.services.file_service`, `app.services.parsers`, `app.services.agents`, `app.services.neo4j_service`, and `app.services.report_service`.
- Executes all eight agents (generative agents via `LLMService`, `CommunicationAgent` via literal rules + optional DistilBERT SST-2, `EncryptedFileAgent` via 257-feature RF + optional LLM, `VaultAppAgent` schema-blocked RF + optional LLM).

## Run & Test

From `backend/` (requires Redis and PostgreSQL):

```powershell
.\venv\Scripts\celery.exe -A app.core.celery_app.celery_app worker --loglevel=info --pool=solo
```

Offline pipeline unit tests:

```powershell
.\venv\Scripts\python.exe -m unittest tests.test_integration_pipeline tests.test_agents -v
```

## Status

- **Implementation status:** Complete.
- **Test status:** Unit/integration-mock tests pass; live Celery worker run (`test_pipeline.py`) is untested here because Redis and PostgreSQL are offline.

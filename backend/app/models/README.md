# Backend models and artifacts

This directory contains SQLAlchemy/Pydantic application schemas and local model assets. It does not contain a ready-to-run Ollama distribution.

| Asset | Purpose | Current status |
|---|---|---|
| `sql_models.py` | PostgreSQL tables for users, owner-scoped cases, `case_workspaces`, evidence, notes, alerts, audit logs, and agent statuses | Used by backend and tracked by Alembic migration `backend/migrations/versions/0001_owned_cases_and_workspaces.py` |
| `schemas.py` | API request/response validation | Used by FastAPI routes |
| `encrypted_file_rf.pkl` | Random Forest with 257 inputs and embedded `JPEG`, `PDF`, `TXT`, `ZIP` classes | Inference verified with the parser's 256 byte-frequency values followed by entropy; scores are uncalibrated and classes do not prove encryption or file identity |
| `vault_app_rf.pkl` | Binary Random Forest with 14 numeric inputs | Artifact loads, but prediction is blocked: training feature names, order and preprocessing were not supplied |
| `ollama-3.1/` | Hugging Face PEFT LoRA adapter and tokenizer for `meta-llama/Llama-3.1-8B` | Adapter assets inspected; gated base weights are external and generation is unverified |

Ollama itself runs separately and obtains a model such as `llama3.1:8b` through its CLI. The PEFT adapter in `ollama-3.1/` is not a GGUF file, Ollama model, or Modelfile.

Configure local model settings in an ignored `backend/.env`; never add credentials, downloaded base weights, caches, or training-state artifacts to Git.

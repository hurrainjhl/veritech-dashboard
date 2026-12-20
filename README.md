# VERITECH Investigator Dashboard

VERITECH is a local digital-forensics investigation dashboard for organizing cases,
uploading evidence, running parser and agent analysis, and reviewing findings in
the browser.

The repository contains:

- A React/TypeScript/Vite frontend.
- A FastAPI backend.
- Celery/Redis evidence processing.
- PostgreSQL case and evidence metadata.
- Neo4j knowledge-graph integration.
- Local Ollama text inference.
- DistilBERT sentiment inference.
- Scikit-learn encrypted-file and vault-app classifiers.
- LoRA adapter assets for a Llama 3.1 adapter.

Automated findings are investigative leads, not verified forensic conclusions.

## System Architecture

```text
Browser / Vite
  -> React pages and browser parsing
  -> FastAPI REST API
      -> PostgreSQL
      -> evidence storage
      -> Celery worker
          -> parsers
          -> AI agents
          -> Ollama / DistilBERT / scikit-learn
      -> Neo4j
      -> JSON/PDF report services
```

Evidence upload is handled through `/api/cases/{case_id}/evidence`. Celery
verifies the SHA-256 checksum, routes the file through parsers, runs eight agents,
saves parsed JSON and summary JSON, and updates task status.

## AI Models

| Model | Actual source | Purpose | Assigned agent | Status |
|---|---|---|---|---|
| Ollama `llama3` | Ollama loopback API; model name configured by `OLLAMA_MODEL` | Structured evidence extraction, agent reasoning, and chat | Entity, Timeline, Communication, Location, Financial, Steganography, Encrypted File, Vault App | Configured; unavailable when Ollama is not installed/running |
| DistilBERT SST-2 | https://huggingface.co/distilbert/distilbert-base-uncased-finetuned-sst-2-english | Communication sentiment classification | CommunicationAgent | Integrated and locally verified |
| Encrypted-file Random Forest | `backend/app/models/encrypted_file_rf.pkl` | 257-column file-type/classification inference | EncryptedFileAgent | Integrated and verified |
| Vault-app Random Forest | `backend/app/models/vault_app_rf.pkl` | 14-column vault-app classification | VaultAppAgent | Loaded and validated; prediction blocked until the exact training schema is supplied |
| Llama 3.1 LoRA | `backend/app/models/ollama-3.1`; base `meta-llama/Llama-3.1-8B` | Fine-tuned text generation adapter | Ollama/agent configuration | Adapter assets present; base model unavailable and adapter disabled |

The encrypted classifier expects 256 byte-frequency values ordered by byte value
0 through 255, followed by Shannon entropy. Its embedded classes are `JPEG`,
`PDF`, `TXT`, and `ZIP`.

The vault classifier has 14 numeric input columns but contains no saved
`feature_names_in_` metadata. There is no exact training/preprocessing schema in
the workspace, so the application does not fabricate its input.

## AI Agents

| Agent | Responsibility | Input | Processing | Output |
|---|---|---|---|---|
| EntityAgent | Extract evidence entities | Parsed text/email/image/office data | Ollama structured JSON plus verbatim grounding checks | People, emails, IPs, phones, wallets, URLs, locations |
| TimelineAgent | Reconstruct timestamps | Parsed evidence | Ollama extraction and sorting | Timestamped events with source evidence |
| CommunicationAgent | Communication triage | Parsed communication text | DistilBERT sentiment plus optional Ollama threat/keyword extraction | Sentiment, threat fields, keywords, excerpts |
| LocationAgent | GPS and text locations | Image/text parser output | EXIF extraction plus optional Ollama text extraction | GPS and textual location records |
| FinancialAgent | Financial transactions | Parsed evidence | Optional Ollama structured extraction | Transactions and evidence-grounded anomalies |
| SteganographyAgent | Steganography indicators | Image parser metadata | Ollama interpretation where available | Metadata observations and scope |
| EncryptedFileAgent | BFD/encrypted-file analysis | Binary parser output | Shannon entropy/BFD plus scikit-learn Random Forest, with optional Ollama interpretation | Entropy, randomness, predicted file class |
| VaultAppAgent | Vault-app references | Parsed application/evidence text | Optional Ollama evidence extraction; RF blocked pending schema | Explicit indicators and model status |

## Requirements

Frontend:

- Node.js
- npm

Backend:

- Windows or a supported Python environment
- Python 3.10+
- PostgreSQL
- Redis
- Neo4j
- Docker Desktop or local equivalents for infrastructure
- Ollama only if local generative inference is required

## Installation

```powershell
# Infrastructure
docker compose up -d postgres redis neo4j

# Frontend
cd frontend
npm install
npm run dev

# Backend dependencies
cd ..\backend
py -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Copy or maintain `backend/.env` for database and model settings.

Key settings:

```text
DATABASE_URL=postgresql+asyncpg://veritech:veritech_secret@localhost:5432/veritech_db
CELERY_BROKER_URL=redis://localhost:6379/0
CELERY_RESULT_BACKEND=redis://localhost:6379/0
NEO4J_URI=bolt://localhost:7687
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3
LOCAL_ML_MODELS_DIR=./app/models
USE_LORA_MODEL=false
BASE_MODEL_NAME=meta-llama/Llama-3.1-8B
LORA_ADAPTER_PATH=./app/models/ollama-3.1
```

## Running the Application

Start infrastructure:

```powershell
docker compose up -d postgres redis neo4j
```

Start the backend:

```powershell
cd backend
.\venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Start the worker:

```powershell
cd backend
.\venv\Scripts\Activate.ps1
celery -A app.core.celery_app.celery_app worker --loglevel=info --pool=solo
```

Start the frontend:

```powershell
cd frontend
npm run dev
```

Default URLs:

- Frontend: `http://127.0.0.1:5173`
- Backend health: `http://127.0.0.1:8000/health`
- Swagger UI: `http://127.0.0.1:8000/docs`
- Neo4j: `http://127.0.0.1:7474`

## Testing

Backend tests:

```powershell
cd backend
.\venv\Scripts\python.exe -m unittest discover -s tests -p "test_*.py"
```

Targeted ML tests:

```powershell
cd backend
.\venv\Scripts\python.exe -m unittest tests.test_ml_model_integration tests.test_llm_service
```

Frontend build:

```powershell
cd frontend
npm run build
```

Backend health:

```powershell
curl http://127.0.0.1:8000/health
```

Upload evidence from the dashboard or use the Swagger upload endpoint.

## Project Structure

```text
backend/
  app/
    api/routes/       FastAPI endpoints
    core/             configuration, database, Celery, security
    models/           SQL/Pydantic models and model artifacts
    services/
      agents/         Eight evidence agents
      parsers/        text, email, image, office, binary parsers
      ml_model_service.py
      model_status_service.py
    worker/           Celery evidence pipeline
  tests/              unit and integration tests
frontend/
  src/
    components/
    context/
    lib/
    pages/
    services/
    types/
```

## Limitations

- Ollama is not installed/running in the current environment, so Ollama-dependent
  agents can fail or return fallback status unless a local model is available.
- DistilBERT requires the cached or downloadable Hugging Face model.
- The vault Random Forest is not used for predictions until its original
  14-feature schema is recovered.
- The encrypted Random Forest is usable only with the documented 257-column
  byte-frequency/entropy vector; it does not prove encryption or file format.
- The LoRA adapter is disabled without matching Llama base weights.
- Browser LocalStorage state is separate from backend PostgreSQL state.
- External browser resources such as map tiles and Google Fonts require network
  access where used.

## Framework and Model References

- Hugging Face model:
  https://huggingface.co/distilbert/distilbert-base-uncased-finetuned-sst-2-english
- Llama adapter base:
  https://huggingface.co/meta-llama/Llama-3.1-8B
- Ollama: https://ollama.com/
- FastAPI: https://fastapi.tiangolo.com/
- Celery: https://docs.celeryq.dev/
- Scikit-learn: https://scikit-learn.org/
- Transformers: https://huggingface.co/docs/transformers/
- PEFT: https://huggingface.co/docs/peft/

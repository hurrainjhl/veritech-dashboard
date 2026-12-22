# VERITECH-AI-powered FORENSICS ANALYST Investigator Dashboard

VERITECH is a local digital-forensics dashboard for organizing cases, uploading
evidence, running parsers and analysis agents, and reviewing evidence-grounded
findings in a browser. Automated findings are investigative leads, not verified
forensic conclusions.

The existing application consists of a React/TypeScript/Vite frontend, a FastAPI
backend, Celery/Redis evidence processing, PostgreSQL case metadata, and optional
Neo4j graph integration. Model inference is local: generative work uses one
selectable local provider, while the communication and encrypted-file agents
also use their task-specific classifiers.

## System Architecture

```text
Browser / Vite
  -> React pages and browser parsing
  -> FastAPI REST API
      -> PostgreSQL and evidence storage
      -> Celery / Redis evidence pipeline
          -> parsers
          -> eight evidence agents
              -> Ollama OR optional Transformers + PEFT provider
              -> DistilBERT sentiment classifier
              -> scikit-learn Random Forest classifiers
      -> Neo4j knowledge graph
      -> JSON/PDF report services
```

Evidence upload uses `/api/cases/{case_id}/evidence`. The worker verifies the
SHA-256 checksum, parses the file, runs the agents, and stores parsed and
summarized results. Agent outputs are grounded against parser evidence where
applicable. PostgreSQL, Redis, and Neo4j are separate infrastructure services.
The timeline and GPS endpoints read parsed evidence artifacts; network-flow
extraction is not implemented and its endpoint explicitly returns an empty,
`not_implemented` result instead of sample traffic. Graph/entity endpoints
return empty unavailable states when Neo4j has no evidence or is disconnected;
they no longer substitute demo entities.

## AI Models

| Model | Purpose | Assigned Agent | Integration Status | Test Status |
|---|---|---|---|---|
| Ollama `llama3.1:8b` ([Ollama library](https://ollama.com/library/llama3.1)) | Local generative extraction and case chat (configurable tag) | Entity, Timeline, Location, Financial, Steganography, Encrypted File, Vault App; chat | Integrated via `llm_service.py` and `ollama_runtime.py` (`OLLAMA_AUTO_PULL=false` default) | Unit/routing tests pass; live inference **blocked** (Ollama not installed / port 11434 offline) |
| DistilBERT SST-2 ([Hugging Face](https://huggingface.co/distilbert/distilbert-base-uncased-finetuned-sst-2-english)) | `POSITIVE` / `NEGATIVE` sentiment classification only (never threat score) | CommunicationAgent | Integrated in `communication_agent.py` separately from literal threat-indicator rules | **Passed** real local cached inference (`test_distilbert_runs_from_local_cache`) |
| Encrypted-file Random Forest (`backend/app/models/encrypted_file_rf.pkl`) | Classifies byte profile into `JPEG`, `PDF`, `TXT`, or `ZIP` (257 inputs: 256 byte frequencies + Shannon entropy) | EncryptedFileAgent | Integrated via `ml_model_service.py` with strict input validation; scores uncalibrated, encryption remains `unconfirmed` | **Passed** real inference with validated input (`test_ml_model_integration`) |
| Vault-app Random Forest (`backend/app/models/vault_app_rf.pkl`) | Binary classifier (`[0, 1]`) expecting 14 numeric inputs | VaultAppAgent | Artifact loads; prediction **schema-blocked** (no `feature_names_in_`, training script, or preprocessing pipeline present) | Load/block guard **passed**; inference **blocked** pending original 14-feature schema |
| Llama 3.1 LoRA adapter (`backend/app/models/ollama-3.1/`, base [meta-llama/Llama-3.1-8B](https://huggingface.co/meta-llama/Llama-3.1-8B)) | PEFT LoRA `CAUSAL_LM` adapter (`r=8`, `alpha=16`, `q_proj`/`v_proj`); training task/dataset unknown from supplied files | Shared generative provider for seven generative agents and chat when `LLM_PROVIDER=transformers_lora` | Integrated via `llm_service.py` (`HF_TOKEN` env `SecretStr`, `LORA_LOCAL_FILES_ONLY=true` default) and `model_status_service.py` | Adapter/safetensors (128 tensors)/tokenizer validated; generation **blocked** (gated base weights not cached) |

The `distilbert-base-uncased-finetuned-sst-2-english` model is a sentiment
classifier, not a threat classifier. The application does not interpret it as
one. The encrypted-file classifier's 257 inputs are ordered byte frequencies
for values 0–255 followed by Shannon entropy; its embedded classes are
`JPEG`, `PDF`, `TXT`, and `ZIP`. The vault classifier has no embedded
`feature_names_in_` schema, so its features are not guessed.

## AI Agents

The generative agents and chat use the shared `LLMService`, except
CommunicationAgent, which now reports transparent literal indicators and
separate SST-2 sentiment without generative threat scoring. The provider defaults
to local Ollama; setting `LLM_PROVIDER=transformers_lora` selects the optional
local Transformers/PEFT adapter path. The DistilBERT and Random Forest
classifiers remain separate task-specific components.

| Agent | Responsibility | Input and processing | Output |
|---|---|---|---|
| EntityAgent | Extract evidence entities | Parsed evidence; shared local LLM; verbatim quote validation | People, emails, IPs, phones, wallets, URLs, locations |
| TimelineAgent | Reconstruct timestamps | Parsed evidence; shared local LLM; quote validation and sorting | Evidence-backed timestamped events |
| CommunicationAgent | Surface explicit communication indicators and sentiment | Parsed communication; literal-pattern indicators plus DistilBERT SST-2 when cached | Matched excerpts and sentiment; threat score remains unassessed |
| LocationAgent | Identify geographic evidence | Parsed text and image metadata; shared local LLM and EXIF data | Text locations and GPS records |
| FinancialAgent | Extract financial activity | Parsed evidence; shared local LLM and quote validation | Transactions and evidence-grounded anomalies |
| SteganographyAgent | Review image parser indicators | Image metadata and shared local LLM interpretation | Parser indicators and observations |
| EncryptedFileAgent | Analyze binary evidence | Entropy/byte-frequency analysis, Random Forest and optional shared LLM | Measured statistics and predicted file class |
| VaultAppAgent | Identify vault-app indicators | Parsed evidence, shared local LLM, and schema-gated Random Forest | Evidence-backed indicators and model status |

## Ollama 3.1 Integration

The directory name `backend/app/models/ollama-3.1/` is misleading: its contents
are **not** an Ollama model, Modelfile, GGUF, or standalone Llama model. It
contains a Hugging Face PEFT LoRA adapter for
`meta-llama/Llama-3.1-8B`. `adapter_config.json` identifies `CAUSAL_LM`, rank 8,
alpha 16, dropout 0.05, and `q_proj`/`v_proj` target modules. The tokenizer
files are bundled; the required Llama base-model weights are not.

The folder is correctly located under the backend's configured model assets
directory and is retained there. No duplicate project or model directory is
needed. The adapter cannot be used directly by Ollama. Two distinct choices are
available:

1. **Existing Ollama provider (default):** install Ollama separately, then
   `ollama pull llama3.1:8b` and set `OLLAMA_MODEL=llama3.1:8b` if the default
   is overridden. `OLLAMA_AUTO_PULL` defaults to `false`; set it to `true` only
   to allow the backend to pull the configured tag at startup. This runs the Ollama model and does not apply the PEFT
   adapter.
2. **Supplied PEFT adapter:** request/accept access to the gated Hugging Face
   base repository and download its full weights. Log in using the Hugging Face
   CLI (`hf auth login`), then download the model into the Hugging Face cache:

   ```powershell
   hf download meta-llama/Llama-3.1-8B
   ```

   From `backend/`, select the adapter provider:

   ```text
   LLM_PROVIDER=transformers_lora
   LORA_LOCAL_FILES_ONLY=true
   BASE_MODEL_NAME=meta-llama/Llama-3.1-8B
   LORA_ADAPTER_PATH=./app/models/ollama-3.1
   ```

   `LORA_LOCAL_FILES_ONLY=true` is the safe default: the server will not start
   downloading multi-gigabyte gated weights on first inference. Set it to
   `false` only if you explicitly want Transformers to attempt a Hugging Face
   download; access approval and authentication are still required.

The selected provider is shared by the eight generative agents and chat.
Generation is lazy-loaded and serialized locally; asynchronous chat generation
runs outside the event loop. Device selection uses CUDA when available and
otherwise CPU. A full-precision 8B model has substantial memory requirements;
CPU-only operation may be impractical. The installed PEFT adapter, bundled
tokenizer, and weights were inspected, but actual adapter inference is **not
verified**: this environment has no Ollama executable/service and no cached
Llama base weights. The health/chat status reports the adapter as unavailable
instead of claiming it works.

The supplied model-card README does not identify training data or a task, so
this project does not claim that the adapter is specifically fine-tuned for
forensics. `optimizer.pt`, `scheduler.pt`, `rng_state.pth`, `trainer_state.json`,
and `training_args.bin` are training checkpoint/state files, not needed for
inference; they are not required to be committed.

## Model and File Status

| File/module | Location | Purpose | Integration and verification |
|---|---|---|---|
| `encrypted_file_rf.pkl` | `backend/app/models/` | Encrypted-file Random Forest weights | Integrated with EncryptedFileAgent; inference previously verified |
| `vault_app_rf.pkl` | `backend/app/models/` | Vault-app Random Forest weights | Loaded; inference blocked pending original 14-feature schema |
| `distilbert-base-uncased-finetuned-sst-2-english` | Hugging Face cache (downloaded at runtime; not committed) | SST-2 sentiment classifier | Integrated in CommunicationAgent; local inference previously verified |
| `adapter_config.json` | `backend/app/models/ollama-3.1/` | LoRA architecture and base-model metadata | Inspected; identifies PEFT Llama 3.1 8B adapter |
| `adapter_model.safetensors` | `backend/app/models/ollama-3.1/` | LoRA adapter tensors | Safetensors opened; 128 tensors; base model still required |
| `tokenizer.json`, `tokenizer_config.json` | `backend/app/models/ollama-3.1/` | Bundled Llama tokenizer | Loaded locally; 128,256-token vocabulary; no chat template |
| `README.md` (adapter card) | `backend/app/models/ollama-3.1/` | Supplied model card | Generic/incomplete upstream template; known metadata documented above |
| `optimizer.pt`, `scheduler.pt`, `rng_state.pth`, `trainer_state.json`, `training_args.bin` | `backend/app/models/ollama-3.1/` | Training/resume artifacts | Not used for inference; not committed |
| `llm_service.py` | `backend/app/services/` | Provider selection, Ollama requests, lazy PEFT loading and generation | Unit-tested routing/error handling; base-model generation not executable here |
| `model_status_service.py` | `backend/app/services/` | Reports adapter and local base-weight availability | Reports missing gated base weights; status checked by tests |
| `ollama_runtime.py` | `backend/app/services/` | Starts installed local Ollama when selected | Ollama startup is skipped for the Transformers provider |
| `ai_service.py`, `api/routes/chat.py` | `backend/app/services/`, `backend/app/api/routes/` | Forensic chat and provider status | Uses active provider; provider/status behavior unit-tested |
| `ml_model_service.py` | `backend/app/services/` | Loads and validates the two Random Forest artifacts | Encrypted classifier used; vault predictions schema-blocked |
| `agents/base_agent.py` | `backend/app/services/agents/` | Shared agent inference and evidence validation | Routes all generative agents through `LLMService` |
| `entity_agent.py`, `timeline_agent.py`, `communication_agent.py`, `location_agent.py` | `backend/app/services/agents/` | Entity, timeline, communication, and location analysis | Existing unit tests cover validation and model result handling |
| `financial_agent.py`, `steganography_agent.py`, `encrypted_file_agent.py`, `vault_app_agent.py` | `backend/app/services/agents/` | Financial, image, binary, and vault-app analysis | Existing unit tests cover agent workflows; model-specific limitations above apply |
| `requirements.txt` | `backend/` | Backend and local ML dependencies | Includes PyTorch, Transformers, PEFT, Accelerate and Safetensors |
| `config.py` | `backend/app/core/` | Provider, model paths and runtime settings | Defaults to Ollama; PEFT is opt-in and local-files-only by default |
| `chatEngine.ts`, `Chat.tsx` | `frontend/src/lib/`, `frontend/src/pages/` | Backend chat request/status and source display | Distinguishes backend-model responses from keyword fallback |
| `test_llm_service.py`, `test_ml_model_integration.py` | `backend/tests/` | Provider, agent, model, and fallback tests | Full backend unittest discovery passes; no Llama base-model inference test possible |
| `.env` | `backend/` (local only) | Runtime configuration and secrets | Must remain untracked; use local settings and never commit credentials |

Status reflects verification actually performed; no model is described as
inference-tested when its weights/runtime were unavailable.

## Requirements and Installation

Frontend: Node.js and npm. Backend: Python 3.10+, PostgreSQL, Redis, and
optionally Neo4j. Docker Compose can provide the database/queue services.
Ollama is separately installed only when using the default Ollama provider.

```powershell
# Start infrastructure
docker compose up -d postgres redis neo4j

# Install backend
cd backend
py -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Install frontend
cd ..\frontend
npm install
```

Backend dependencies include FastAPI, SQLAlchemy, Celery, scikit-learn,
PyTorch, Transformers, PEFT, Accelerate, Safetensors, and file parsers. For a
GPU-enabled PyTorch build, follow the official PyTorch installation selector;
the default package installation may be CPU-only.

Copy and configure `backend/.env` for database and local model settings. Never
commit that file or credentials. Relevant settings:

```text
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.1:8b
OLLAMA_AUTO_PULL=false
OLLAMA_TIMEOUT_SECONDS=120
LLM_MAX_INPUT_CHARS=16000
LOCAL_ML_MODELS_DIR=./app/models
LORA_ADAPTER_PATH=./app/models/ollama-3.1
BASE_MODEL_NAME=meta-llama/Llama-3.1-8B
LORA_LOCAL_FILES_ONLY=true
LORA_MAX_INPUT_TOKENS=8192
# Optional Hugging Face token for gated base-model access. Never commit it.
HF_TOKEN=
```

Set `LLM_PROVIDER=transformers_lora` only after the gated base weights are
available. The adapter provider requires the existing PyTorch, Transformers,
PEFT, Accelerate, and Safetensors dependencies; no API key is embedded in the
application.

## Running the Application

Start the backend from `backend/`:

```powershell
.\venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In another terminal, start the Celery worker:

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

Default URLs: dashboard `http://127.0.0.1:5173`, backend health
`http://127.0.0.1:8000/health`, Swagger UI `http://127.0.0.1:8000/docs`.

## Testing

Run backend tests and the focused model/agent tests:

```powershell
cd backend
.\venv\Scripts\python.exe -m unittest discover -s tests -p "test_*.py"
.\venv\Scripts\python.exe -m unittest tests.test_ml_model_integration tests.test_llm_service tests.test_ollama_runtime tests.test_data_routes tests.test_health tests.test_neo4j_service
```

Build the frontend with `npm run build` from `frontend/`. Check backend health
with `curl http://127.0.0.1:8000/health`. For real adapter inference, ensure the
gated base weights are locally available, set `LLM_PROVIDER=transformers_lora`,
restart the backend and worker, then test chat and an evidence-processing job.
Unit tests of provider routing do not substitute for base-model inference.

The optional live pipeline script `backend/tests/test_pipeline.py` does not
download datasets. Set `VERITECH_TEST_EVIDENCE_FILE` to a local test evidence
file and start PostgreSQL, Redis, Neo4j (optional), the backend and Celery worker
before running it. Do not use case evidence containing sensitive data in tests.

## Project Structure & Folder Documentation

Every relevant source, configuration, migration, test, and asset folder includes a dedicated `README.md`:

- **Root, diagnostics & migrations**
  - [`AGENT_DIAGNOSTICS.md`](AGENT_DIAGNOSTICS.md) — Phase 7 root-cause investigation, repair, and live per-agent verification report
  - [`migrations/README.md`](migrations/README.md) — Legacy InsForge SQL migration
  - [`test-evidence/README.md`](test-evidence/README.md) — Top-level synthetic evidence samples
- **Backend ([`backend/README.md`](backend/README.md))**
  - [`backend/app/README.md`](backend/app/README.md) — FastAPI application package
  - [`backend/app/api/README.md`](backend/app/api/README.md) — Auth, ownership, and DB dependencies
  - [`backend/app/api/routes/README.md`](backend/app/api/routes/README.md) — REST endpoints (`auth`, `cases`, `data`, `chat`, `alerts`, `tasks`)
  - [`backend/app/core/README.md`](backend/app/core/README.md) — Settings (`HF_TOKEN`, Ollama), DB, security, Celery
  - [`backend/app/models/README.md`](backend/app/models/README.md) — SQLAlchemy models, Pydantic schemas, RF artifacts
  - [`backend/app/models/ollama-3.1/README.md`](backend/app/models/ollama-3.1/README.md) — PEFT LoRA adapter metadata and setup
  - [`backend/app/services/README.md`](backend/app/services/README.md) — LLM, ML, Ollama runtime, Neo4j, file, and report services
  - [`backend/app/services/agents/README.md`](backend/app/services/agents/README.md) — Eight evidence-analysis agents
  - [`backend/app/services/parsers/README.md`](backend/app/services/parsers/README.md) — Read-only file detection and parsers
  - [`backend/app/worker/README.md`](backend/app/worker/README.md) — Celery background pipeline
  - [`backend/migrations/README.md`](backend/migrations/README.md) & [`backend/migrations/versions/README.md`](backend/migrations/versions/README.md) — Alembic PostgreSQL migrations
  - [`backend/test-evidence/README.md`](backend/test-evidence/README.md) — Backend synthetic evidence fixtures
  - [`backend/tests/README.md`](backend/tests/README.md) — Automated unit and optional live tests
- **Frontend ([`frontend/README.md`](frontend/README.md))**
  - [`frontend/public/README.md`](frontend/public/README.md) — Logos and opportunistic tile-caching service worker
  - [`frontend/src/README.md`](frontend/src/README.md) — React/TypeScript/Vite source overview
  - [`frontend/src/components/README.md`](frontend/src/components/README.md) — Component groups
    - [`frontend/src/components/common/README.md`](frontend/src/components/common/README.md)
    - [`frontend/src/components/dashboard/README.md`](frontend/src/components/dashboard/README.md)
    - [`frontend/src/components/layout/README.md`](frontend/src/components/layout/README.md)
  - [`frontend/src/context/README.md`](frontend/src/context/README.md) — JWT auth, owner-scoped cases, PostgreSQL workspace sync, theme, toast
  - [`frontend/src/lib/README.md`](frontend/src/lib/README.md) — API persistence wrappers, parsing, chat engine, settings
  - [`frontend/src/pages/README.md`](frontend/src/pages/README.md) — Dashboard, evidence, graphs, GPS map, chat, login, settings
  - [`frontend/src/services/README.md`](frontend/src/services/README.md) — Typed HTTP client and `sessionStorage` JWT helper
  - [`frontend/src/types/README.md`](frontend/src/types/README.md) — Shared TypeScript interfaces
  - [`frontend/src/utils/README.md`](frontend/src/utils/README.md) — Tailwind class-merging helper

## Online vs. Offline Requirements

- **Works offline (no internet required):** UI rendering (system font stack; Google Fonts removed), client-side evidence parsing, cached DistilBERT SST-2 sentiment inference, local `encrypted_file_rf.pkl` inference, literal communication indicator rules, backend unit tests, and frontend production build.
- **Works with local services only (no internet required once set up):** PostgreSQL case/workspace persistence, Redis/Celery worker pipeline, Neo4j knowledge graph, and Ollama inference once `llama3.1:8b` is pulled.
- **Requires internet access:** Pulling Ollama models for the first time, authenticating/downloading gated `meta-llama/Llama-3.1-8B` weights from Hugging Face, and loading uncached external map tiles (Carto Dark Matter, OpenTopoMap, Esri Satellite) in `GPSMap.tsx`. When tiles are unavailable, coordinates and pins remain visible with an inline notice.

## Limitations

- Ollama was not installed/running in the tested environment (port 11434 closed); live Ollama inference and provider-backed API/agent workflows were not verified.
- The Llama 3.1 base model is gated and not cached here; the LoRA adapter has not completed actual text generation.
- The Llama adapter's training task/dataset are unknown from supplied metadata (`trainer_state.json` shows 160/619 steps, ~0.26 epoch, no dataset name).
- The vault Random Forest (`vault_app_rf.pkl`) is blocked until its exact 14-feature training schema, order, and preprocessing are recovered from original training artifacts.
- The encrypted-file Random Forest's class prediction (`JPEG`, `PDF`, `TXT`, `ZIP`) is uncalibrated and is not proof of encryption.
- DistilBERT reports SST-2 sentiment (`POSITIVE`/`NEGATIVE`), not threat likelihood; threat assessment currently uses transparent literal-indicator rules only.
- Packet-capture/network-flow extraction is not implemented; `GET /api/cases/{case_id}/network` explicitly returns `not_implemented`.
- When Neo4j is offline or a case has no graph entities, graph and entity APIs report empty unavailable/no-evidence states rather than demo data.
- Authenticated cases and workspaces synchronize with PostgreSQL via JWT-protected API routes (`GET`/`PUT /api/cases/{case_id}/workspace`, Alembic migration `0001_owned_cases_and_workspaces.py`). Legacy browser-only `localStorage` records are preserved separately (never deleted or auto-uploaded to an account) and can be exported from Settings. Live PostgreSQL/Redis/Neo4j runtime verification requires those services running locally.
- Map tile providers require network access; up to 300 visited Carto Dark Matter tiles may be cached opportunistically, so offline map coverage is not guaranteed. Fonts use system stacks and do not require Google Fonts.
- Unknown binary data is described with statistical indicators only; entropy does not establish encryption or file identity.

## References

- [Ollama](https://ollama.com/) and [Ollama llama3.1 library](https://ollama.com/library/llama3.1)
- [Llama 3.1 8B base model](https://huggingface.co/meta-llama/Llama-3.1-8B)
- [DistilBERT SST-2 model](https://huggingface.co/distilbert/distilbert-base-uncased-finetuned-sst-2-english)
- [Transformers documentation](https://huggingface.co/docs/transformers)
- [PEFT documentation](https://huggingface.co/docs/peft)
- [PyTorch installation](https://pytorch.org/get-started/locally/)
- [FastAPI](https://fastapi.tiangolo.com/) and [Celery](https://docs.celeryq.dev/)

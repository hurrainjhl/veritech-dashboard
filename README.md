# VERITECH Investigator Dashboard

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

## AI Models

| Model | Actual source | Purpose | Assigned agent(s) | Status |
|---|---|---|---|---|
| Ollama `llama3` (default configurable tag) | [Ollama library: llama3](https://ollama.com/library/llama3) | Local generative extraction and case chat | Entity, Timeline, Communication, Location, Financial, Steganography, Encrypted File, Vault App; chat | Existing provider; not available in the inspected environment because Ollama was not installed/running |
| DistilBERT SST-2 | [Hugging Face repository](https://huggingface.co/distilbert/distilbert-base-uncased-finetuned-sst-2-english) | `POSITIVE` / `NEGATIVE` sentiment classification only | CommunicationAgent | Integrated; local inference previously verified |
| Encrypted-file Random Forest | Local `backend/app/models/encrypted_file_rf.pkl`; original training source not present | Predicts one of its embedded file classes from 256 byte-frequency values plus entropy | EncryptedFileAgent | Integrated; inference previously verified with pipeline input |
| Vault-app Random Forest | Local `backend/app/models/vault_app_rf.pkl`; original training source not present | Binary classification with 14 numeric inputs | VaultAppAgent | Artifact loads, but prediction is blocked because exact feature names/order/preprocessing are unknown |
| Llama 3.1 LoRA adapter | Local PEFT adapter in `backend/app/models/ollama-3.1`; base repository [meta-llama/Llama-3.1-8B](https://huggingface.co/meta-llama/Llama-3.1-8B) | Causal-language-model adapter; training purpose/dataset are not specified by the supplied files | Shared generative provider for all eight agents and chat when `LLM_PROVIDER=transformers_lora` | Adapter/tokenizer files validate; base weights are gated and absent here, so no adapter generation has been verified |

The `distilbert-base-uncased-finetuned-sst-2-english` model is a sentiment
classifier, not a threat classifier. The application does not interpret it as
one. The encrypted-file classifier's 257 inputs are ordered byte frequencies
for values 0–255 followed by Shannon entropy; its embedded classes are
`JPEG`, `PDF`, `TXT`, and `ZIP`. The vault classifier has no embedded
`feature_names_in_` schema, so its features are not guessed.

## AI Agents

All eight generative agents use the shared `LLMService`. Its default is local
Ollama; setting `LLM_PROVIDER=transformers_lora` selects the optional local
Transformers/PEFT adapter path. The DistilBERT and encrypted-file classifiers
remain separate task-specific components.

| Agent | Responsibility | Input and processing | Output |
|---|---|---|---|
| EntityAgent | Extract evidence entities | Parsed evidence; shared local LLM; verbatim quote validation | People, emails, IPs, phones, wallets, URLs, locations |
| TimelineAgent | Reconstruct timestamps | Parsed evidence; shared local LLM; quote validation and sorting | Evidence-backed timestamped events |
| CommunicationAgent | Analyze communication evidence | Parsed communication; DistilBERT sentiment plus shared local LLM extraction | Sentiment, extracted indicators, keywords and excerpts |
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
   `ollama pull llama3` (or `ollama pull llama3.1`) and set `OLLAMA_MODEL` to the
   downloaded tag. This runs the Ollama model and does not apply the PEFT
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
OLLAMA_MODEL=llama3
OLLAMA_TIMEOUT_SECONDS=120
LLM_MAX_INPUT_CHARS=16000
LOCAL_ML_MODELS_DIR=./app/models
LORA_ADAPTER_PATH=./app/models/ollama-3.1
BASE_MODEL_NAME=meta-llama/Llama-3.1-8B
LORA_LOCAL_FILES_ONLY=true
LORA_MAX_INPUT_TOKENS=8192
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
.\venv\Scripts\python.exe -m unittest tests.test_ml_model_integration tests.test_llm_service
```

Build the frontend with `npm run build` from `frontend/`. Check backend health
with `curl http://127.0.0.1:8000/health`. For real adapter inference, ensure the
gated base weights are locally available, set `LLM_PROVIDER=transformers_lora`,
restart the backend and worker, then test chat and an evidence-processing job.
Unit tests of provider routing do not substitute for base-model inference.

## Project Structure

```text
backend/
  app/
    api/routes/       FastAPI endpoints, including provider-aware chat
    core/             settings, database, Celery, security
    models/           SQL/Pydantic models and local model assets
      ollama-3.1/     Hugging Face PEFT adapter and tokenizer (not GGUF/Ollama)
    services/
      agents/         Eight evidence-analysis agents
      parsers/        Text, email, image, office and binary parsers
      llm_service.py
      ml_model_service.py
      model_status_service.py
      ollama_runtime.py
    worker/           Celery evidence pipeline
  tests/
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

- Ollama and its local model were unavailable in the inspected environment.
- The Llama 3.1 base model is gated and not cached here; the LoRA adapter has
  not completed actual text generation.
- The Llama adapter's training task/data are unknown from supplied metadata.
- The vault Random Forest is blocked until its exact training schema is recovered.
- The encrypted-file Random Forest's class prediction is not proof of encryption.
- DistilBERT reports SST-2 sentiment, not threat likelihood.
- Browser LocalStorage state is separate from backend PostgreSQL state.
- External resources such as map tiles and fonts may require network access.

## References

- [Ollama](https://ollama.com/) and [Ollama llama3.1 library](https://ollama.com/library/llama3.1)
- [Llama 3.1 8B base model](https://huggingface.co/meta-llama/Llama-3.1-8B)
- [DistilBERT SST-2 model](https://huggingface.co/distilbert/distilbert-base-uncased-finetuned-sst-2-english)
- [Transformers documentation](https://huggingface.co/docs/transformers)
- [PEFT documentation](https://huggingface.co/docs/peft)
- [PyTorch installation](https://pytorch.org/get-started/locally/)
- [FastAPI](https://fastapi.tiangolo.com/) and [Celery](https://docs.celeryq.dev/)

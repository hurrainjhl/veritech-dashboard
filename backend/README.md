# VERITECH: Local, Offline AI Forensic Analyst — Backend

VERITECH is a modular forensic analyst backend built with **FastAPI**, **Celery + Redis**, **PostgreSQL** (with Alembic migrations), optional **Neo4j**, local parsers, and local ML models. Generative agents and Analyst Chat use `llm_service.py`; `CommunicationAgent` instead uses literal indicator rules and optional DistilBERT SST-2 sentiment inference. Authenticated frontend cases and analysis workspaces synchronize with PostgreSQL via JWT-protected, owner-scoped API routes (`GET`/`PUT /api/cases/{case_id}/workspace`); legacy browser-only `localStorage` data is preserved separately and not auto-uploaded.

---

## 🏗️ Architecture Overview

```text
backend/
├── app/
│   ├── api/                  # API routers & dependency injection
│   │   ├── routes/
│   │   │   ├── auth.py       # JWT authentication & registration
│   │   │   ├── cases.py      # Case CRUD, notes, evidence upload & analyze triggers
│   │   │   ├── data.py       # Visualizations (React Flow Graph, Timeline, Entities, GPS, Network, Agents)
│   │   │   ├── chat.py       # Context-grounded AI forensic interrogation
│   │   │   ├── alerts.py     # Cross-case intelligence alerts (duplicate phones/wallets)
│   │   │   └── tasks.py      # Celery task status polling
│   │   ├── deps.py           # DB sessions, authentication guards, Neo4j dependency
│   │   └── __init__.py       # Aggregated API router
│   ├── core/                 # Settings, security, database & task queue engine
│   │   ├── config.py         # Pydantic Settings & environment variables
│   │   ├── database.py       # Async SQLAlchemy engine & session maker
│   │   ├── security.py       # Bcrypt password hashing & JWT tokens
│   │   └── celery_app.py     # Celery worker configuration with Redis broker
│   ├── models/               # Data models & validation schemas
│   │   ├── sql_models.py     # SQLAlchemy PostgreSQL models
│   │   └── schemas.py        # Pydantic v2 validation schemas
│   ├── services/             # Core business logic and evidence agents
│   │   ├── agents/            # Eight evidence-analysis agents
│   │   ├── parsers/           # File detection and evidence parsers
│   │   ├── file_service.py   # SHA-256 computation & read-only file handling
│   │   ├── llm_service.py    # Local Ollama/Transformers routing and JSON validation
│   │   ├── ai_service.py     # Evidence analysis and context-grounded chat orchestration
│   │   ├── neo4j_service.py  # Graph DB queries & React Flow formatter
│   │   └── report_service.py # Preliminary PDF & JSON forensic summary reports
│   ├── models/               # SQL schemas and local model assets
│   ├── worker/
│   │   └── tasks.py          # Celery pipeline task (Ingest -> AI -> Graph -> Alerts -> Report)
│   └── main.py               # FastAPI entry point, CORS & lifespan events
├── docker-compose.yml        # PostgreSQL, Redis & Neo4j local services
├── requirements.txt          # Python dependencies
├── .env.example              # Environment variables template
└── README.md
```

---

## 🚀 Quick Start Guide

### 1. Start Infrastructure with Docker
From the `backend/` directory, spin up PostgreSQL, Redis, and Neo4j:

```bash
cd backend
docker compose up -d
```
Services available:
- **PostgreSQL:** `localhost:5432` (development credentials configured in Compose and `.env.example`; replace for non-local use)
- **Redis:** `localhost:6379`
- **Neo4j Browser:** `http://localhost:7474` (Bolt: `bolt://localhost:7687`, development credentials configured in Compose and `.env.example`)

### 2. Configure Environment Variables
Copy `.env.example` to `.env`:
```powershell
Copy-Item .env.example .env
```

### 3. Install Python Dependencies
```bash
python -m venv venv
# On Windows:
.\venv\Scripts\activate
# On Linux/macOS:
source venv/bin/activate

pip install -r requirements.txt
```

### 4. Run the Celery Worker (In a separate terminal)
```bash
celery -A app.core.celery_app.celery_app worker --loglevel=info
```
*(On Windows, add `--pool=solo` if running Celery natively: `celery -A app.core.celery_app.celery_app worker --loglevel=info --pool=solo`)*

### 5. Install and prepare the local Ollama model

Install Ollama and download the selected model **before disconnecting from the internet**:

```bash
ollama pull llama3.1:8b
```

The default model setting is `llama3.1:8b`; a local `.env` value overrides it. FastAPI checks the configured local endpoint at startup and starts the installed Ollama server if it is not already running. Model pulling is disabled by default. To permit an explicit startup pull, set `OLLAMA_AUTO_PULL=true` and configure `OLLAMA_PULL_TIMEOUT_SECONDS`; otherwise pull the selected model yourself before running offline. Browser chat requests go to FastAPI, so Ollama CORS settings such as `OLLAMA_ORIGINS="*"` are not needed. Ollama is optional when using `LLM_PROVIDER=transformers_lora`, but that provider still requires approved, locally available gated base weights.

For an air-gapped installation, transfer Ollama and the already-downloaded model to the target according to your organization's software and model-transfer procedures, then verify the model is listed with `ollama list`.

### 6. Start the FastAPI Server
```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
Interactive API documentation: **[http://localhost:8000/docs](http://localhost:8000/docs)**.

---

## 🧠 Local LLM Integration

`backend/app/services/llm_service.py` routes generation to local Ollama or the optional Transformers/PEFT adapter provider. The Ollama client uses the local `/api/generate` endpoint, supports text and JSON-mode responses, applies time/token limits, rejects non-loopback URLs, and reports when the service or configured model is unavailable. `backend/app/services/ollama_runtime.py` starts the local server detached at FastAPI startup when Ollama is installed and no instance is responding.

The entity, timeline, location, financial, steganography, encrypted-file, and vault-app agents call this shared service from the Celery pipeline. `CommunicationAgent` does not use generative output for threat assessment; it returns configured literal matches with no threat score and separately labels SST-2 sentiment. Extracted values and event excerpts from generative agents are checked against parser output where implemented. These checks do not make model analysis infallible.

The `POST /api/chat` endpoint accepts bounded parsed context from the browser and does not require PostgreSQL. The existing per-case endpoint can also load parsed summaries, entities, timelines, and agent findings from server evidence records. Chat prompts require evidence-only answers; when Ollama or the configured model is unavailable, the backend answers supported keyword queries using the supplied case context and returns a fallback notice. Prompt instructions cannot mathematically guarantee that a language model never hallucinates; analysts must verify responses.

Run the model-backed agent smoke test from `backend/` after Ollama and the configured model are available:

```bash
python -m tests.smoke_test_llm
```

Unit tests do not require a running Ollama server:

```bash
python -m unittest tests.test_llm_service
```

---

## 🎨 React Flow & Frontend Integration

The backend is specifically engineered to feed React components:
- **`GET /api/cases/{case_id}/graph`**: Returns `{ "nodes": [...], "edges": [...] }` formatted for **React Flow**.
  - Nodes include People, Devices, Locations, and Accounts with calculated `(x, y)` positions.
  - Edges include relationships such as `CONTACTED`, `OWNED`, `LOCATED_AT`, `TRANSFERRED`.
- **`GET /api/cases/{case_id}/timeline`**: Returns chronological events for the timeline viewer.
- **`GET /api/cases/{case_id}/gps`**: Returns coordinates `(lat, lon, timestamp)` for map components.
- **`GET /api/cases/{case_id}/network`**: Currently returns an explicit `not_implemented` status and empty data; packet-capture/network-flow extraction is not implemented.
- **`GET /api/cases/{case_id}/agents`**: Returns persisted outcomes for Entity, Timeline, Communication, Location, Financial, Steganography, Encrypted File, and Vault App Analysis.

---

## 🔒 Chain of Custody & File Security
All evidence uploaded to `POST /api/cases/{case_id}/evidence`:
1. Computes a cryptographic **SHA-256** checksum streamingly.
2. Applies a **Read-Only** file lock (`chmod 444` on POSIX / `stat.S_IREAD` on Windows).
3. Re-verifies file checksum prior to processing in Celery worker tasks to ensure absolute integrity.

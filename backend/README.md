# VERITECH: Local, Offline AI Forensic Analyst — Backend

VERITECH is a modular, asynchronous, and offline-first AI forensic analyst backend built with **FastAPI**, **Celery + Redis**, **PostgreSQL**, **Neo4j**, and local AI models (**Ollama LLaMA 3** & **Marryum's Fine-Tuned PEFT LoRA adapter**).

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
│   ├── services/             # Core business logic
│   │   ├── file_service.py   # SHA-256 computation & chmod 444 read-only enforcement
│   │   ├── neo4j_service.py  # Graph DB queries & React Flow formatter
│   │   ├── ai_service.py     # ModelInference (Marryum's LoRA adapter) & Ollama fallback
│   │   └── report_service.py # Preliminary PDF & JSON forensic summary reports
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
- **PostgreSQL:** `localhost:5432` (`user: veritech`, `password: veritech_secret`, `db: veritech_db`)
- **Redis:** `localhost:6379`
- **Neo4j Browser:** `http://localhost:7474` (Bolt: `bolt://localhost:7687`, `user: neo4j`, `password: veritech_graph_secret`)

### 2. Configure Environment Variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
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

### 5. Start the FastAPI Server
```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
Interactive API documentation: **[http://localhost:8000/docs](http://localhost:8000/docs)**.

---

## 🧠 Integrating Marryum's Fine-Tuned Model (LoRA Adapter)

The file `backend/app/services/ai_service.py` contains the `ModelInference` class. 

To use Marryum's custom model:
1. Place the LoRA adapter files (e.g. `adapter_model.safetensors`, `adapter_config.json`) in `backend/models/marryum-lora-adapter/`.
2. In your `.env` file, set:
   ```env
   USE_LORA_MODEL=true
   BASE_MODEL_NAME="meta-llama/Meta-Llama-3-8B-Instruct"
   LORA_ADAPTER_PATH="./models/marryum-lora-adapter"
   DEVICE="cuda"
   ```
3. Alternatively, you can paste Marryum's custom inference code directly into `ModelInference` in `backend/app/services/ai_service.py`.

If `USE_LORA_MODEL=false` or weights are not found, VERITECH automatically uses **Ollama** (`http://localhost:11434` with `llama3`).

---

## 🎨 React Flow & Frontend Integration

The backend is specifically engineered to feed React components:
- **`GET /api/cases/{case_id}/graph`**: Returns `{ "nodes": [...], "edges": [...] }` formatted for **React Flow**.
  - Nodes include People, Devices, Locations, and Accounts with calculated `(x, y)` positions.
  - Edges include relationships such as `CONTACTED`, `OWNED`, `LOCATED_AT`, `TRANSFERRED`.
- **`GET /api/cases/{case_id}/timeline`**: Returns chronological events for the timeline viewer.
- **`GET /api/cases/{case_id}/gps`**: Returns coordinates `(lat, lon, timestamp)` for map components.
- **`GET /api/cases/{case_id}/network`**: Returns network graph nodes and IP connection traces.
- **`GET /api/cases/{case_id}/agents`**: Returns the status of the 8 AI agents (Entity Extraction, Timeline, Network, Image, Audio, Sentiment, Cross-Case, Report).

---

## 🔒 Chain of Custody & File Security
All evidence uploaded to `POST /api/cases/{case_id}/evidence`:
1. Computes a cryptographic **SHA-256** checksum streamingly.
2. Applies a **Read-Only** file lock (`chmod 444` on POSIX / `stat.S_IREAD` on Windows).
3. Re-verifies file checksum prior to processing in Celery worker tasks to ensure absolute integrity.

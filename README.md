# VERITECH

VERITECH is a digital-forensics investigation dashboard for organizing cases, reviewing evidence, and exploring candidate entities and events. Its primary workflow performs lightweight analysis in the browser and saves case results in browser LocalStorage. A separate, optional FastAPI backend provides file storage and queued processing.

The project is designed to support analysts by surfacing leads; its automated output is heuristic and must be reviewed. It is not a validated forensic acquisition or chain-of-custody system.

## Overview

- Organize investigations into cases.
- Select individual evidence files or folders for analysis.
- Extract candidate emails, IP addresses, phone numbers, crypto addresses, URLs, hashes, names, dates, and labelled coordinates.
- Explore derived findings using summaries, entity views, timelines, and interactive graphs.
- Search the active case for extracted IP addresses, emails, and names, and open matching entity results.
- Review analytics across saved cases and export a case report as PDF.
- Manage local appearance, API/model endpoints, notifications, and analysis-cache export/cleanup from Settings.
- Ask questions about a case using a local Ollama model when available, with a built-in keyword-based fallback.
- Optionally run a FastAPI backend for file storage, database records, background processing, graph data, and reports.

## How It Works

1. **Open the dashboard.** The default route displays the evidence-analysis workspace. The current login and case workflow is browser-local.
2. **Choose a case and evidence.** Select files, choose a folder, or drop files into the dashboard.
3. **Upload attempt.** Evidence screens attempt to send file contents to the configured API (`VITE_API_URL`, defaulting to `http://127.0.0.1:8000`). If the API is unavailable, the browser workflow can continue; if it is running, it receives the uploaded files.
4. **Parse locally.** The browser reads supported text and extracts printable text from some binary files. Regular expressions and simple heuristics identify candidate entities; this is not general-purpose NLP or a full parser for every format.
5. **Build case views.** The app derives heuristic risk labels, cross-case matches, timeline entries, and graph links, then stores parsed results and case data in LocalStorage.
6. **Review and ask questions.** Dashboard, timeline, entity, and graph views present the derived results. Chat sends parsed case context to the FastAPI `/api/chat` endpoint. FastAPI talks to Ollama locally, so the browser never connects to the Ollama port; if the local model is unavailable, the backend answers supported questions with its keyword fallback.

The **New Case** action starts a separate case workspace without deleting existing case records. Agent statuses, processing queue metadata, and parsed results are saved per case in LocalStorage. The Timeline and Courtroom Report use extracted evidence date/time entities rather than upload or processing times. Analytics summarizes entity types for the active case, saved risk levels, and processed file sizes across cases.

Use **Settings** to configure the VERITECH API endpoint, choose a theme, control toast notifications, export local case data as JSON, or clear derived analysis data while retaining case and evidence metadata. The Reports page can export the active case details, summary, entities, graph snapshot, and evidence timestamps to PDF.

The optional backend is a separate processing and persistence path: FastAPI accepts uploads, stores files and metadata, can queue work with Celery/Redis, and can use PostgreSQL and Neo4j. Backend records are not automatically synchronized with the browser's LocalStorage data.

## Quick Start: Frontend

Requirements: Node.js and npm.

```bash
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

Create and preview a production build:

```bash
npm run build
npm run preview
```

The frontend can be run without the optional backend. The backend setup, dependencies, and commands are documented in [`backend/README.md`](backend/README.md).

## Technology

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router
- **Visualizations:** React Flow, `react-force-graph-2d`, Leaflet
- **Local persistence and parsing:** browser LocalStorage, File APIs, Web Crypto, regex and heuristics
- **Optional AI:** Ollama managed by the FastAPI backend for agent and chat inference
- **Optional backend:** FastAPI, PostgreSQL/SQLAlchemy, Redis/Celery, Neo4j
- **Backend model service:** Ollama's local HTTP API, restricted by the backend to loopback addresses
- **InsForge:** a database migration and SDK dependency are present, but the active frontend case/auth workflow currently uses LocalStorage rather than an InsForge client

## Offline, Privacy, and Limitations

The browser parser and LocalStorage workflow can operate without the backend or Ollama, but the application is **not guaranteed to be fully air-gapped**:

- Evidence is sent to the configured API whenever that service is reachable.
- The chat sends parsed case context and questions to the configured local API when reachable.
- The GPS map uses external map-tile services, and the page loads Google Fonts.
- Install Ollama and the selected model before disconnecting; FastAPI starts the local Ollama server when available. Model weights are not downloaded automatically, and backend inference is restricted to loopback.
- Browser LocalStorage is not encrypted, and the current client-side authentication is for demonstration—not production security.
- Timeline events and risk scores are heuristic, graph links may be inferred, and some secondary UI/API paths use illustrative fallback data. The backend evidence pipeline invokes eight Ollama-powered agents, but model answers can still be incorrect.

Do not use the application alone to preserve evidence, prove attribution, or establish chain of custody. Validate findings independently and review the deployment and network boundary before using real or sensitive evidence.

## More Documentation

- [`PROJECT_DOCUMENTATION.md`](PROJECT_DOCUMENTATION.md) — detailed architecture, frontend file-by-file guide, backend modules, AI paths, and security notes.
- [`frontend/README.md`](frontend/README.md) — frontend-specific notes.
- [`backend/README.md`](backend/README.md) — optional backend setup.

# VERITECH Project Documentation

VERITECH is a forensic-investigation dashboard with a browser-based, offline-first analysis workflow and a separate local-service backend. This document describes the implementation currently in this repository; it distinguishes working local behavior from optional backend code, demo data, and integrations that are not active in the primary frontend workflow.

> **Important scope note:** VERITECH is an investigative aid, not a validated forensic acquisition suite. Regex matches, heuristic risk labels, mock data, and model-generated answers are leads for human review, not findings of fact or court-ready conclusions. Do not rely on this application alone to preserve evidence or establish chain of custody.

## 1. Project Overview

VERITECH provides an interface for organizing investigation cases, ingesting evidence files, extracting candidate digital artifacts, and viewing those artifacts in summaries, timelines, tables, and graphs. The default application route opens the evidence analysis dashboard. Its client-side parser processes selected files in the browser, constructs heuristic findings, and persists case results in browser LocalStorage.

The project also contains a separately runnable FastAPI backend intended for local deployments. That backend includes file storage, SHA-256 integrity checks, PostgreSQL records, a Redis/Celery analysis queue, Neo4j graph operations, local-model/Ollama integrations, and report-generation services. These are not the same persistence or processing path as the current browser-only case workflow.

### Offline and air-gapped positioning

The **browser parser and LocalStorage workflow can run without a backend or a language model**. This makes local-only use possible under controlled conditions, but the application as a whole is not guaranteed to be air-gapped:

- Evidence pages attempt to send selected files to the configured FastAPI URL (default `http://127.0.0.1:8000`). If that service is running, file bytes leave the browser and are handled by that service.
- The chat sends parsed results and questions to the FastAPI `/api/chat` endpoint. The browser never connects directly to Ollama; backend keyword fallback is used if local inference is unavailable.
- The GPS map loads map tiles from third-party tile services.
- `frontend/index.html` references Google Fonts.
- The backend uses only a local Ollama endpoint at runtime; install the selected model before disconnecting from the internet.

When supported, the frontend service worker caches Carto Dark Matter tiles as they are visited, up to 300 tiles. It does not prefetch map regions, so offline coverage is limited to previously loaded tiles; other tile providers are not included.

For a genuinely air-gapped deployment, review and disable every applicable outbound path, supply required assets locally, and validate the machine's network controls independently.

## 2. How It Works: Data Flow

### 2.1 Default browser workflow

1. **Login / local session.** `AuthProvider` in `frontend/src/context/AuthContext.tsx` reads and writes local user and session records in browser LocalStorage. The authenticated route guard is a client-side navigation guard.
2. **Case selection.** The app's case provider reads cases from the browser-backed data layer in `frontend/src/lib/db.ts`; the active case identifier is also persisted locally.
3. **Evidence selection.** On the default dashboard (`/`), an analyst can choose individual files, select a directory through the browser's directory input, or drop files/folders. `frontend/src/lib/folderReader.ts` traverses dropped directories where the browser supports the File System Entry API and records skipped or unreadable files.
4. **Optional local API upload attempt.** Before browser parsing, the dashboard calls `api.uploadBinaryEvidence()` for each file. The default destination is the local FastAPI server. A failed request is caught so browser parsing can continue; when the backend is active, it receives the file. The case evidence screen (`/cases/:id/evidence`) also attempts this upload.
5. **Client-side parsing.** `frontend/src/lib/forensics.ts` reads text files directly and extracts printable text from a limited prefix of binary files. Regular expressions and a simple capitalized-two-word heuristic identify candidate emails, IPv4 addresses, phone numbers, crypto addresses, URLs, hashes, dates, names, and coordinate pairs. This is pattern matching, not general-purpose NLP or a full parser for every file format.
6. **Derived findings.** The same module counts matches, assigns simple occurrence-based confidence labels, computes a rule-based risk level, checks selected entity types against a LocalStorage cross-case index, builds case-to-category-to-entity graph links, and derives timeline events only from parseable extracted `Date/Time` entities. Risk levels and cross-case matches are heuristic leads, not validated evidence correlations; graph links show grouping only.
7. **Browser persistence.** `ForensicsProvider` stores parsed results, upload-queue metadata, processing phase, and agent-status state in LocalStorage, keyed by case ID. The current browser workflow does not persist original evidence bytes through this provider; the actual `File` objects used by the dashboard exist only in the component's in-memory map until processing finishes or the page is unloaded.
8. **Visualization and Q&A.** Dashboard, graph, timeline, entity, and chat views read the saved local parsed result. Chat sends bounded parsed case context and the question to FastAPI `/api/chat`; if the request times out, fails at the network layer, or returns a server error, the browser answers from saved results using its local keyword engine.

### 2.2 Optional local backend workflow

When the FastAPI services are deliberately started and reachable:

1. `POST /api/cases/{case_id}/evidence` receives a multipart upload.
2. `FileSecurityService` stores the file under the backend's evidence directory, computes SHA-256 while streaming, and attempts to mark the stored file read-only.
3. Metadata is written to PostgreSQL, and a Celery task is queued through Redis when auto-analysis is enabled.
4. The worker verifies the stored file's hash, detects the file category, routes files through backend parsers and agents, writes parsed output under backend storage, and attempts to add entity records to Neo4j.
5. Backend API routes expose case summaries, graph data, entity lists, agent statuses, and chat responses. The local-only `/api/chat` route can answer from browser-parsed context without requiring PostgreSQL; see [Backend Architecture](#5-backend-architecture).

This backend path is independent of the frontend's browser LocalStorage database. A local API upload succeeding does not automatically mean the frontend's LocalStorage case/evidence records and backend PostgreSQL records are synchronized.

## 3. Tech Stack

### Frontend

- **React with TypeScript** for the single-page application and UI state.
- **Vite** for development serving and production bundling; `npm run build` also runs the TypeScript compiler.
- **Tailwind CSS** (the checked-in frontend manifest declares Tailwind 4) plus CSS custom properties for the Light, Dark, and Cyber themes.
- **React Router DOM** for client-side routes and guarded views.
- **@xyflow/react (React Flow)** for interactive case and knowledge graphs.
- **react-force-graph-2d** for canvas-based network graphs.
- **Leaflet and React Leaflet** for GPS maps, with `leaflet.markercluster` for clustered evidence markers. Tile URLs currently point to external providers.
- **Lucide React** for icons.
- **clsx** and **tailwind-merge** for class construction.
- **Web Crypto API** for browser-side SHA-256 calculation in the evidence metadata helper.
- **Browser File, FileReader, File System Entry, and LocalStorage APIs** for local file reading, folder input, and persistence.
- **Ollama HTTP API** managed by the backend for local chat and agent inference.
- **@insforge/sdk** appears in dependencies, but the current `frontend/src/lib/insforge.ts` exports a compatibility stub and the active database/auth helpers do not call the SDK.

### Backend

- **FastAPI** and **Uvicorn** for the optional HTTP API.
- **Pydantic / pydantic-settings** for request schemas and environment-based settings.
- **SQLAlchemy async + asyncpg / PostgreSQL** for backend relational storage.
- **Celery + Redis** for queued evidence processing and task status.
- **Neo4j Python driver** for the backend graph store.
- **Ollama** for backend local model inference through the loopback-only `llm_service.py`.
- File-parsing packages include **python-magic**, **Pillow**, **extract-msg**, **python-docx**, **openpyxl**, **python-pptx**, and NumPy.
- **ReportLab** for backend PDF report generation.
- Docker Compose files define local PostgreSQL, Redis, and Neo4j services.

## 4. Frontend Architecture and File-by-File Guide

The frontend implementation lives in `frontend/src/`. The page route table is defined in `frontend/src/App.tsx`; shared providers wrap the routed application. The main dashboard route (`/`) renders `DashboardV2`. The separate `/evidence` and `/cases/:id/evidence` routes render the case evidence-list/upload screen.

### Application entry and route configuration

| File | Responsibility |
|---|---|
| `frontend/src/main.tsx` | Creates the React root, registers the GPS tile-caching service worker when supported, imports global CSS, and renders `App` under React Strict Mode. |
| `frontend/src/App.tsx` | Registers theme, auth, case, and forensic providers; defines public login and private workspace routes; lazy-loads graph-heavy pages. |
| `frontend/src/index.css` | Tailwind import, theme variables, base styles, scrollbar and animation utilities, React Flow styling, and custom GPS marker/popup presentation. |
| `frontend/src/vite-env.d.ts` | Vite environment type declarations and CSS module declarations used by TypeScript. |

### Pages

| File | Responsibility |
|---|---|
| `frontend/src/pages/Login.tsx` | Login/sign-up form, theme selection, and calls to the local `AuthContext`. |
| `frontend/src/pages/DashboardV2.tsx` | Default `/` evidence workspace. Handles file/folder selection, parsing progress, result persistence, graph preview, timeline, summary, and cross-case result panels. It attempts to upload bytes to the FastAPI API before parsing locally. |
| `frontend/src/pages/Dashboard.tsx` | Older dashboard design. Uses static example metrics and mock agent statuses; fetches cases through the legacy `api` helper. |
| `frontend/src/pages/Cases.tsx` | Creates, lists, edits, and deletes browser-local cases. Each list row shows the case name/ID, creation date, and status; edit and delete actions use forms and a confirmation dialog. Deleting the active case clears its forensic workspace and returns to the empty dashboard. |
| `frontend/src/pages/Analytics.tsx` | Recharts dashboard for active-case entity types, risk-level counts across analyzed cases, and processed file size totals. |
| `frontend/src/pages/CaseDashboard.tsx` | Case-level workspace with unified timeline, graph, agent panel, and feedback form. Tries backend API results, then local results, then embedded illustrative fallback data. |
| `frontend/src/pages/EvidenceUpload.tsx` | Case evidence registry view with drag/drop, multi-file and directory inputs, SHA-256 metadata, status/search filters, and a backend upload attempt followed by browser parsing. |
| `frontend/src/pages/EvidenceSummary.tsx` | Requests a FastAPI case summary when available and falls back to a summary from current browser-parsed results if the backend is unavailable or has no evidence. |
| `frontend/src/pages/Entities.tsx` | Displays entities from the active case's saved local parsed result, supports type/text filtering, and accepts search-query navigation from the Header. |
| `frontend/src/pages/Chat.tsx` | Chat UI and suggested questions. Uses FastAPI `/api/chat` when reachable and switches to the browser-local keyword engine after network, timeout, or server failures; shows an offline-mode badge for local answers. |
| `frontend/src/pages/KnowledgeGraph.tsx` | React Flow graph with custom icon cards, permanent entity labels, curved directional grouping edges, neighbor-focused hover, minimap, and fullscreen support. Reads the browser-parsed result; edges indicate grouping, not verified relationships. |
| `frontend/src/pages/NetworkGraph.tsx` | Canvas graph with a fixed source → entity-category → extracted-value hierarchy, directional arrows, and edge labels. It avoids inferred communications; edges show case/category grouping only. |
| `frontend/src/pages/GPSMap.tsx` | Maps only valid extracted coordinates with pulsing custom markers and marker clustering. Popups escape evidence text and qualify same-file Name/IP values as co-occurrences, not confirmed links. The service worker caches visited Carto Dark Matter tiles; other tile providers are not cached by it. |
| `frontend/src/pages/GraphsHub.tsx` | Tab shell combining Knowledge Graph, Network Graph, and GPS Map. |
| `frontend/src/pages/Timeline.tsx` | Chronological, horizontally scrollable litigation timeline containing only parseable date/time entities extracted from evidence, with alternating event cards and category styling. |
| `frontend/src/pages/CaseTimeline.tsx` | Horizontal, scrollable presentation of the same evidence-derived date/time events; it does not plot upload or processing steps. |
| `frontend/src/pages/Settings.tsx` | Saves the local API endpoint, theme and notification preferences, exports selected LocalStorage case data to JSON, and clears derived analysis cache while preserving case/evidence records. |
| `frontend/src/pages/Reports.tsx` | Previews the active case report and generates a PDF containing case details, summary, entities, an SVG graph snapshot, and evidence-derived timestamps. |

### Components

| File | Responsibility |
|---|---|
| `frontend/src/components/common/AgentStatus.tsx` | Displays eight analysis labels using per-case status values supplied by the dashboard; browser-side labels do not imply that eight client-side AI models ran. |
| `frontend/src/components/common/BrandLogo.tsx` | Renders the logo image and a text fallback if the image cannot load. |
| `frontend/src/components/common/Button.tsx` | Reusable button with primary, secondary, ghost, and danger variants and size options. |
| `frontend/src/components/common/Card.tsx` | Reusable themed card with optional title and subtitle. |
| `frontend/src/components/common/FullscreenWrapper.tsx` | Reusable fullscreen portal container with Escape-key handling and body-scroll management. |
| `frontend/src/components/layout/Header.tsx` | Workspace header with active-case entity search (IP, email, and name), New Case navigation, case edit/delete actions, theme controls, and user badge. Search results navigate to the matching entity view; deletion requires confirmation. |
| `frontend/src/components/layout/Layout.tsx` | Shared page frame combining sidebar, header, and main content area. |
| `frontend/src/components/layout/Sidebar.tsx` | Navigation, active-case selector, theme controls, and local sign-out action. |
| `frontend/src/components/dashboard/UnifiedTimeline.tsx` | Compact horizontal case-dashboard timeline; categorizes event presentation using text heuristics. |
| `frontend/src/components/dashboard/CaseKnowledgeGraph.tsx` | Case-dashboard React Flow graph with custom person/device/transaction/location nodes and force/radial layout helpers. |
| `frontend/src/components/dashboard/CaseAgentStatus.tsx` | Renders the eight backend agent statuses from API data, showing missing statuses as pending. The backend `process_evidence` worker invokes the corresponding local Ollama agents. |
| `frontend/src/components/dashboard/ActiveLearningFeedback.tsx` | Sends entity-confirmation/correction feedback to the backend feedback endpoint; this is not connected to an automatic model-training loop. |

### Context providers

| File | Responsibility |
|---|---|
| `frontend/src/context/AuthContext.tsx` | Local-only account/session state stored in LocalStorage; includes a default analyst account on first visit. See [Security and deployment notes](#9-security-and-deployment-notes). |
| `frontend/src/context/CaseContext.tsx` | Loads cases through `lib/db.ts`, remembers the active case ID, and exposes create, update, and delete actions. Deleting the active case clears the active selection so the dashboard has no active case until another is selected. |
| `frontend/src/context/ForensicsContext.tsx` | Persists per-case parsed results, upload-queue metadata, processing phase, and agent statuses in LocalStorage; provides per-case reset and analysis-cache cleanup operations. |
| `frontend/src/context/ThemeContext.tsx` | Applies Light, Dark, or Cyber theme state to the document and persists the selection. |
| `frontend/src/context/ToastContext.tsx` | Renders the app-wide, theme-aware toast stack with success, info, warning, error, and persistent loading states; notifications follow the saved notification preference and loading toasts can be dismissed by ID. |

### Local libraries, service, types, and utility

| File | Responsibility |
|---|---|
| `frontend/src/lib/forensics.ts` | Browser parser and derivation engine: text/binary reads, regex extraction, coordinate detection, confidence-by-occurrence labels, LocalStorage cross-case matching, heuristic risk/summary generation, evidence-timestamp timeline generation, and case/category/entity grouping links. |
| `frontend/src/lib/appSettings.ts` | Reads, validates, normalizes, and persists the browser-local VERITECH API endpoint and notification settings. |
| `frontend/public/service-worker.js` | Caches successfully fetched Carto Dark Matter map tiles for later offline use, removes older cache versions, and limits the cache to 300 visited tiles. It does not pre-download map areas. |
| `frontend/src/lib/folderReader.ts` | Reads selected or dropped folder contents, preserves relative paths for dashboard queue display, reports skipped/error paths, and skips listed executable/font extensions and files larger than 50 MiB. |
| `frontend/src/lib/db.ts` | LocalStorage-backed case and evidence metadata CRUD plus Web Crypto SHA-256 calculation. It does not store original evidence bytes in LocalStorage. |
| `frontend/src/lib/chatEngine.ts` | Sends bounded case context to FastAPI `/api/chat`, enforces a request timeout, and uses the browser-local keyword engine when the backend request fails; it never calls Ollama directly. |
| `frontend/src/lib/insforge.ts` | Compatibility stub exporting `null` database/storage/auth values; not an active InsForge SDK client. |
| `frontend/src/services/api.ts` | Legacy API wrapper using `VITE_API_URL` or `http://127.0.0.1:8000`, with selected LocalStorage fallbacks for cases and mock chat/task responses. Other methods make direct backend requests. |
| `frontend/src/types/index.ts` | Shared theme, case, evidence, agent, graph-node, and graph-edge TypeScript types. |
| `frontend/src/utils/cn.ts` | Combines conditional class values with `clsx` and merges Tailwind classes with `tailwind-merge`. |

## 5. Backend Architecture

The `backend/app/` package is a second, local-service-oriented implementation. Its design uses a relational database for case/evidence metadata, local disk for file/report artifacts, Neo4j for graph data, and Celery/Redis for asynchronous processing.

### API lifecycle and persistence

- `backend/app/main.py` creates the FastAPI app, configures CORS from `ALLOWED_ORIGINS`, attempts to start the local Ollama process when needed, initializes SQLAlchemy tables on startup, checks Neo4j availability, mounts the API router, and provides `/` and `/health`.
- `backend/app/core/config.py` reads backend settings and defaults, including PostgreSQL, Redis, Neo4j, evidence/report directories, and local Ollama limits/model settings.
- `backend/app/core/database.py` creates the async SQLAlchemy engine/session and initializes tables from SQLAlchemy metadata.
- `backend/app/core/security.py` provides backend password hashing, JWT creation, and token decoding; `backend/app/api/deps.py` uses these helpers for protected-route dependencies.
- `backend/app/core/celery_app.py` configures the Celery application and Redis broker/backend used by `backend/app/worker/tasks.py`.
- `backend/app/models/sql_models.py` defines backend tables for users, cases, notes, evidence files, agent statuses, cross-case alerts, and audit logs. `backend/app/models/schemas.py` defines API request/response validation shapes.
- `backend/app/services/file_service.py` streams evidence to disk, hashes bytes with SHA-256, sanitizes the uploaded basename, attempts to make the file read-only, and can recompute the hash for integrity checks.
- `backend/app/worker/tasks.py` contains Celery processing tasks. The `process_evidence` task selects parsers, runs agent analyzers, writes parsed JSON summaries, updates agent records, and attempts to sync entity nodes to Neo4j. The separate `run_evidence_analysis` task includes model analysis, graph ingestion, cross-case checks, and JSON/PDF report generation.
- `backend/app/services/llm_service.py` is the shared loopback-only Ollama client. It supports text and JSON-mode generation, reports local model availability, enforces request limits, and parses structured output.
- `backend/app/services/ai_service.py` orchestrates evidence extraction and context-grounded chat using `llm_service.py`; it does not invent fallback evidence when inference fails.
- `backend/app/services/ollama_runtime.py` starts an installed Ollama server detached at FastAPI startup if the configured loopback endpoint is not already responding. It does not configure browser CORS or download model weights.
- `backend/app/services/chat_fallback.py` provides deterministic keyword answers from the submitted parsed evidence when the configured local model is unavailable.
- `backend/app/services/neo4j_service.py` creates case/entity/relationship records and formats graph/entity responses for the frontend.
- `backend/app/services/report_service.py` creates preliminary JSON and PDF reports under the configured reports directory.
- Package `__init__.py` files expose or initialize the API, model, service, parser, agent, and worker packages.

### Backend parsers

`backend/app/services/parsers/` exports the file detector and specialized parsers:

- `file_detector.py`: MIME/category and support detection with libmagic when available and extension-based fallback.
- `text_parser.py`: TXT/LOG/CSV/JSON parsing, metadata and basic timestamp extraction.
- `email_parser.py`: EML/MSG headers, sender/recipients, body, date, and attachment metadata.
- `image_parser.py`: image properties, EXIF, GPS, timestamps, and basic indicators.
- `office_parser.py`: DOCX text/tables, XLSX/XLSM sheets, and PPTX slide text/metadata.
- `encrypted_parser.py`: sampled byte-frequency and Shannon-entropy heuristics for unknown/binary files; the predicted type is statistical guidance, not decryption or a reliable cipher identification.
- `__init__.py`: exports parser classes.

### Backend analysis agents

`backend/app/services/agents/` defines an agent interface and eight specialized analyzers:

- `base_agent.py`: common input validation, bounded parser-data serialization, quote checks, and Ollama JSON requests.
- `entity_agent.py`: asks the local model for names, emails, IPs, phones, crypto addresses, URLs, and locations; keeps values only when present in parser text.
- `timeline_agent.py`: asks for explicit events and timestamps and filters entries without supporting excerpts.
- `communication_agent.py`: local LLM triage of communication excerpts; its score is uncalibrated and not a finding of intent.
- `location_agent.py`: retains exact EXIF GPS facts and asks the model for explicitly quoted place/coordinate mentions; it does not geocode.
- `financial_agent.py`: extracts explicitly quoted transaction details and anomaly claims; it does not infer criminality.
- `steganography_agent.py`: interprets image-parser indicators only; the model does not inspect image pixels.
- `encrypted_file_agent.py`: interprets parser entropy/type statistics; it does not decrypt files.
- `vault_app_agent.py`: looks for quoted vault-app references in parser output; it does not decrypt application data.
- `__init__.py`: exports the agent classes.

### API route modules

| File | Responsibility |
|---|---|
| `backend/app/api/__init__.py` | Aggregates and mounts route modules under the configured API prefix. |
| `backend/app/api/deps.py` | JWT user dependencies and Neo4j service dependency. |
| `backend/app/api/routes/auth.py` | Backend PostgreSQL user registration/login, password hashing, JWT issue, and `/me`. |
| `backend/app/api/routes/cases.py` | Backend case/note CRUD, evidence upload, summary, feedback, and analysis task dispatch. |
| `backend/app/api/routes/data.py` | Graph, timeline, entities, GPS, network, and agent-status data endpoints. Timeline/GPS/network paths can still return illustrative examples; missing agent statuses default to pending. |
| `backend/app/api/routes/chat.py` | Provides `POST /api/chat` for browser-local case context without PostgreSQL, a backend model-status endpoint, and the existing per-case chat route; it falls back to evidence-bounded keyword answers if Ollama is unavailable. |
| `backend/app/api/routes/tasks.py` | Returns Celery task status/progress/result. |
| `backend/app/api/routes/alerts.py` | Lists/dismisses cross-case alerts; creates a sample fallback alert when no matches exist. |

### Database and InsForge status

`migrations/20261125213000_veritech-cases-evidence.sql` is an InsForge/PostgreSQL migration defining cases, evidence, entities, indexes, updated-at triggers, and row-level security policies. `@insforge/sdk` is present in `frontend/package.json`, but the current frontend InsForge module is a stub and the active case/evidence persistence helpers use browser LocalStorage. The migration is therefore preparatory/schema material, not proof that the running frontend currently reads or writes InsForge.

## 6. AI and Analysis Integration Points

### Browser-side local entity extraction

`frontend/src/lib/forensics.ts` applies regular expressions for email, IPv4, North-American-style phone numbers, several common cryptocurrency address patterns, HTTP(S) URLs, 32/40/64-character hexadecimal hashes, and ISO-like date/time strings. It uses a simple capitalized two-word pattern for possible names and labelled-coordinate patterns for GPS points. Occurrence counts determine the UI confidence labels (one occurrence = Low, two = Medium, three or more = High); these labels are not calibrated probabilities.

Risk is a fixed rule set based on the presence of crypto addresses, at least three extracted IP entities, and cross-case matches. It does not use a trained risk model. The primary browser timeline includes only parseable `Date/Time` entities extracted from evidence, sorted chronologically; upload and processing timestamps are not shown as evidence events. Date parsing and entity extraction are heuristic and do not establish that a timestamp is accurate or relevant.

### Chat Q&A

`frontend/src/lib/chatEngine.ts` packages a bounded summary, entities, evidence-derived timestamps, and cross-case alerts, then posts them to FastAPI at `/api/chat`. The browser never calls Ollama directly. If the backend request times out, fails at the network layer, or returns a server error, the frontend answers from its saved parsed results using the local keyword engine and marks the response as offline/local. Backend-provided keyword answers remain distinct from browser-local fallback answers.

The backend uses `backend/app/services/llm_service.py` and the configured local Ollama model for its eight analysis agents and chat route. At FastAPI startup, `backend/app/services/ollama_runtime.py` checks whether Ollama is already listening, then starts the installed `ollama serve` process detached when needed. It does not set `OLLAMA_ORIGINS` because browser CORS is not involved. If Ollama or the configured model is unavailable, `/api/chat` returns an evidence-bounded keyword answer and a clear fallback notice. If FastAPI itself is unavailable, the frontend uses its own local keyword engine and displays an offline-mode badge. Install the model before disconnecting from the internet; model weights are not downloaded automatically.

### Agent statuses and model-assisted backend work

The backend's eight agent classes call the shared Ollama service for structured analysis. Extracted names, event timestamps, suspicious snippets, location mentions, and similar values are retained only when supported by a quote from the supplied parser data. Deterministic parser measurements (such as EXIF coordinates and entropy values) remain sourced from the parser. Image steganography triage only sees parser metadata; it does not inspect image pixels.

`backend/app/api/routes/chat.py` reads parsed output for evidence records belonging to a registered case, or accepts the bounded parsed context sent by the browser for a local-only case. It passes summaries, extracted entities, timeline events, and agent findings to `AIService`. The system prompt requires evidence-only answers and the exact `Data not found in current case files.` response for unsupported questions. Prompting and quote checks reduce unsupported claims but cannot guarantee that an LLM never hallucinates.

The dashboard persists its per-case display statuses with the browser workspace state; these frontend labels are not proof that eight client-side AI agents ran. The backend case-agent panel reports persisted outcomes for the eight backend agents and defaults missing status entries to pending. Toast notifications are local UI feedback and can be disabled in Settings.

## 7. Running the Project

### Frontend: development server

From the repository root:

```bash
cd frontend
npm install
npm run dev
```

Vite serves the app at `http://localhost:5173` by default (the config allows a different port if 5173 is occupied).

### Frontend: production build

```bash
cd frontend
npm run build
```

The build command runs `tsc` and then `vite build`. To serve the built output locally:

```bash
npm run preview
```

The root `docker-compose.yml` and `backend/docker-compose.yml` define PostgreSQL, Redis, and Neo4j containers. They are only needed for backend workflows; they are not required for the browser's LocalStorage case workflow.

### Optional backend setup

See `backend/README.md` for the fuller backend setup. In brief:

1. Start local dependencies with Docker Compose from `backend/`.
2. Copy `backend/.env.example` to `backend/.env` and set a unique `SECRET_KEY` and appropriate service credentials.
3. Install `backend/requirements.txt` in a Python virtual environment.
4. Start the API with Uvicorn from the `backend/` directory:

   ```bash
   uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```

5. For queued processing, start a separate Celery worker using the command in `backend/README.md`. On native Windows, Celery may need `--pool=solo`.

The backend defaults and compose files contain development credentials. They must not be used as production or investigation-environment secrets.

## 8. Repository Layout

```text
.
├── frontend/
│   ├── src/                 # React application documented above
│   ├── public/              # Static logo assets
│   ├── package.json         # Frontend dependencies and scripts
│   ├── vite.config.ts       # Vite server and build chunk configuration
│   └── tailwind.config.js   # Theme token compatibility configuration
├── backend/
│   ├── app/                 # FastAPI app, models, services, parsers, agents, worker
│   ├── tests/               # Backend tests
│   ├── requirements.txt     # Python backend dependencies
│   └── docker-compose.yml   # Local backend infrastructure
├── migrations/              # InsForge/PostgreSQL schema migration
├── test-evidence/           # Small sample evidence fixtures
├── storage/                 # Reserved root storage location
├── docker-compose.yml       # Local infrastructure compose definition
└── PROJECT_DOCUMENTATION.md # This document
```

Generated evidence, reports, application logs, environment files, and installed dependencies are local runtime/configuration material and are excluded from Git by ignore rules.

## 9. Security and Deployment Notes

The current implementation is a development-oriented prototype and should not be represented as production-secure or chain-of-custody certified without further validation:

- **Local auth is not secure authentication.** `AuthContext.tsx` includes a default account (`analyst@veritech.local`) with a known default password (`veritech2024`), and user passwords are written directly to LocalStorage. The comment describing hashed/obfuscated credentials does not match the implementation. The client-side private route is not a security boundary.
- **Browser storage is not encrypted.** Cases, forensic results, evidence metadata, cross-case index entries, and theme/session records stored in LocalStorage are accessible to scripts running in the same browser origin and are not protected at rest by the app.
- **Backend access controls require a production review.** Although the backend defines JWT authentication helpers and an InsForge migration with RLS, not all backend routes enforce the current-user dependency, and the browser's active auth does not issue backend JWTs.
- **The backend stores actual evidence files locally.** When running, the browser's upload attempt may transmit each selected item to the configured API endpoint. Confirm that endpoint and deployment network boundary before handling real evidence.
- **Read-only flags and hashes are not a complete chain-of-custody system.** A SHA-256 digest and filesystem read-only bit alone do not provide signed audit trails, trusted timestamps, access controls, or immutable storage.
- **External requests may disclose metadata.** Map tile providers and Google Fonts receive network requests. Ollama weights must be installed before an air-gapped run, but backend inference is restricted to loopback and performs no runtime downloads.
- **Heuristic output needs analyst validation.** Regex false positives, generated sample/fallback data, approximate relation links, incomplete specialist capabilities, and model hallucinations are possible. Preserve originals using an independently approved workflow and corroborate every lead.
- **Backend development defaults are unsafe for production.** Replace default database passwords, Neo4j credentials, and JWT secret; restrict CORS; enable and verify authorization on every route; configure backups and storage permissions; and test data isolation before deployment.

## 10. Related Documentation

- `frontend/README.md` — frontend-oriented setup and feature overview (some backend/InsForge statements may describe intended architecture rather than the active local implementation).
- `backend/README.md` — backend services, local infrastructure, and model setup.
- `backend/app/services/parsers/README.md` — parser module notes.
- `AGENTS.md` — repository-specific developer instructions.

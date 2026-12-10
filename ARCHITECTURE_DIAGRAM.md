# VERITECH System Architecture

## Complete Evidence Processing Pipeline

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           FRONTEND (Next.js 15)                          │
│                                                                          │
│  ┌────────────────────┐  ┌────────────────────┐  ┌──────────────────┐  │
│  │  Evidence Upload   │  │    Dashboard       │  │  Knowledge Graph │  │
│  │  Component         │  │    Overview        │  │  Visualization   │  │
│  └─────────┬──────────┘  └────────────────────┘  └──────────────────┘  │
│            │ POST /api/cases/{id}/evidence                              │
└────────────┼──────────────────────────────────────────────────────────┘
             │
             ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        BACKEND API (FastAPI)                             │
│                                                                          │
│  ┌────────────────────────────────────────────────────────────────────┐ │
│  │             POST /api/cases/{case_id}/evidence                     │ │
│  │                                                                    │ │
│  │  1. Save file to storage/evidence/ (READ-ONLY)                   │ │
│  │  2. Calculate SHA-256 hash                                        │ │
│  │  3. Detect file type with FileDetector ✅ NEW                     │ │
│  │  4. Store metadata in PostgreSQL                                  │ │
│  │  5. Queue Celery task: process_evidence ✅ NEW                    │ │
│  │  6. Return task_id immediately (non-blocking)                     │ │
│  └─────────────────────────────┬──────────────────────────────────────┘ │
│                                │                                        │
│                                │ Celery Task Queue                      │
└────────────────────────────────┼────────────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                      CELERY WORKER (Background)                          │
│                                                                          │
│  ┌────────────────────────────────────────────────────────────────────┐ │
│  │               Task: process_evidence ✅ NEW                        │ │
│  │                                                                    │ │
│  │  STEP 1: Verify SHA-256 chain of custody                          │ │
│  │  STEP 2: Detect file type (FileDetector)                          │ │
│  │  STEP 3: Route to parser based on category:                       │ │
│  │                                                                    │ │
│  │    ┌─────────────────────────────────────────────────────────┐   │ │
│  │    │              PARSER ROUTER ✅ NEW                         │   │ │
│  │    │                                                           │   │ │
│  │    │  if category == "text":                                  │   │ │
│  │    │      → TextParser (TXT, CSV, JSON, LOG)                  │   │ │
│  │    │         • Extract content, timestamps                    │   │ │
│  │    │         • Detect encoding                                │   │ │
│  │    │         • Count lines                                    │   │ │
│  │    │                                                           │   │ │
│  │    │  elif category == "email":                               │   │ │
│  │    │      → EmailParser (EML, MSG)                            │   │ │
│  │    │         • Extract sender, recipients                     │   │ │
│  │    │         • Parse body (plain + HTML)                      │   │ │
│  │    │         • Extract attachments metadata                   │   │ │
│  │    │                                                           │   │ │
│  │    │  elif category == "image":                               │   │ │
│  │    │      → ImageParser (JPG, PNG, GIF)                       │   │ │
│  │    │         • Extract EXIF metadata                          │   │ │
│  │    │         • Parse GPS coordinates                          │   │ │
│  │    │         • Extract camera info                            │   │ │
│  │    │                                                           │   │ │
│  │    │  else:                                                    │   │ │
│  │    │      → EncryptedParser (Binary, Unknown)                 │   │ │
│  │    │         • Calculate Shannon entropy                      │   │ │
│  │    │         • Byte Frequency Distribution (BFD)              │   │ │
│  │    │         • Predict file type without decryption           │   │ │
│  │    │         • Detect encryption (entropy > 7.9)              │   │ │
│  │    └─────────────────────────────────────────────────────────┘   │ │
│  │                                                                    │ │
│  │  STEP 4: Save parsed JSON to storage/evidence/parsed/             │ │
│  │                                                                    │ │
│  │    {                                                               │ │
│  │      "evidence_id": "uuid",                                        │ │
│  │      "case_id": "uuid",                                            │ │
│  │      "file_category": "text|email|image|encrypted",                │ │
│  │      "parser_used": "TextParser|...",                              │ │
│  │      "parsed_data": { ... }                                        │ │
│  │    }                                                               │ │
│  │                                                                    │ │
│  │  STEP 5: Update status to "parsed"                                │ │
│  │  STEP 6: Prepare for AI agents (Module 2 - pending)               │ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                          │
└──────────────────────────────┬───────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     STORAGE (File System)                                │
│                                                                          │
│  storage/                                                                │
│  ├── evidence/                     # Original files (READ-ONLY)         │
│  │   ├── case-uuid-1/                                                   │
│  │   │   ├── file1.txt                                                  │
│  │   │   └── file2.eml                                                  │
│  │   └── parsed/ ✅ NEW            # Parsed JSON outputs                │
│  │       ├── evidence-uuid-1_parsed.json                                │
│  │       └── evidence-uuid-2_parsed.json                                │
│  └── reports/                      # Generated reports                  │
│      └── case-uuid-1/                                                   │
│                                                                          │
└──────────────────────────────┬───────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                      MODULE 2: AI AGENTS (PENDING)                       │
│                                                                          │
│  Input: Parsed JSON from storage/evidence/parsed/                       │
│                                                                          │
│  ┌────────────────────────────────────────────────────────────────────┐ │
│  │  1. EntityAgent          → Extract people, places, devices        │ │
│  │  2. TimelineAgent        → Build chronological timeline           │ │
│  │  3. CommunicationAgent   → Analyze threat levels                  │ │
│  │  4. LocationAgent        → Map GPS and IPs                        │ │
│  │  5. FinancialAgent       → Detect anomalies                       │ │
│  │  6. SteganographyAgent   → Detect hidden data                     │ │
│  │  7. EncryptedFileAgent   → Use BFD analysis                       │ │
│  │  8. VaultAppAgent        → Parse app metadata                     │ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                          │
│  Output: Entities, Relationships, Timeline Events                        │
│                                                                          │
└──────────────────────────────┬───────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    MODULE 3: KNOWLEDGE GRAPH (Neo4j)                     │
│                                                                          │
│  ┌────────────────────────────────────────────────────────────────────┐ │
│  │  Nodes:                                                            │ │
│  │    • Case                                                          │ │
│  │    • Person                                                        │ │
│  │    • Device                                                        │ │
│  │    • Location                                                      │ │
│  │    • Email                                                         │ │
│  │                                                                    │ │
│  │  Relationships:                                                    │ │
│  │    • CONTACTED                                                     │ │
│  │    • OWNED                                                         │ │
│  │    • LOCATED_AT                                                    │ │
│  │    • RELATED_TO                                                    │ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                          │
└──────────────────────────────┬───────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                   MODULE 5: REPORTING & VISUALIZATION                    │
│                                                                          │
│  • Generate PDF reports (ReportLab)                                     │
│  • Export JSON summaries                                                │
│  • Timeline visualization                                               │
│  • Network graph diagrams                                               │
│                                                                          │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## Module Implementation Status

```
┌────────────────────────────────────────────────────────────────────┐
│  MODULE                      STATUS      INTEGRATION               │
├────────────────────────────────────────────────────────────────────┤
│  Module 1: Evidence Parsers   ✅ COMPLETE   ✅ API + Celery       │
│    ├─ FileDetector            ✅            ✅ API endpoint        │
│    ├─ TextParser              ✅            ✅ Celery task         │
│    ├─ EmailParser             ✅            ✅ Celery task         │
│    ├─ ImageParser             ✅            ✅ Celery task         │
│    └─ EncryptedParser         ✅            ✅ Celery task         │
│                                                                    │
│  Module 2: 8 AI Agents        🔄 PENDING     - Not connected      │
│    ├─ EntityAgent             -              -                    │
│    ├─ TimelineAgent           -              -                    │
│    ├─ CommunicationAgent      -              -                    │
│    ├─ LocationAgent           -              -                    │
│    ├─ FinancialAgent          -              -                    │
│    ├─ SteganographyAgent      -              -                    │
│    ├─ EncryptedFileAgent      -              -                    │
│    └─ VaultAppAgent           -              -                    │
│                                                                    │
│  Module 3: Knowledge Graph    🔄 PENDING     - Neo4j partial      │
│  Module 4: Active Learning    🔄 PENDING     - Not started        │
│  Module 5: Reporting          🔄 PENDING     - Partial            │
│  Module 6: Pipeline           🔄 PENDING     - Parsers ready      │
└────────────────────────────────────────────────────────────────────┘
```

---

## Data Flow Summary

### Current (Module 1 Complete)

```
Upload File
    ↓
API detects type (FileDetector)
    ↓
Queue Celery task
    ↓
Worker routes to parser
    ↓
Parser extracts data
    ↓
JSON saved to parsed/
    ↓
[Ready for Module 2]
```

### After Module 2 (AI Agents)

```
Parsed JSON
    ↓
8 AI Agents process
    ↓
Entities extracted
    ↓
Relationships identified
    ↓
Timeline constructed
    ↓
[Ready for Module 3: Neo4j]
```

### Full Pipeline (All Modules)

```
Upload → Detect → Parse → Agents → Neo4j → Report → Feedback → Learning
```

---

## Technology Stack

### Frontend
- **Framework**: Next.js 15 (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **State**: React Context
- **Visualization**: react-force-graph-2d, recharts

### Backend
- **Framework**: FastAPI
- **Language**: Python 3.10+
- **Database**: PostgreSQL (async via asyncpg)
- **Task Queue**: Celery + Redis
- **Graph DB**: Neo4j

### Parsers (Module 1) ✅
- **File Detection**: python-magic (with fallback)
- **Text Parsing**: Python stdlib + csv + json
- **Email Parsing**: Python email + extract-msg
- **Image Parsing**: Pillow + exifread
- **Encryption Analysis**: numpy (BFD, Shannon entropy)

### AI/ML (Module 2) 🔄
- **LLM**: Ollama (LLaMA-3)
- **Fine-tuning**: PEFT LoRA
- **NER**: spaCy (planned)
- **Embeddings**: ChromaDB (planned)

---

## Security Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                      SECURITY LAYERS                             │
├─────────────────────────────────────────────────────────────────┤
│  1. Upload Security                                             │
│     • File size limits (100MB)                                  │
│     • MIME type validation                                      │
│     • Sanitized filenames                                       │
│                                                                 │
│  2. Storage Security                                            │
│     • Files locked READ-ONLY (chmod 444)                        │
│     • Relative paths only                                       │
│     • Evidence vault isolation                                  │
│                                                                 │
│  3. Chain of Custody                                            │
│     • SHA-256 hash at upload                                    │
│     • Hash verified before parsing                              │
│     • Timestamps recorded                                       │
│                                                                 │
│  4. Parser Security                                             │
│     • READ-ONLY file access                                     │
│     • No evidence modification                                  │
│     • Input sanitization                                        │
│     • Error handling                                            │
│                                                                 │
│  5. Data Security                                               │
│     • Parsed data isolated                                      │
│     • PostgreSQL authentication                                 │
│     • Neo4j access control                                      │
└─────────────────────────────────────────────────────────────────┘
```

---

## Deployment Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                      PRODUCTION DEPLOYMENT                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  Frontend (Next.js)                                             │
│    └─ Vercel / AWS / Self-hosted                               │
│                                                                 │
│  Backend (FastAPI)                                              │
│    └─ uvicorn + gunicorn                                        │
│    └─ NGINX reverse proxy                                       │
│                                                                 │
│  Celery Workers                                                 │
│    └─ Multiple workers for scaling                             │
│    └─ Separate queues for parsers vs agents                    │
│                                                                 │
│  Databases                                                      │
│    ├─ PostgreSQL (relational data)                             │
│    ├─ Redis (task queue + cache)                               │
│    └─ Neo4j (knowledge graph)                                   │
│                                                                 │
│  Storage                                                        │
│    └─ Local filesystem (evidence vault)                        │
│    └─ Or S3-compatible object storage                          │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

**Last Updated**: December 9, 2026  
**Status**: Module 1 Complete, Module 2 Ready  
**Architecture Version**: 1.0

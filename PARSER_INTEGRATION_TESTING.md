# VERITECH Parser Integration Testing Guide

## ✅ What Was Integrated

The Module 1 parsers are now fully connected to the backend API and Celery worker pipeline.

### Integration Points

1. **API Endpoint** (`backend/app/api/routes/cases.py`)
   - `POST /api/cases/{case_id}/evidence` now uses `FileDetector`
   - Automatically detects file type before queueing Celery task
   - Returns `task_id` immediately (non-blocking upload)

2. **Celery Worker** (`backend/app/worker/tasks.py`)
   - New task: `process_evidence` - routes files to correct parser
   - Parsers: `TextParser`, `EmailParser`, `ImageParser`, `EncryptedParser`
   - Saves parsed JSON to `storage/evidence/parsed/`
   - Prepares data for AI agents (Module 2 - when implemented)

3. **Status Endpoint** (NEW)
   - `GET /api/cases/{case_id}/evidence/{evidence_id}/status`
   - Check processing status and task progress

---

## 🧪 Testing Instructions

### Prerequisites

Before testing, ensure you have:

```bash
# 1. Backend dependencies installed
cd backend
pip install -r requirements.txt

# 2. Services running (optional for parser testing)
# PostgreSQL, Redis, Celery worker
```

---

## Test 1: Upload via Swagger UI (Backend Only)

### Step 1: Start Backend Server

```bash
cd backend
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**Expected Output**:
```
INFO:     Uvicorn running on http://127.0.0.1:8000
INFO:     Application startup complete.
```

### Step 2: Create a Test Case

1. Open Swagger UI: http://127.0.0.1:8000/docs
2. Find `POST /api/cases` endpoint
3. Click "Try it out"
4. Enter request body:

```json
{
  "case_name": "Parser Integration Test",
  "investigator": "Test Engineer",
  "case_type": "Digital Forensics",
  "status": "Active",
  "description": "Testing Module 1 parser integration"
}
```

5. Click "Execute"
6. **Copy the `id` from the response** (you'll need this for upload)

**Expected Response**:
```json
{
  "id": "some-uuid-here",
  "case_name": "Parser Integration Test",
  "case_number": null,
  "investigator": "Test Engineer",
  ...
}
```

### Step 3: Upload Evidence File

1. In Swagger UI, find `POST /api/cases/{case_id}/evidence`
2. Click "Try it out"
3. Enter your `case_id` from Step 2
4. Select a test file (or create one):

**Create test files**:
```bash
# Text file
echo "2024-01-15 10:30:45 - User logged in
2024-01-15 10:35:12 - Suspicious activity detected
2024-01-15 10:40:33 - User logged out" > test_log.txt

# JSON file
echo '{"user": "suspect", "action": "login", "ip": "192.168.1.100"}' > test_data.json

# Email file
echo "From: suspect@example.com
To: victim@example.com
Subject: Test Evidence
Date: Mon, 15 Jan 2024 10:30:45 +0000

This is test evidence." > test_email.eml
```

5. Click file upload button, select `test_log.txt`
6. Leave `auto_analyze` checked (default: `true`)
7. Click "Execute"

**Expected Response**:
```json
{
  "file_id": "evidence-uuid",
  "case_id": "case-uuid",
  "original_filename": "test_log.txt",
  "sha256_hash": "abc123...",
  "file_size_bytes": 123,
  "task_id": "celery-task-id",
  "message": "Evidence secured with SHA-256. File type: text. Parsing queued."
}
```

**✅ Success Indicators**:
- `task_id` is returned (not null)
- `message` mentions file type detected (e.g., "text", "email", "image")
- HTTP status: 200

### Step 4: Check Processing Status

1. Copy the `task_id` from Step 3
2. In Swagger UI, find `GET /api/cases/{case_id}/evidence/{evidence_id}/status`
3. Enter `case_id` and `evidence_id` (the `file_id` from Step 3)
4. Click "Execute"

**Expected Response**:
```json
{
  "evidence_id": "evidence-uuid",
  "case_id": "case-uuid",
  "filename": "test_log.txt",
  "analysis_status": "parsed",  // or "analyzing", "pending", "failed"
  "task_id": "celery-task-id",
  "uploaded_at": "2024-01-15T10:30:45.123Z",
  "sha256_hash": "abc123..."
}
```

---

## Test 2: Start Celery Worker and Process Files

### Step 1: Start Redis (required for Celery)

**Windows**:
```bash
# If you have Redis installed via WSL or Docker
wsl redis-server
# OR
docker run -d -p 6379:6379 redis
```

**Linux/Mac**:
```bash
redis-server
```

### Step 2: Start Celery Worker

```bash
cd backend
celery -A app.worker.celery_app worker --loglevel=info --pool=solo
```

**Expected Output**:
```
[tasks]
  . app.worker.tasks.process_evidence
  . app.worker.tasks.run_evidence_analysis

[2024-01-15 10:30:45,123: INFO/MainProcess] Connected to redis://localhost:6379/0
[2024-01-15 10:30:45,456: INFO/MainProcess] mingle: searching for neighbors
[2024-01-15 10:30:46,789: INFO/MainProcess] mingle: all alone
[2024-01-15 10:30:46,890: INFO/MainProcess] celery@hostname ready.
```

### Step 3: Upload a File (via Swagger UI)

Follow Test 1, Step 3 to upload a file.

### Step 4: Watch Celery Logs

After uploading, you should see Celery worker logs:

**Expected Celery Output**:
```
[2024-01-15 10:31:00,123: INFO/MainProcess] Task app.worker.tasks.process_evidence[task-id] received
[Parser Pipeline] File: test_log.txt
[Parser Pipeline] Category: text, MIME: text/plain, Supported: True
[Parser Pipeline] Parser: TextParser, Success: True
[Parser Pipeline] Parsed data saved to: storage/evidence/parsed/evidence-id_parsed.json
[2024-01-15 10:31:01,456: INFO/MainProcess] Task app.worker.tasks.process_evidence[task-id] succeeded
```

**✅ Success Indicators**:
- Task received by worker
- File detected (category, MIME type)
- Parser executed successfully
- Parsed JSON saved
- Task succeeded

### Step 5: Verify Parsed Data

```bash
cd backend/storage/evidence/parsed
cat *_parsed.json
```

**Expected JSON Structure**:
```json
{
  "evidence_id": "uuid",
  "case_id": "uuid",
  "original_file": "test_log.txt",
  "file_category": "text",
  "mime_type": "text/plain",
  "parser_used": "TextParser",
  "parsed_at": "2024-01-15T10:31:01.123Z",
  "sha256_hash": "abc123...",
  "parsed_data": {
    "success": true,
    "file_type": "text",
    "content": "...",
    "line_count": 3,
    "timestamps": [
      {
        "line": 1,
        "timestamp": "2024-01-15 10:30:45",
        "full_line": "..."
      }
    ],
    "metadata": {
      "file_name": "test_log.txt",
      "file_size": 123,
      ...
    }
  }
}
```

---

## Test 3: Test Different File Types

### Text Files (CSV, JSON, LOG, TXT)

```bash
# Upload via Swagger UI
# Check Celery logs for: "Parser: TextParser"
# Verify parsed JSON contains: line_count, timestamps, encoding
```

### Email Files (.eml)

```bash
# Create test.eml:
echo "From: test@example.com
To: victim@example.com
Subject: Evidence
Date: Mon, 15 Jan 2024 10:30:45 +0000

Body content here." > test.eml

# Upload via Swagger UI
# Check Celery logs for: "Parser: EmailParser"
# Verify parsed JSON contains: sender, recipients, subject, body
```

### Image Files (.jpg, .png)

```bash
# Use any image file
# Upload via Swagger UI
# Check Celery logs for: "Parser: ImageParser"
# Verify parsed JSON contains: dimensions, format, exif (if available)
```

### Encrypted/Unknown Files

```bash
# Create random binary file:
python -c "import os; open('encrypted.bin', 'wb').write(os.urandom(10240))"

# Upload via Swagger UI
# Check Celery logs for: "Parser: EncryptedParser (BFD)"
# Verify parsed JSON contains: entropy, is_encrypted, predicted_type
```

---

## Test 4: Frontend Integration (Next.js)

### Step 1: Update Frontend API URL

The current frontend uses local parsing. To integrate with backend:

**Edit `frontend/src/lib/api.ts`** (create if doesn't exist):

```typescript
const API_BASE = "http://127.0.0.1:8000/api";

export async function uploadEvidence(
  caseId: string,
  file: File
): Promise<{ task_id: string; file_id: string }> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("auto_analyze", "true");

  const response = await fetch(`${API_BASE}/cases/${caseId}/evidence`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(`Upload failed: ${response.statusText}`);
  }

  const data = await response.json();
  console.log("Upload successful:", data);
  return data;
}
```

### Step 2: Update Upload Component (Optional)

**Edit `frontend/src/pages/EvidenceUpload.tsx`**:

Add backend upload option:

```typescript
import { uploadEvidence } from '../lib/api';

// In uploadFiles function, add:
const uploadToBackend = async (file: File) => {
  try {
    const result = await uploadEvidence(effectiveCaseId, file);
    console.log("Backend upload task_id:", result.task_id);
    // Poll status endpoint to check progress
  } catch (err) {
    console.error("Backend upload failed:", err);
  }
};
```

### Step 3: Start Frontend

```bash
cd frontend
npm run dev
```

Access: http://localhost:3000

---

## 📊 Expected Results Summary

| Test | Action | Expected Result |
|------|--------|----------------|
| **Swagger Upload** | Upload test_log.txt | `task_id` returned, status 200 |
| **Celery Logs** | Watch worker | "Parser: TextParser, Success: True" |
| **Parsed JSON** | Check storage/evidence/parsed/ | JSON file with parsed data |
| **Status Check** | GET /evidence/{id}/status | `analysis_status: "parsed"` |
| **Email File** | Upload .eml file | EmailParser processes, extracts sender/recipients |
| **Image File** | Upload .jpg file | ImageParser extracts EXIF, dimensions |
| **Encrypted File** | Upload .bin file | EncryptedParser calculates entropy, BFD |

---

## 🐛 Troubleshooting

### "Module not found" errors

```bash
cd backend
pip install -r requirements.txt
```

### Celery worker not starting

```bash
# Check Redis is running
redis-cli ping
# Should return: PONG

# Try solo pool for Windows
celery -A app.worker.celery_app worker --loglevel=info --pool=solo
```

### "FileDetector: libmagic not found"

This is expected - the parser falls back to extension-based detection.

```bash
# Windows: Already installed via python-magic-bin
# Linux: sudo apt-get install libmagic1
# Mac: brew install libmagic
```

### Upload returns 404 "Case not found"

Create a case first:
```bash
curl -X POST "http://127.0.0.1:8000/api/cases" \
  -H "Content-Type: application/json" \
  -d '{"case_name":"Test","investigator":"Tester","case_type":"Forensics"}'
```

### No parsed JSON file created

Check:
1. Celery worker is running
2. Worker logs show task received
3. `storage/evidence/parsed/` directory exists
4. File permissions allow writing

---

## ✅ Success Criteria

After completing all tests, you should have:

- [x] Backend API detects file types automatically
- [x] Celery worker processes files with correct parser
- [x] Parsed JSON stored in `storage/evidence/parsed/`
- [x] Task status trackable via API endpoint
- [x] Different file types routed to correct parsers
- [x] Ready for Module 2 (AI agents) integration

---

## 🚀 Next Steps

Once parsing is verified:

1. **Module 2: Implement 8 AI Agents**
   - Entity extraction agent
   - Timeline reconstruction agent
   - Communication analysis agent
   - etc.

2. **Module 3: Neo4j Integration**
   - Push extracted entities to graph
   - Create relationships

3. **Module 4: Active Learning**
   - Analyst feedback loop

4. **Module 5: Reporting**
   - PDF generation from parsed data

---

**Testing Date**: December 9, 2026  
**Status**: Parser integration complete, ready for testing  
**Next**: Verify all tests pass, then proceed to Module 2

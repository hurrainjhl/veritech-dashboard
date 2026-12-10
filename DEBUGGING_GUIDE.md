# VERITECH - Debugging & Testing Guide

## 🔍 Issues Fixed

### 1. ✅ Test Evidence Files Created
- Location: `backend/test-evidence/`
- Files: `suspicious.txt`, `network_logs.log`, `clean.txt`, `evidence-bundle.zip`
- Generated via: `python backend/tests/create_test_data.py`

### 2. ✅ CORS Fixed
- Updated `backend/app/main.py`
- Allows: `localhost:3000`, `127.0.0.1:3000`, `localhost:5173`, `*`
- All methods and headers enabled

### 3. ✅ Frontend Debug Logging Added
- File: `frontend/src/pages/EvidenceSummary.tsx`
- Logs: API URL, case ID, response status, data
- Check browser console for debugging info

### 4. ✅ Backend Test Script Created
- File: `backend/tests/test_api_endpoint.py`
- Tests: Health check, API docs, cases endpoint, summary endpoint

---

## 🚀 Testing Workflow

### Step 1: Verify Backend is Running

**Terminal 1: Start Backend**
```bash
cd backend
.\venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**Expected Output:**
```
INFO:     Uvicorn running on http://127.0.0.1:8000 (Press CTRL+C to quit)
INFO:     Started reloader process
```

**Quick Test (Terminal 2):**
```bash
cd backend
.\venv\Scripts\Activate.ps1
python tests/test_api_endpoint.py
```

**Expected Output:**
```
============================================================
TESTING VERITECH BACKEND API
============================================================

[1/3] Testing health endpoint...
  Status: 200
  Response: {'status': 'healthy', ...}
  [OK] Health check passed

[2/3] Testing API docs...
  Status: 200
  [OK] API docs accessible

[3/3] Testing cases list endpoint...
  Status: 200
  Cases found: 0
  [OK] Cases endpoint working
```

---

### Step 2: Test Backend Endpoints Manually

**Using PowerShell:**
```powershell
# Test health endpoint
Invoke-WebRequest -Uri "http://127.0.0.1:8000/health" | Select-Object StatusCode, Content

# Test cases list
Invoke-WebRequest -Uri "http://127.0.0.1:8000/api/cases" | Select-Object StatusCode, Content
```

**Using curl (if available):**
```bash
# Test health
curl http://127.0.0.1:8000/health

# Test cases
curl http://127.0.0.1:8000/api/cases
```

**Using Browser:**
- Open: `http://127.0.0.1:8000/docs`
- Should see FastAPI interactive docs
- Try the `/health` endpoint - should return `{"status": "healthy"}`

---

### Step 3: Start Frontend and Check Console

**Terminal 3: Start Frontend**
```bash
cd frontend
npm run dev
```

**Expected Output:**
```
  ▲ Next.js 15.x.x
  - Local:        http://localhost:3000
  - Ready in 2.5s
```

**Open Browser:**
1. Navigate to: `http://localhost:3000`
2. Open Developer Tools (F12)
3. Go to Console tab
4. Create a new case
5. Upload a file
6. Click "View Summary"

**Expected Console Output:**
```
[EvidenceSummary] Fetching from URL: http://127.0.0.1:8000/api/cases/abc123/summary
[EvidenceSummary] Case ID: abc123
[EvidenceSummary] Starting fetch...
[EvidenceSummary] Response status: 200
[EvidenceSummary] Response OK? true
[EvidenceSummary] Received data: { case_id: "abc123", total_files: 3, summaries: [...] }
```

---

## 🐛 Common Issues & Solutions

### Issue 1: "Failed to fetch" in Browser Console

**Symptoms:**
```
[EvidenceSummary] Error fetching summary: TypeError: Failed to fetch
```

**Causes & Solutions:**

1. **Backend not running**
   ```bash
   # Check if backend is running
   Get-Process | Where-Object {$_.ProcessName -like "*uvicorn*"}
   
   # If not running, start it
   cd backend
   .\venv\Scripts\Activate.ps1
   uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```

2. **CORS issue**
   - Should be fixed now
   - Verify `backend/app/main.py` has CORS configured
   - Check backend terminal for CORS errors

3. **Wrong URL**
   - Check console: Should show `http://127.0.0.1:8000/api/cases/.../summary`
   - NOT `http://localhost:8000` (use 127.0.0.1)

---

### Issue 2: HTTP 404 Not Found

**Symptoms:**
```
[EvidenceSummary] Response status: 404
[EvidenceSummary] Response OK? false
```

**Causes & Solutions:**

1. **Case doesn't exist**
   - Check the case ID in the URL
   - Verify case exists: `http://127.0.0.1:8000/api/cases`

2. **Endpoint not registered**
   ```bash
   # Check if endpoint exists
   curl http://127.0.0.1:8000/docs
   # Look for GET /api/cases/{case_id}/summary
   ```

---

### Issue 3: HTTP 500 Internal Server Error

**Symptoms:**
```
[EvidenceSummary] Response status: 500
```

**Solution:**
Check backend terminal for error traceback. Common causes:
- Database not initialized: `alembic upgrade head`
- Missing dependencies: `pip install -r requirements.txt`
- File permissions issue in `storage/evidence/parsed/`

---

### Issue 4: Empty Summary (No Files)

**Symptoms:**
```json
{
  "case_id": "abc123",
  "total_files": 0,
  "summaries": []
}
```

**Causes & Solutions:**

1. **No evidence uploaded yet**
   - Upload test files from `backend/test-evidence/`

2. **Files not processed yet**
   - Wait 10-30 seconds for Celery to process
   - Check if Celery worker is running

3. **Summary files not generated**
   - Check `backend/storage/evidence/parsed/` for `*_summary.json` files
   - If missing, Celery worker might not be running

---

### Issue 5: Celery Not Processing

**Symptoms:**
- Files uploaded but analysis_status stays "analyzing"
- No summary files in `storage/evidence/parsed/`

**Solution:**
```bash
# Terminal 2: Start Celery worker
cd backend
.\venv\Scripts\Activate.ps1
celery -A app.worker.celery_app worker --loglevel=info --pool=solo
```

**Expected Output:**
```
[2024-01-15 10:30:45,000: INFO/MainProcess] Connected to redis://localhost:6379/0
[2024-01-15 10:30:45,000: INFO/MainProcess] mingle: all alone
```

**If Celery fails:**
- Ensure Redis is running: `docker-compose ps redis` or `redis-cli ping`
- Check Redis connection in `.env` file

---

## 📊 Expected Browser Console Output (Full Success)

When everything works correctly, you should see:

```javascript
// When navigating to Evidence Summary page
[EvidenceSummary] Fetching from URL: http://127.0.0.1:8000/api/cases/550e8400-e29b-41d4-a716-446655440000/summary
[EvidenceSummary] Case ID: 550e8400-e29b-41d4-a716-446655440000
[EvidenceSummary] Starting fetch...
[EvidenceSummary] Response status: 200
[EvidenceSummary] Response OK? true
[EvidenceSummary] Received data: 
{
  "case_id": "550e8400-e29b-41d4-a716-446655440000",
  "total_files": 3,
  "summaries": [
    {
      "evidence_id": "abc-123",
      "file_name": "suspicious.txt",
      "original_filename": "suspicious.txt",
      "uploaded_at": "2024-01-15T10:30:00Z",
      "analysis_status": "completed",
      "suspicious_text_found": [
        "exploit kit ready",
        "ransomware payload",
        "zero-day vulnerability"
      ],
      "ip_addresses_found": [
        "192.168.1.100",
        "10.0.0.1",
        "203.0.113.42"
      ],
      "locations_found": [
        {
          "type": "coordinate",
          "latitude": 37.7749,
          "longitude": -122.4194,
          "source": "text_extraction"
        }
      ],
      "threat_score": 0.87,
      "threat_level": "high"
    }
  ]
}
```

---

## ✅ Success Checklist

Before reporting issues, verify:

- [ ] Backend running on `http://127.0.0.1:8000`
- [ ] Can access `http://127.0.0.1:8000/docs` in browser
- [ ] Health endpoint returns: `{"status": "healthy"}`
- [ ] Test script passes: `python backend/tests/test_api_endpoint.py`
- [ ] Frontend running on `http://localhost:3000`
- [ ] Browser console shows debug logs starting with `[EvidenceSummary]`
- [ ] No CORS errors in browser console
- [ ] Response status is 200 (not 404, 500, or network error)
- [ ] Test evidence files exist in `backend/test-evidence/`
- [ ] Celery worker running (if testing file processing)
- [ ] Redis running (if using Celery)

---

## 🔧 Quick Commands Reference

```bash
# Generate test evidence
cd backend
.\venv\Scripts\Activate.ps1
python tests/create_test_data.py

# Test backend API
python tests/test_api_endpoint.py

# Start backend
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# Start Celery
celery -A app.worker.celery_app worker --loglevel=info --pool=solo

# Start frontend
cd frontend
npm run dev

# Test backend health (PowerShell)
Invoke-WebRequest -Uri "http://127.0.0.1:8000/health"

# Check if services are running
docker-compose ps  # For PostgreSQL, Redis, Neo4j
Get-Process | Where-Object {$_.ProcessName -like "*uvicorn*"}  # Backend
Get-Process | Where-Object {$_.ProcessName -like "*node*"}     # Frontend
```

---

## 📞 Still Having Issues?

If none of the above solutions work:

1. **Check all three services are running:**
   - Backend: `http://127.0.0.1:8000/docs`
   - Frontend: `http://localhost:3000`
   - Database: `docker-compose ps` (should show "healthy")

2. **Check browser console for exact error message**
   - Copy the full error from Console tab
   - Look for red error messages

3. **Check backend terminal for errors**
   - Look for Python tracebacks
   - Check for database connection errors

4. **Restart everything:**
   ```bash
   # Stop all
   docker-compose down
   # Kill backend/frontend if running
   
   # Start fresh
   docker-compose up -d
   cd backend && uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   cd frontend && npm run dev
   ```

5. **Review log files:**
   - Backend logs in terminal
   - Browser console (F12)
   - Docker logs: `docker-compose logs`

---

## 🎯 Next Steps After Debugging

Once everything is working:

1. **Upload Test Evidence**
   - Use files from `backend/test-evidence/`
   - Upload `evidence-bundle.zip` or individual files

2. **Verify Summary Display**
   - Should see file cards with threat badges
   - Red badges for high threat
   - Yellow badges for medium threat
   - Green/no badge for clean files

3. **Continue Development**
   - Implement Neo4j Knowledge Graph (Module 3)
   - Complete remaining 3 AI agents
   - Add export reports feature

---

**Last Updated:** 2024-01-15  
**Status:** Debugging tools ready, all fixes applied

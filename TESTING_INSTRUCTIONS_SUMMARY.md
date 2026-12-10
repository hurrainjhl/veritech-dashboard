# VERITECH Evidence Summary - Testing Instructions

## 🎯 What Was Implemented

### Backend
- **New API Endpoint**: `GET /api/cases/{case_id}/summary`
- **Purpose**: Aggregates all summary JSON files for a case
- **Returns**: List of evidence summaries with suspicious findings

### Frontend
- **New Page**: `EvidenceSummary.tsx`
- **Route**: `/cases/{case_id}/summary`
- **Features**:
  - Clean data table/card view
  - File name display
  - Suspicious text snippets
  - Extracted IP addresses
  - GPS locations and coordinates
  - Red/yellow badges for suspicious files
  - Threat level indicators

---

## 🚀 Step 1: Fix Environment (COMPLETED)

✅ Deleted all duplicate venv folders  
✅ Created fresh `backend/venv`  
✅ Ready for clean installation

---

## 🧪 Step 2: Testing Instructions

### Prerequisites

Before testing, ensure you have:
1. Python 3.10+ installed
2. Node.js 18+ installed
3. Redis running (optional for Celery)

### Installation

#### Backend Setup

```bash
# Navigate to backend
cd e:\veritech-dashboard\backend

# Activate virtual environment
.\venv\Scripts\Activate.ps1

# Install dependencies (if not already done)
pip install -r requirements.txt

# Verify installation
python -m pip list
```

#### Frontend Setup

```bash
# Navigate to frontend
cd e:\veritech-dashboard\frontend

# Install dependencies (if needed)
npm install
```

---

## 🎬 Step 3: Start Services

Open **3 separate terminals**:

### Terminal 1: Backend API

```bash
cd e:\veritech-dashboard\backend
.\venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**Expected Output**:
```
INFO:     Uvicorn running on http://127.0.0.1:8000
INFO:     Application startup complete.
```

**Check**: Open http://127.0.0.1:8000/docs to see Swagger UI

### Terminal 2: Celery Worker (Optional for processing)

```bash
cd e:\veritech-dashboard\backend
.\venv\Scripts\Activate.ps1
celery -A app.worker.celery_app worker --loglevel=info --pool=solo
```

**Expected Output**:
```
[tasks]
  . app.worker.tasks.process_evidence
  
celery@hostname ready.
```

### Terminal 3: Frontend

```bash
cd e:\veritech-dashboard\frontend
npm run dev
```

**Expected Output**:
```
  ➜  Local:   http://localhost:3000/
  ➜  Network: use --host to expose
```

---

## 📋 Step 4: Test the Summary Feature

### Method 1: Using Swagger UI (Backend Only)

#### 4.1 Create a Test Case

1. Open http://127.0.0.1:8000/docs
2. Find `POST /api/cases`
3. Click "Try it out"
4. Enter:
```json
{
  "case_name": "Summary Test Case",
  "investigator": "Test Engineer",
  "case_type": "Digital Forensics",
  "status": "Active",
  "description": "Testing evidence summary feature"
}
```
5. Click "Execute"
6. **Copy the `id` from the response** (you'll need this)

#### 4.2 Upload Evidence

1. Find `POST /api/cases/{case_id}/evidence`
2. Enter your `case_id` from step 4.1
3. Click "Try it out"
4. Upload a test file (create one):

**Create test file** (save as `suspicious_log.txt`):
```
2024-01-15 10:30:45 - User login from 192.168.1.100
2024-01-15 10:35:12 - Threat detected: ransomware attack
2024-01-15 10:40:33 - Unauthorized access from 10.0.0.50
Contact: hacker@example.com
Bitcoin wallet: 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa
```

5. Select the file and click "Execute"
6. **Copy the `task_id`** from the response

#### 4.3 Wait for Processing

If Celery is running, it will process the file automatically. Wait ~10-30 seconds.

**Check Celery logs** for:
```
[Parser Pipeline] File: suspicious_log.txt
[Parser Pipeline] Category: text, MIME: text/plain
[EntityAgent] Extracted X entities
[CommunicationAgent] Threat score: 0.XXX, Level: high
```

#### 4.4 Test Summary Endpoint

1. Find `GET /api/cases/{case_id}/summary`
2. Enter your `case_id`
3. Click "Execute"

**Expected Response**:
```json
{
  "case_id": "your-case-id",
  "total_files": 1,
  "summaries": [
    {
      "evidence_id": "evidence-uuid",
      "file_name": "suspicious_log.txt",
      "original_filename": "suspicious_log.txt",
      "suspicious_text_found": [
        "Threat detected: ransomware attack",
        "Unauthorized access from 10.0.0.50"
      ],
      "ip_addresses_found": [
        "192.168.1.100",
        "10.0.0.50"
      ],
      "locations_found": [],
      "threat_score": 0.72,
      "threat_level": "high",
      "entities_found": {
        "emails": ["hacker@example.com"],
        "ips": ["192.168.1.100", "10.0.0.50"],
        "crypto_wallets": [...]
      }
    }
  ]
}
```

---

### Method 2: Using Frontend (Complete Workflow)

#### 2.1 Open Frontend

1. Open http://localhost:3000
2. Login (or it will auto-login)
3. You should see the **Dashboard**

#### 2.2 Create a Case

1. Click "Cases" in the sidebar
2. Click "Create New Case"
3. Enter:
   - **Case Name**: "Frontend Summary Test"
   - **Investigator**: Your name
   - **Case Type**: "Cybercrime"
4. Click "Create Case"

#### 2.3 Upload Evidence

1. Click on your newly created case
2. Click "Evidence" or the case will redirect to evidence upload
3. **Drag and drop** the `suspicious_log.txt` file OR click "Browse files"
4. Upload the file
5. Wait for processing (you'll see "Hashing..." then "Parsing...")

#### 2.4 View Summary

1. Click the **"View Summary"** button (top right, gold button)
2. You should be redirected to `/cases/{case_id}/summary`

**What You Should See**:

📁 **Evidence Summary** page with:

**Card for "suspicious_log.txt"**:
- **Top right**: Red badge saying "Suspicious" (because threats were found)
- **Threat Level**: "HIGH" or "CRITICAL" (in red/orange)

**Three columns**:

1. **Suspicious Text** (red):
   ```
   Threat detected: ransomware attack
   Unauthorized access from 10.0.0.50
   ```

2. **IP Addresses** (blue):
   ```
   192.168.1.100
   10.0.0.50
   ```

3. **Locations** (green):
   ```
   (empty - no GPS data in text file)
   ```

**Additional Findings** (bottom):
- Emails: 1
- Phones: 0
- Crypto Wallets: 1
- URLs: 0

---

## 🎨 Visual Guide - What It Looks Like

### Summary Page Layout

```
┌────────────────────────────────────────────────────────────┐
│ ← Evidence Summary                           [Refresh]     │
│ Analysis results from 1 evidence file                      │
├────────────────────────────────────────────────────────────┤
│                                                            │
│ 📄 suspicious_log.txt              [🔴 Suspicious]        │
│ 📅 Jan 15, 2024 10:30 AM  |  Analyzed    Threat: HIGH    │
│                                                            │
│ ┌──────────────┬──────────────┬──────────────┐           │
│ │ 🚨 Suspicious│ 📡 IP Addresses│ 📍 Locations│           │
│ │   Text       │               │              │           │
│ ├──────────────┼──────────────┼──────────────┤           │
│ │ Threat       │ 192.168.1.100│ No locations │           │
│ │ detected:    │ 10.0.0.50    │ found        │           │
│ │ ransomware   │              │              │           │
│ └──────────────┴──────────────┴──────────────┘           │
│                                                            │
│ Additional Findings:                                       │
│ Emails: 1 | Crypto Wallets: 1                            │
└────────────────────────────────────────────────────────────┘
```

### Badge Color Logic

| Condition | Badge | Color |
|-----------|-------|-------|
| Suspicious text OR threat score > 0.5 | **Suspicious** | 🔴 Red |
| IP addresses found | **Review** | 🟡 Yellow |
| Nothing found | **Clean** | 🟢 Green |

---

## 🧪 Test Cases

### Test Case 1: Suspicious File

**File**: `threat.txt`
```
Attack planned for 192.168.1.1
Bring weapons and ransomware
Contact: evil@hacker.com
```

**Expected**:
- Badge: 🔴 **Suspicious**
- Threat Level: **HIGH** or **CRITICAL**
- Suspicious Text: "Attack planned", "weapons", "ransomware"
- IPs: 192.168.1.1
- Emails: evil@hacker.com

---

### Test Case 2: Normal Log File

**File**: `normal.txt`
```
2024-01-15 10:00:00 - System started
2024-01-15 10:05:00 - User logged in
2024-01-15 10:10:00 - File accessed
```

**Expected**:
- Badge: 🟢 **Clean**
- Threat Level: **LOW** or **NONE**
- Suspicious Text: (empty)
- IPs: (empty)
- Timeline events: 3

---

### Test Case 3: Image with GPS

**File**: `photo.jpg` (with EXIF GPS data)

**Expected**:
- Badge: 🟢 **Clean** or 🟡 **Review**
- Locations: Shows GPS coordinates
- Map pin icon visible

---

### Test Case 4: ZIP Archive

**File**: `evidence.zip` containing multiple files

**Expected**:
- Shows "Archive: X files"
- Badge based on combined analysis
- All findings from all files combined

---

## 🔍 Troubleshooting

### Issue 1: "No Evidence Files Yet"

**Cause**: No files uploaded yet  
**Fix**: Upload evidence files first

### Issue 2: "Analysis not yet complete"

**Cause**: Celery worker not running OR file still processing  
**Fix**: 
1. Check if Celery worker is running
2. Wait 10-30 seconds for processing
3. Click "Refresh" button

### Issue 3: Backend API Error

**Cause**: Backend not running  
**Fix**: Start backend with `uvicorn app.main:app --reload`

### Issue 4: Frontend Not Connecting

**Cause**: Backend URL incorrect  
**Fix**: Verify backend is at http://127.0.0.1:8000

### Issue 5: Empty Summary Data

**Cause**: Summary JSON files not created yet  
**Fix**: 
1. Check `backend/storage/evidence/parsed/` directory
2. Verify `{evidence_id}_summary.json` files exist
3. Re-run processing if needed

---

## 📊 Expected Data Flow

```
1. Upload File
      ↓
2. Backend saves to storage/evidence/
      ↓
3. Celery processes file
      ↓
4. Parsers extract data
      ↓
5. AI agents analyze
      ↓
6. Summary JSON created in storage/evidence/parsed/
      ↓
7. Frontend fetches /api/cases/{id}/summary
      ↓
8. Summary page displays findings
```

---

## ✅ Success Criteria

After testing, you should be able to:

1. ✅ Upload evidence files via frontend
2. ✅ See files appear in evidence list
3. ✅ Click "View Summary" button
4. ✅ See summary page with findings
5. ✅ See suspicious text highlighted in red
6. ✅ See IP addresses listed
7. ✅ See locations (if GPS data present)
8. ✅ See correct threat badges (Suspicious/Review/Clean)
9. ✅ See threat level indicator
10. ✅ See additional findings count

---

## 📸 Screenshots to Take

For documentation, capture:

1. Evidence upload page with "View Summary" button
2. Summary page with suspicious file (red badge)
3. Summary page with clean file (green badge)
4. Threat level indicator (HIGH in red)
5. IP addresses section
6. Locations section with GPS data

---

## 🚀 Quick Test Script

```bash
# Terminal 1 - Backend
cd e:\veritech-dashboard\backend
.\venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# Terminal 2 - Celery (optional)
cd e:\veritech-dashboard\backend
.\venv\Scripts\Activate.ps1
celery -A app.worker.celery_app worker --loglevel=info --pool=solo

# Terminal 3 - Frontend
cd e:\veritech-dashboard\frontend
npm run dev

# Then:
# 1. Open http://localhost:3000
# 2. Create case
# 3. Upload suspicious_log.txt
# 4. Click "View Summary"
# 5. Verify findings displayed
```

---

## 📋 Checklist

Before reporting success:

- [ ] Backend API running on http://127.0.0.1:8000
- [ ] Frontend running on http://localhost:3000
- [ ] Can create a case
- [ ] Can upload evidence
- [ ] "View Summary" button visible
- [ ] Summary page loads
- [ ] Suspicious text displayed
- [ ] IP addresses displayed
- [ ] Badges show correct colors
- [ ] Threat level indicator visible
- [ ] Additional findings count accurate

---

**Testing Date**: December 9, 2026  
**Feature**: Evidence Summary UI  
**Status**: Ready for Testing

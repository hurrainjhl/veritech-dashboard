# VERITECH - Quick Start Guide

## 🚀 Two Ways to Run VERITECH

### Option 1: Docker Compose (Recommended - Fastest)
### Option 2: Manual Setup (More Control)

---

## 🐳 Option 1: Docker Compose Setup (5 Minutes)

### Prerequisites
- Docker Desktop installed and running
- Git Bash or PowerShell

### Steps

#### 1. Start Infrastructure Services

```bash
# Start PostgreSQL, Redis, and Neo4j in containers
docker-compose up -d

# Wait for services to be healthy (30 seconds)
docker-compose ps

# Expected output:
# NAME                 STATUS              PORTS
# veritech-postgres    Up (healthy)        0.0.0.0:5432->5432/tcp
# veritech-redis       Up (healthy)        0.0.0.0:6379->6379/tcp
# veritech-neo4j       Up (healthy)        0.0.0.0:7474->7474/tcp, 0.0.0.0:7687->7687/tcp
```

#### 2. Initialize Database Schema

```powershell
cd backend
.\venv\Scripts\Activate.ps1
alembic upgrade head
```

Expected output:
```
INFO  [alembic.runtime.migration] Running upgrade -> xxxxx, Initial schema
```

#### 3. Start Backend API

**Terminal 1: FastAPI Server**
```powershell
cd backend
.\venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Expected output:
```
INFO:     Uvicorn running on http://127.0.0.1:8000 (Press CTRL+C to quit)
INFO:     Started reloader process
```

#### 4. Start Celery Worker

**Terminal 2: Celery Task Queue**
```powershell
cd backend
.\venv\Scripts\Activate.ps1
celery -A app.worker.celery_app worker --loglevel=info --pool=solo
```

Expected output:
```
[2024-01-15 10:30:45,000: INFO/MainProcess] Connected to redis://localhost:6379/0
[2024-01-15 10:30:45,000: INFO/MainProcess] mingle: all alone
```

#### 5. Start Frontend

**Terminal 3: Next.js Development Server**
```powershell
cd frontend
npm run dev
```

Expected output:
```
  ▲ Next.js 15.x.x
  - Local:        http://localhost:3000
  - Network:      http://192.168.x.x:3000
```

#### 6. Access Application

Open browser: **http://localhost:3000**

---

## 🔧 Option 2: Manual Setup (1-2 Hours)

### Prerequisites
- PostgreSQL 16+ installed and running
- Redis 7+ installed and running
- Neo4j 5+ installed and running (optional)
- Python 3.10+
- Node.js 18+

### 1. Install and Configure PostgreSQL

#### Windows (via Chocolatey)
```powershell
choco install postgresql --version=16.0
```

#### Manual Installation
1. Download PostgreSQL 16 from https://www.postgresql.org/download/windows/
2. Install with default settings
3. Remember the postgres password

#### Create Database
```powershell
# Using psql
psql -U postgres
```

```sql
CREATE USER veritech WITH PASSWORD 'veritech_secret';
CREATE DATABASE veritech_db OWNER veritech;
GRANT ALL PRIVILEGES ON DATABASE veritech_db TO veritech;
\q
```

### 2. Install and Configure Redis

#### Windows (via Chocolatey)
```powershell
choco install redis-64
```

#### Or download from:
https://github.com/microsoftarchive/redis/releases

#### Start Redis
```powershell
redis-server
```

### 3. Install and Configure Neo4j (Optional)

#### Download Neo4j Community Edition
https://neo4j.com/download/

#### Configure
```powershell
# Edit neo4j.conf
# Set initial password: veritech_graph_secret
```

#### Start Neo4j
```powershell
neo4j console
```

### 4. Continue with Steps 2-6 from Option 1 Above

---

## 🧪 Testing the System

### Test 1: Create a Case

1. Navigate to **http://localhost:3000**
2. Click **"New Case"**
3. Fill in:
   - Case Name: "Test Investigation"
   - Investigator: "Your Name"
   - Case Type: "Digital Forensics"
4. Click **"Create"**

### Test 2: Upload Evidence

1. Click on your newly created case
2. Navigate to **"Evidence"** tab
3. Click **"Upload Evidence"**
4. Upload a test file:
   - Text file (.txt)
   - Email file (.eml)
   - Image with GPS (.jpg)
   - ZIP archive containing multiple files

### Test 3: View Analysis Results

1. Wait for processing (watch Celery logs)
2. Click **"View Summary"** button
3. Verify you see:
   - File names
   - Suspicious text findings
   - Extracted IP addresses
   - GPS locations (if present)
   - Threat scores and badges

---

## 📁 Sample Test Files

### Create Test Evidence Files

```powershell
# Create test directory
mkdir test-evidence
cd test-evidence
```

#### 1. Suspicious Text File (suspicious.txt)
```text
Meeting at 192.168.1.100 to discuss the exploit.
Contact darkweb@onion.com for further instructions.
Bitcoin wallet: 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa
Access password: hunter2
Location: 37.7749° N, 122.4194° W
Timestamp: 2024-01-15 23:45:00
```

#### 2. Sample Email (evidence.eml)
```text
From: suspect@example.com
To: accomplice@example.com
Subject: RE: Operation Details
Date: Mon, 15 Jan 2024 10:30:00 +0000

Meet at the specified coordinates. Bring the encrypted drive.
IP: 10.0.0.1
Time: 2024-01-15 23:00:00
```

#### 3. Create a ZIP Archive
```powershell
# Compress files
Compress-Archive -Path suspicious.txt, evidence.eml -DestinationPath evidence-bundle.zip
```

---

## 🔍 Expected Results

### After Upload and Processing:

**Summary View Should Show:**

| File Name | Suspicious | IPs Found | Locations | Threat Level |
|-----------|------------|-----------|-----------|--------------|
| suspicious.txt | 🔴 "exploit", "password" | 192.168.1.100 | 37.7749°N, 122.4194°W | High |
| evidence.eml | 🟡 "encrypted drive" | 10.0.0.1 | - | Medium |

---

## 🛠️ Troubleshooting

### Backend won't start

**Error: `ModuleNotFoundError: No module named 'asyncpg'`**
```powershell
cd backend
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt --force-reinstall
```

**Error: `Connection refused (PostgreSQL)`**
```powershell
# Check if PostgreSQL is running
docker-compose ps postgres
# Or manually check
Get-Service postgresql-x64-16
```

### Frontend won't build

**Error: `Module not found: Can't resolve 'lucide-react'`**
```powershell
cd frontend
npm install
npm run dev
```

### Celery not processing tasks

**Error: `Cannot connect to redis://localhost:6379/0`**
```powershell
# Check Redis
docker-compose ps redis
# Or manually
redis-cli ping
```

---

## 📊 Verifying Services

### Quick Health Check

```powershell
# Check PostgreSQL
psql -U veritech -d veritech_db -c "SELECT version();"

# Check Redis
redis-cli ping
# Should return: PONG

# Check Neo4j (optional)
curl http://localhost:7474
# Should return HTML page

# Check Backend API
curl http://127.0.0.1:8000/api/health
# Should return: {"status": "ok"}

# Check Frontend
curl http://localhost:3000
# Should return HTML
```

---

## 🧹 Cleanup

### Stop Docker Services
```bash
docker-compose down

# To remove all data volumes as well:
docker-compose down -v
```

### Stop Manual Services
```powershell
# Stop PostgreSQL
net stop postgresql-x64-16

# Stop Redis (Ctrl+C in terminal)

# Stop Neo4j (Ctrl+C in terminal)
```

---

## 📚 Next Steps After Testing

Once basic testing is complete, explore:

1. **Module 3**: Neo4j knowledge graph visualization
2. **Enhanced AI Agents**: Financial, Steganography, VaultApp
3. **Advanced Features**: 
   - Case collaboration
   - Export reports (PDF/JSON)
   - Custom AI model fine-tuning
   - Automated threat intelligence feeds

---

## 🆘 Get Help

- **Documentation**: See `CURRENT_STATUS_AND_NEXT_STEPS.md`
- **Parser Tests**: Run `python backend/tests/test_parsers_standalone.py`
- **Agent Tests**: Run `python backend/tests/test_agents.py`
- **Architecture**: See `backend/IMPLEMENTATION_STATUS.md`

---

## ✅ Success Checklist

Before considering setup complete, verify:

- [ ] Docker containers all show "healthy" status
- [ ] Backend API responds at http://127.0.0.1:8000
- [ ] Frontend loads at http://localhost:3000
- [ ] Can create a new case
- [ ] Can upload evidence file
- [ ] Celery worker processes task (check logs)
- [ ] Can view evidence summary with findings
- [ ] Red/yellow badges appear for suspicious files

---

**Ready to test? Start with Option 1 (Docker Compose) for the fastest setup!** 🚀

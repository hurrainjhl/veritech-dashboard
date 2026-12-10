# VERITECH Test Evidence Files

## Overview

This directory contains sample evidence files for testing the VERITECH forensic analysis system.

## Files

### 1. `suspicious.txt` (High Threat)
**Expected Findings:**
- 🔴 Suspicious keywords: "exploit", "ransomware", "payload", "zero-day", "credential dump"
- 🔴 IP addresses: 192.168.1.100, 10.0.0.1, 203.0.113.42
- 🔴 Email: darkweb@onion.com, suspect@example.com
- 🔴 Bitcoin wallets: 2 addresses
- 🔴 GPS coordinates: San Francisco and Los Angeles
- 🔴 Phone: +1-555-0123
- 🔴 Timestamps: 3 found
- **Threat Level: HIGH**

### 2. `evidence.eml` (Medium-High Threat)
**Expected Findings:**
- 🟡 Suspicious content: "encrypted USB", "exploit code", "delete this email"
- 🟡 IP addresses: 10.0.0.1, 192.168.1.50
- 🟡 Bitcoin transaction: 1 address
- 🟡 Tor hidden service URL
- 🟡 GPS coordinates: San Francisco
- 🟡 Phone: +1-555-0199
- 🟡 Timestamps: 2 found
- **Threat Level: MEDIUM-HIGH**

### 3. `clean_document.txt` (Low/No Threat)
**Expected Findings:**
- ✅ No suspicious keywords
- ✅ No IP addresses
- ✅ No cryptocurrency wallets
- ✅ No locations
- ✅ Normal business meeting notes
- **Threat Level: LOW**

### 4. `network_logs.log` (High Threat)
**Expected Findings:**
- 🔴 Suspicious keywords: "exploit_kit", "ransomware", "malicious IP"
- 🔴 IP addresses: 6 unique IPs
- 🔴 Port scan detected
- 🔴 Multiple security alerts
- 🔴 Timestamps: 12 found
- **Threat Level: HIGH**

### 5. `evidence-bundle.zip` (Archive)
**Expected Behavior:**
- 📦 Auto-extracts all 4 files above
- 📦 Processes each file individually
- 📦 Generates 4 separate summary reports
- 📦 Aggregates findings in case summary

---

## How to Test

### Quick Test (Single File)

1. Start VERITECH backend and frontend
2. Create a new case
3. Upload `suspicious.txt`
4. Wait for processing (10-30 seconds)
5. Click "View Summary"
6. Verify findings match expectations above

### Full Test (ZIP Archive)

1. Create a new case
2. Upload `evidence-bundle.zip`
3. Wait for processing (30-60 seconds)
4. Click "View Summary"
5. Should see 4 files with individual findings:
   - 2 files with HIGH threat (red badges)
   - 1 file with MEDIUM threat (yellow badge)
   - 1 file with LOW threat (green/no badge)

---

## Expected Processing Times

| File | Size | Processing Time (CPU) | Processing Time (GPU) |
|------|------|----------------------|----------------------|
| suspicious.txt | 1.5 KB | ~5 seconds | ~2 seconds |
| evidence.eml | 950 bytes | ~3 seconds | ~1 second |
| clean_document.txt | 450 bytes | ~2 seconds | ~1 second |
| network_logs.log | 850 bytes | ~4 seconds | ~2 seconds |
| evidence-bundle.zip | 2.5 KB | ~15 seconds | ~6 seconds |

*Note: Times include parsing + AI analysis with BERT model*

---

## AI Agent Analysis Results

### Entity Agent (All Files)
- Emails: 3 unique
- IP addresses: 7 unique
- Phone numbers: 2 unique
- Crypto wallets: 3 unique
- URLs: 2 unique

### Communication Agent (Threat Analysis)
- suspicious.txt: **High threat (0.85-0.95)**
- evidence.eml: **Medium threat (0.65-0.75)**
- clean_document.txt: **Low threat (0.05-0.15)**
- network_logs.log: **High threat (0.80-0.90)**

### Timeline Agent
- Total timestamps extracted: 17
- Date range: 2024-01-10 to 2024-01-16
- Chronological ordering: ✅

### Location Agent
- GPS coordinates: 3 unique locations
- Location mentions: San Francisco, Los Angeles
- Source: Coordinate strings in text

---

## Verification Checklist

After uploading and processing, verify in the Evidence Summary view:

### suspicious.txt Summary Card
- [ ] File name displayed correctly
- [ ] 🔴 Red "High Threat" badge visible
- [ ] Suspicious text snippets shown (e.g., "exploit", "ransomware")
- [ ] At least 3 IP addresses listed
- [ ] GPS coordinates displayed with latitude/longitude
- [ ] Threat score >= 0.80

### evidence.eml Summary Card
- [ ] File name: "evidence.eml"
- [ ] 🟡 Yellow/Orange "Medium Threat" badge
- [ ] Email metadata shown (From, To, Subject)
- [ ] IP addresses: 10.0.0.1, 192.168.1.50
- [ ] Bitcoin address visible
- [ ] Threat score 0.60-0.75

### clean_document.txt Summary Card
- [ ] File name: "clean_document.txt"
- [ ] ✅ Green or no threat badge
- [ ] "No suspicious content found" message
- [ ] No IPs, no crypto wallets
- [ ] Threat score < 0.20

### network_logs.log Summary Card
- [ ] File name: "network_logs.log"
- [ ] 🔴 Red "High Threat" badge
- [ ] Multiple IP addresses (6+)
- [ ] Security alert keywords visible
- [ ] Multiple timestamps
- [ ] Threat score >= 0.75

---

## Troubleshooting

### "File processing failed"
- Check Celery worker logs
- Verify file permissions (should be read-only after upload)
- Ensure parsers are installed: `pip list | findstr "Pillow extract-msg"`

### "No summary available"
- Wait longer (processing can take 30-60 seconds)
- Check if Celery worker is running
- Look for `{evidence_id}_summary.json` in `backend/storage/evidence/parsed/`

### "Threat score is 0.0"
- BERT model may not have loaded correctly
- Check transformers installation: `pip show transformers`
- Review CommunicationAgent logs for model loading errors

---

## Advanced Testing

### Custom Evidence Files

Create your own test files with:
- IP addresses (IPv4 format: xxx.xxx.xxx.xxx)
- Email addresses (name@domain.com)
- Bitcoin wallets (alphanumeric strings starting with 1, 3, or bc1)
- Suspicious keywords: exploit, malware, hack, breach, leaked, stolen
- GPS coordinates (decimal degrees: XX.XXXX° N/S, XX.XXXX° E/W)
- Timestamps (YYYY-MM-DD HH:MM:SS format)

### Performance Testing

Upload progressively larger files:
1. 1 KB text file
2. 10 KB log file
3. 100 KB email archive
4. 1 MB large log file (may take 1-3 minutes)

Monitor Celery worker logs to track processing stages:
```
[Entity Agent] Analyzing...
[Communication Agent] Threat classification...
[Timeline Agent] Extracting timestamps...
[Location Agent] Finding coordinates...
```

---

## Expected API Response

Sample summary JSON structure:

```json
{
  "case_id": "uuid-here",
  "total_files": 4,
  "summaries": [
    {
      "evidence_id": "uuid-here",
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
      "threat_level": "high",
      "entities_found": {
        "emails": ["darkweb@onion.com", "suspect@example.com"],
        "ips": ["192.168.1.100", "10.0.0.1", "203.0.113.42"],
        "phones": ["+1-555-0123"],
        "crypto_wallets": ["1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"],
        "urls": ["https://malicious-site.onion/payload"]
      }
    }
  ]
}
```

---

## Success Criteria

✅ **All 4 files processed successfully**  
✅ **Threat levels correctly classified (2 high, 1 medium, 1 low)**  
✅ **All entities extracted (emails, IPs, wallets)**  
✅ **GPS coordinates parsed from text**  
✅ **Timestamps extracted and ordered chronologically**  
✅ **Summary cards render with correct badges**  
✅ **API endpoint returns valid JSON**  
✅ **Processing completes within expected time**  

---

**Ready to test? Upload these files and verify the AI analysis results!** 🚀

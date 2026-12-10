# VERITECH Evidence Parsers

## Overview

The Evidence Parsers module provides forensic-grade file parsing and analysis capabilities for VERITECH. All parsers follow strict security guidelines and forensic soundness principles.

## Security Principles

✅ **READ-ONLY ACCESS**: All files are opened in read-only mode (`'r'` or `'rb'`)  
✅ **NO MODIFICATION**: Original evidence is never modified  
✅ **SECURE PATHS**: Uses relative paths and environment variables from `.env`  
✅ **FILE SIZE LIMITS**: Implements limits to prevent memory exhaustion  
✅ **SANITIZATION**: All file content is treated as untrusted data  

## Parsers

### 1. FileDetector (`file_detector.py`)

**Purpose**: Detect file types using libmagic (MIME type detection)

**Features**:
- Uses `python-magic` for accurate type detection (not just extensions)
- Supports: TXT, CSV, JSON, LOG, EML, MSG, JPG, PNG, GIF, PDF, PCAP
- Categorizes files: text, email, image, pdf, network, encrypted
- Returns MIME type, extension, category, and support status

**Usage**:
```python
from app.services.parsers import FileDetector

detector = FileDetector()
result = detector.detect_file_type("storage/evidence/sample.jpg")

print(result["mime_type"])    # "image/jpeg"
print(result["category"])     # "image"
print(result["is_supported"]) # True
```

### 2. TextParser (`text_parser.py`)

**Purpose**: Parse text files (TXT, CSV, JSON, LOG)

**Features**:
- Handles multiple encodings (UTF-8, Latin-1, CP1252, ASCII)
- Extracts timestamps from log files
- Parses CSV with automatic delimiter detection
- Validates JSON with fallback to raw text
- Keyword search functionality

**Usage**:
```python
from app.services.parsers import TextParser

parser = TextParser()
result = parser.parse("storage/evidence/system.log")

print(result["line_count"])        # 1523
print(result["timestamps"][0])     # First timestamp found
print(result["encoding"])          # "utf-8"
```

### 3. EmailParser (`email_parser.py`)

**Purpose**: Parse email files (EML, MSG)

**Features**:
- Extracts sender, recipients (To, Cc, Bcc), subject, date
- Parses email body (plain text and HTML)
- Extracts attachment metadata (without saving files)
- Preserves full email headers for forensic analysis
- Supports `.eml` (standard) and `.msg` (Outlook) formats

**Dependencies**:
- `.eml`: Python stdlib `email` library
- `.msg`: `extract-msg` library (optional)

**Usage**:
```python
from app.services.parsers import EmailParser

parser = EmailParser()
result = parser.parse("storage/evidence/evidence.eml")

print(result["sender"]["email"])           # "suspect@example.com"
print(result["subject"])                   # "Meeting details"
print(result["recipients"]["to"][0])       # First recipient
print(result["attachment_count"])          # 2
print(result["attachments"][0]["filename"]) # "document.pdf"
```

### 4. ImageParser (`image_parser.py`)

**Purpose**: Extract EXIF metadata from images (JPG, PNG, GIF)

**Features**:
- Extracts EXIF metadata (camera, settings, software)
- Parses GPS coordinates (latitude, longitude, altitude)
- Extracts timestamps (DateTimeOriginal, DateTimeDigitized)
- Detects camera make/model
- Basic steganography indicator detection

**Usage**:
```python
from app.services.parsers import ImageParser

parser = ImageParser()
result = parser.parse("storage/evidence/photo.jpg")

print(result["dimensions"])              # {"width": 4032, "height": 3024}
print(result["camera"]["make"])          # "Apple"
print(result["camera"]["model"])         # "iPhone 13"
print(result["gps"]["latitude"])         # 40.712776
print(result["gps"]["longitude"])        # -74.005974
print(result["timestamps"]["datetime_original"]) # "2024:01:15 10:30:45"
```

### 5. EncryptedParser (`encrypted_parser.py`)

**Purpose**: Analyze encrypted/unknown files using Byte Frequency Distribution (BFD)

**Features**:
- Calculates Shannon entropy (0-8 bits)
- Generates byte frequency distribution (BFD)
- Predicts file type without decryption
- Detects encryption (entropy > 7.9)
- Compares files using cosine similarity
- Statistical analysis (chi-square test, mean, std dev)

**Algorithm**: Byte Frequency Distribution (BFD)
- Encrypted files have high entropy (7.9-8.0)
- Compressed files have high entropy (7.5-7.9)
- Text files have low entropy (3.0-5.5)
- Binary files have medium entropy (5.5-7.5)

**Usage**:
```python
from app.services.parsers import EncryptedParser

parser = EncryptedParser()
result = parser.parse("storage/evidence/encrypted.bin")

print(result["entropy"])                 # 7.98
print(result["is_encrypted"])            # True
print(result["predicted_type"]["type"])  # "encrypted_strong"
print(result["statistics"]["chi_square"]) # 245.3

# Compare two files
comparison = parser.compare_bfd("file1.bin", "file2.bin")
print(comparison["similarity"])          # 0.95 (very similar)
```

## File Structure

```
backend/app/services/parsers/
├── __init__.py              # Module exports
├── file_detector.py         # File type detection
├── text_parser.py           # Text file parser
├── email_parser.py          # Email parser (EML, MSG)
├── image_parser.py          # Image EXIF parser
├── encrypted_parser.py      # Encrypted file BFD analyzer
└── README.md                # This file
```

## Dependencies

Install required packages:

```bash
cd backend
pip install -r requirements.txt
```

**Core Dependencies**:
- `python-magic` - File type detection
- `python-magic-bin` - Windows support
- `Pillow` - Image processing
- `exifread` - EXIF metadata extraction
- `extract-msg` - Outlook .msg files (optional)
- `numpy` - Statistical analysis

## Testing

Run the test suite:

```bash
cd backend
python tests/test_parsers.py
```

This will:
1. Create sample evidence files
2. Test all parsers
3. Display results

## Integration with VERITECH Pipeline

These parsers are used by the **Evidence Ingestion Pipeline**:

1. **File Upload** → `FileDetector` detects type
2. **Route to Parser** → Based on category
3. **Extract Data** → Parser returns structured JSON
4. **Feed to Agents** → 8 AI agents process the data
5. **Store in Neo4j** → Knowledge graph construction

## Error Handling

All parsers return a consistent structure:

```python
{
    "success": True/False,
    "error": "Error message" (if failed),
    # ... parsed data
}
```

Always check `success` before accessing data:

```python
result = parser.parse(file_path)
if result["success"]:
    # Process data
    print(result["content"])
else:
    # Handle error
    print(f"Error: {result['error']}")
```

## Forensic Soundness

✅ **Chain of Custody**: All file operations are logged  
✅ **Read-Only**: Original evidence is never modified  
✅ **Metadata Preservation**: Timestamps and file attributes preserved  
✅ **Secure Storage**: Files stored in `storage/evidence/` (from `.env`)  
✅ **Audit Trail**: All parser operations can be tracked  

## Next Steps

After implementing the parsers (Module 1), proceed to:

- **Module 2**: The 8 AI Agents (entity, timeline, communication, etc.)
- **Module 3**: Knowledge Graph & Timeline (Neo4j integration)
- **Module 4**: Active Learning Loop (analyst feedback)
- **Module 5**: Reporting & Visualization (PDF generation)
- **Module 6**: Pipeline Integration (Celery tasks)

---

**Status**: ✅ Module 1 (Evidence Parsers) - COMPLETE

Ready for review and testing before proceeding to Module 2 (Agents).

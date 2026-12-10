"""
Integration Test: Parser Pipeline
Tests the complete upload → detect → parse → store workflow
"""

import sys
import os
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent.parent))

from app.services.parsers import FileDetector, TextParser, EmailParser, ImageParser, EncryptedParser


def test_complete_pipeline():
    """
    Test the complete evidence processing pipeline:
    1. File detection
    2. Routing to correct parser
    3. Data extraction
    4. JSON storage preparation
    """
    print("\n" + "="*70)
    print("VERITECH INTEGRATION TEST: Parser Pipeline")
    print("="*70 + "\n")
    
    # Create test files
    test_dir = Path("storage/evidence/test_integration")
    test_dir.mkdir(parents=True, exist_ok=True)
    
    # Test file 1: Log file
    log_file = test_dir / "system.log"
    with open(log_file, 'w') as f:
        f.write("2024-01-15 10:30:45 - User login: admin\n")
        f.write("2024-01-15 10:35:12 - File access: confidential.pdf\n")
        f.write("2024-01-15 10:40:33 - User logout: admin\n")
    
    # Test file 2: Email
    email_file = test_dir / "evidence.eml"
    with open(email_file, 'w') as f:
        f.write("""From: suspect@example.com
To: victim@example.com
Subject: Important Evidence
Date: Mon, 15 Jan 2024 10:30:45 +0000
Content-Type: text/plain; charset="utf-8"

This is test evidence for the VERITECH system.
It contains important information about the case.
""")
    
    # Test file 3: Random binary (simulating encrypted file)
    encrypted_file = test_dir / "encrypted.bin"
    with open(encrypted_file, 'wb') as f:
        f.write(os.urandom(10240))  # 10KB random data
    
    # Test files
    test_files = [
        (log_file, "text", TextParser),
        (email_file, "email", EmailParser),
        (encrypted_file, "encrypted", EncryptedParser),
    ]
    
    detector = FileDetector()
    all_passed = True
    
    for file_path, expected_category, expected_parser_class in test_files:
        print(f"\n{'─'*70}")
        print(f"Testing: {file_path.name}")
        print(f"{'─'*70}")
        
        # Step 1: Detect file type
        print(f"\n[1] Detecting file type...")
        file_info = detector.detect_file_type(str(file_path))
        
        detected_category = file_info.get('category')
        mime_type = file_info.get('mime_type')
        is_supported = file_info.get('is_supported')
        
        print(f"    Category: {detected_category}")
        print(f"    MIME: {mime_type}")
        print(f"    Supported: {is_supported}")
        
        if detected_category != expected_category:
            print(f"    [WARNING] Expected category '{expected_category}', got '{detected_category}'")
        
        # Step 2: Route to parser
        print(f"\n[2] Routing to parser...")
        
        if detected_category == "text":
            parser = TextParser()
            parser_name = "TextParser"
        elif detected_category == "email":
            parser = EmailParser()
            parser_name = "EmailParser"
        elif detected_category == "image":
            parser = ImageParser()
            parser_name = "ImageParser"
        else:
            parser = EncryptedParser()
            parser_name = "EncryptedParser"
        
        print(f"    Selected: {parser_name}")
        
        # Step 3: Parse file
        print(f"\n[3] Parsing file...")
        parsed_data = parser.parse(str(file_path))
        
        success = parsed_data.get('success', False)
        print(f"    Success: {success}")
        
        if success:
            # Show key extracted data
            if detected_category == "text":
                print(f"    Lines: {parsed_data.get('line_count', 0)}")
                print(f"    Timestamps: {len(parsed_data.get('timestamps', []))}")
            elif detected_category == "email":
                sender = parsed_data.get('sender', {})
                print(f"    Sender: {sender.get('email', 'N/A')}")
                print(f"    Subject: {parsed_data.get('subject', 'N/A')}")
            elif detected_category == "encrypted":
                print(f"    Entropy: {parsed_data.get('entropy', 0):.4f}")
                print(f"    Is Encrypted: {parsed_data.get('is_encrypted', False)}")
            
            print(f"    [OK] Parsing successful")
        else:
            print(f"    [ERROR] Parsing failed: {parsed_data.get('error', 'Unknown error')}")
            all_passed = False
        
        # Step 4: Simulate storage
        print(f"\n[4] Simulating JSON storage...")
        parsed_json = {
            "evidence_id": "test-uuid",
            "original_file": file_path.name,
            "file_category": detected_category,
            "parser_used": parser_name,
            "parsed_data": parsed_data,
        }
        print(f"    JSON structure prepared: {len(str(parsed_json))} bytes")
        print(f"    Ready for agents: {success}")
    
    print("\n" + "="*70)
    if all_passed:
        print("[SUCCESS] All pipeline tests passed!")
    else:
        print("[PARTIAL] Some tests failed - check output above")
    print("="*70 + "\n")
    
    print("Next steps:")
    print("  1. Start backend: uvicorn app.main:app --reload")
    print("  2. Start Celery: celery -A app.worker.celery_app worker --loglevel=info --pool=solo")
    print("  3. Test upload via Swagger UI: http://127.0.0.1:8000/docs")
    print("  4. Watch Celery logs for parser execution\n")


if __name__ == "__main__":
    test_complete_pipeline()

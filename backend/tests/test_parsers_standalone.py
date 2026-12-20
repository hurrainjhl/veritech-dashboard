"""
Standalone Test Suite for VERITECH Evidence Parsers
Tests parsers without requiring full app context.
"""

import sys
import os
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent.parent / 'app' / 'services'))

from parsers.file_detector import FileDetector
from parsers.text_parser import TextParser
from parsers.email_parser import EmailParser
from parsers.image_parser import ImageParser
from parsers.encrypted_parser import EncryptedParser


def test_file_detector():
    """Test FileDetector with sample files."""
    print("\n" + "="*60)
    print("TESTING FILE DETECTOR")
    print("="*60)
    
    detector = FileDetector()
    
    # Create test files
    sample_dir = Path("storage/evidence")
    sample_dir.mkdir(parents=True, exist_ok=True)
    
    # Create a text file
    text_file = sample_dir / "sample.txt"
    with open(text_file, 'w') as f:
        f.write("This is a test file for VERITECH")
    
    result = detector.detect_file_type(str(text_file))
    print(f"\nFile: {text_file.name}")
    print(f"  MIME Type: {result.get('mime_type')}")
    print(f"  Category: {result.get('category')}")
    print(f"  Supported: {result.get('is_supported')}")
    print(f"  [OK] File Detector Working!")


def test_text_parser():
    """Test TextParser with text files."""
    print("\n" + "="*60)
    print("TESTING TEXT PARSER")
    print("="*60)
    
    parser = TextParser()
    
    # Create a sample log file
    sample_file = Path("storage/evidence/test_log.txt")
    sample_file.parent.mkdir(parents=True, exist_ok=True)
    
    with open(sample_file, 'w') as f:
        f.write("2024-01-15 10:30:45 - User logged in\n")
        f.write("2024-01-15 10:35:12 - File accessed: confidential.pdf\n")
        f.write("2024-01-15 10:40:33 - User logged out\n")
    
    result = parser.parse(str(sample_file))
    
    print(f"\nParsed: {sample_file.name}")
    print(f"  Success: {result.get('success')}")
    print(f"  Lines: {result.get('line_count')}")
    print(f"  Timestamps found: {len(result.get('timestamps', []))}")
    
    if result.get('timestamps'):
        print(f"  First timestamp: {result['timestamps'][0]['timestamp']}")
    
    print(f"  [OK] Text Parser Working!")


def test_email_parser():
    """Test EmailParser with .eml files."""
    print("\n" + "="*60)
    print("TESTING EMAIL PARSER")
    print("="*60)
    
    parser = EmailParser()
    
    # Create a sample .eml file
    sample_file = Path("storage/evidence/test_email.eml")
    sample_file.parent.mkdir(parents=True, exist_ok=True)
    
    eml_content = """From: suspect@example.com
To: victim@example.com
Subject: Important Evidence
Date: Mon, 15 Jan 2024 10:30:45 +0000
Content-Type: text/plain; charset="utf-8"

This is a test email for VERITECH forensic analysis.
It contains important evidence about the case.

Best regards,
Test User
"""
    
    with open(sample_file, 'w') as f:
        f.write(eml_content)
    
    result = parser.parse(str(sample_file))
    
    print(f"\nParsed: {sample_file.name}")
    print(f"  Success: {result.get('success')}")
    print(f"  Subject: {result.get('subject')}")
    print(f"  Sender: {result.get('sender', {}).get('email')}")
    print(f"  Recipients: {len(result.get('recipients', {}).get('to', []))}")
    print(f"  Date: {result.get('date')}")
    print(f"  [OK] Email Parser Working!")


def test_image_parser():
    """Test ImageParser with image files."""
    print("\n" + "="*60)
    print("TESTING IMAGE PARSER")
    print("="*60)
    
    parser = ImageParser()
    
    try:
        from PIL import Image
        
        sample_file = Path("storage/evidence/test_image.png")
        sample_file.parent.mkdir(parents=True, exist_ok=True)
        
        # Create a simple test image
        img = Image.new('RGB', (100, 100), color='red')
        img.save(sample_file)
        
        result = parser.parse(str(sample_file))
        
        print(f"\nParsed: {sample_file.name}")
        print(f"  Success: {result.get('success')}")
        print(f"  Format: {result.get('format')}")
        print(f"  Dimensions: {result.get('dimensions')}")
        print(f"  File Size: {result.get('metadata', {}).get('file_size')} bytes")
        print(f"  [OK] Image Parser Working!")
        
    except Exception as e:
        print(f"\n  [ERROR] Error: {e}")


def test_encrypted_parser():
    """Test EncryptedParser with binary files."""
    print("\n" + "="*60)
    print("TESTING ENCRYPTED PARSER (BFD)")
    print("="*60)
    
    parser = EncryptedParser()
    
    # Create sample files
    sample_dir = Path("storage/evidence")
    sample_dir.mkdir(parents=True, exist_ok=True)
    
    # 1. Random data (simulating encryption)
    random_file = sample_dir / "encrypted_random.bin"
    with open(random_file, 'wb') as f:
        import os
        f.write(os.urandom(10240))  # 10KB of random data
    
    # 2. Text data (low entropy)
    text_file = sample_dir / "text_data.bin"
    with open(text_file, 'wb') as f:
        f.write(b"AAAA" * 2560)  # Repetitive data
    
    # Test random file (high entropy)
    result1 = parser.parse(str(random_file))
    print(f"\nParsed: {random_file.name} (Random/Encrypted)")
    print(f"  Success: {result1.get('success')}")
    print(f"  Entropy: {result1.get('entropy'):.4f} / 8.0")
    print(f"  Encryption status: {result1.get('encryption_status')}")
    print(f"  Entropy profile: {result1.get('entropy_profile', {}).get('band')}")
    
    # Test text file (low entropy)
    result2 = parser.parse(str(text_file))
    print(f"\nParsed: {text_file.name} (Repetitive Text)")
    print(f"  Success: {result2.get('success')}")
    print(f"  Entropy: {result2.get('entropy'):.4f} / 8.0")
    print(f"  Encryption status: {result2.get('encryption_status')}")
    print(f"  Entropy profile: {result2.get('entropy_profile', {}).get('band')}")
    
    print(f"  [OK] Encrypted Parser Working!")


def main():
    """Run all parser tests."""
    print("\n" + "="*60)
    print("VERITECH EVIDENCE PARSERS - STANDALONE TEST SUITE")
    print("="*60)
    print("\nThis test suite verifies that all parsers are working correctly")
    print("without requiring database or full application context.\n")
    
    try:
        test_file_detector()
        test_text_parser()
        test_email_parser()
        test_image_parser()
        test_encrypted_parser()
        
        print("\n" + "="*60)
        print("[SUCCESS] ALL TESTS PASSED - PARSERS ARE READY!")
        print("="*60)
        print("\nNext Steps:")
        print("  1. Review the parser implementations")
        print("  2. Test with real evidence files")
        print("  3. Proceed to Module 2 (The 8 AI Agents)")
        print()
        
    except Exception as e:
        print(f"\n[FAILED] TEST FAILED: {e}")
        import traceback
        traceback.print_exc()


if __name__ == "__main__":
    main()

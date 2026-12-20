"""
Test suite for VERITECH Evidence Parsers
Tests all parsers with sample evidence files.
"""

import sys
import os
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent.parent))

from app.services.parsers import (
    FileDetector,
    TextParser,
    EmailParser,
    ImageParser,
    EncryptedParser
)


def test_file_detector():
    """Test FileDetector with various file types."""
    print("\n" + "="*60)
    print("TESTING FILE DETECTOR")
    print("="*60)
    
    detector = FileDetector()
    
    # Test files (you can create sample files in storage/evidence)
    test_files = [
        "sample.txt",
        "sample.json",
        "sample.csv",
        "sample.jpg",
        "sample.png",
        "sample.pdf",
    ]
    
    for test_file in test_files:
        file_path = Path("storage/evidence") / test_file
        if file_path.exists():
            result = detector.detect_file_type(str(file_path))
            print(f"\nFile: {test_file}")
            print(f"  MIME Type: {result.get('mime_type')}")
            print(f"  Category: {result.get('category')}")
            print(f"  Supported: {result.get('is_supported')}")
        else:
            print(f"\nFile not found (skipping): {test_file}")


def test_text_parser():
    """Test TextParser with text files."""
    print("\n" + "="*60)
    print("TESTING TEXT PARSER")
    print("="*60)
    
    parser = TextParser()
    
    # Create a sample text file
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
        print("  First timestamp:")
        print(f"    {result['timestamps'][0]}")


def test_email_parser():
    """Test EmailParser with .eml files."""
    print("\n" + "="*60)
    print("TESTING EMAIL PARSER")
    print("="*60)
    
    parser = EmailParser()
    
    # Create a sample .eml file
    sample_file = Path("storage/evidence/test_email.eml")
    sample_file.parent.mkdir(parents=True, exist_ok=True)
    
    eml_content = """From: sender@example.com
To: recipient@example.com
Subject: Test Email for VERITECH
Date: Mon, 15 Jan 2024 10:30:45 +0000
Content-Type: text/plain; charset="utf-8"

This is a test email for VERITECH forensic analysis.
It contains important evidence.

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
    print(f"  Recipients (To): {len(result.get('recipients', {}).get('to', []))}")
    print(f"  Date: {result.get('date')}")
    
    if result.get('body'):
        body_text = result['body'].get('plain', '')
        print(f"  Body preview: {body_text[:50]}...")


def test_image_parser():
    """Test ImageParser with image files."""
    print("\n" + "="*60)
    print("TESTING IMAGE PARSER")
    print("="*60)
    
    parser = ImageParser()
    
    # For this test, you would need an actual image file
    # We'll create a simple test image using Pillow
    try:
        from PIL import Image
        
        sample_file = Path("storage/evidence/test_image.png")
        sample_file.parent.mkdir(parents=True, exist_ok=True)
        
        # Create a simple 100x100 red square
        img = Image.new('RGB', (100, 100), color='red')
        img.save(sample_file)
        
        result = parser.parse(str(sample_file))
        
        print(f"\nParsed: {sample_file.name}")
        print(f"  Success: {result.get('success')}")
        print(f"  Format: {result.get('format')}")
        print(f"  Dimensions: {result.get('dimensions')}")
        print(f"  Has EXIF: {bool(result.get('exif'))}")
        print(f"  Has GPS: {result.get('gps') is not None}")
        
    except Exception as e:
        print(f"\nCould not test ImageParser: {e}")


def test_encrypted_parser():
    """Test EncryptedParser with binary files."""
    print("\n" + "="*60)
    print("TESTING ENCRYPTED PARSER (BFD)")
    print("="*60)
    
    parser = EncryptedParser()
    
    # Create sample files with different characteristics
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
    
    # Test both files
    for test_file in [random_file, text_file]:
        result = parser.parse(str(test_file))
        
        print(f"\nParsed: {test_file.name}")
        print(f"  Success: {result.get('success')}")
        print(f"  Entropy: {result.get('entropy')}")
        print(f"  Encryption status: {result.get('encryption_status')}")
        print(f"  Entropy profile: {result.get('entropy_profile', {}).get('band')}")
        print(f"  Chi-Square: {result.get('statistics', {}).get('chi_square', 0):.2f}")
        print(f"  Is Random: {result.get('statistics', {}).get('is_random')}")


def main():
    """Run all parser tests."""
    print("\n" + "="*60)
    print("VERITECH EVIDENCE PARSERS - TEST SUITE")
    print("="*60)
    
    try:
        test_file_detector()
        test_text_parser()
        test_email_parser()
        test_image_parser()
        test_encrypted_parser()
        
        print("\n" + "="*60)
        print("ALL TESTS COMPLETED")
        print("="*60)
        
    except Exception as e:
        print(f"\nTEST FAILED: {e}")
        import traceback
        traceback.print_exc()


if __name__ == "__main__":
    main()

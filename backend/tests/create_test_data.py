"""
Test Data Generator for VERITECH
Creates realistic forensic evidence files for testing
"""

import os
import zipfile
from pathlib import Path
from datetime import datetime

def create_test_evidence_files():
    """Generate test evidence files with realistic forensic data."""
    
    # Create test-evidence directory in backend
    test_dir = Path(__file__).parent.parent / "test-evidence"
    test_dir.mkdir(exist_ok=True)
    
    print(f"[*] Creating test evidence in: {test_dir}")
    
    # 1. Suspicious Text File (High Threat)
    suspicious_content = """EVIDENCE FILE - CASE #2024-001
========================================
Date: 2024-01-15 23:45:00
Location: 37.7749° N, 122.4194° W (San Francisco, CA)

INTERCEPTED COMMUNICATION LOG:
----------------------------------------

[23:45:00] Meeting scheduled at IP address 192.168.1.100
[23:46:15] Contact darkweb@onion.com for encrypted payload
[23:47:30] Bitcoin wallet transfer: 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa
[23:48:45] Password for vault: hunter2_exploit_2024
[23:50:00] Backup server at 10.0.0.1:8080

SUSPICIOUS KEYWORDS DETECTED:
----------------------------------------
- exploit kit ready for deployment
- ransomware payload encrypted
- zero-day vulnerability confirmed
- exfiltration scheduled for midnight
- credential dump completed

NETWORK ACTIVITY:
----------------------------------------
Source IP: 192.168.1.100
Destination IP: 203.0.113.42
Port: 4444 (commonly used for remote access trojans)
Protocol: TCP

ADDITIONAL EVIDENCE:
----------------------------------------
Phone: +1-555-0123
Email: suspect@example.com
Crypto Wallet: bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh
URL: https://malicious-site.onion/payload

GPS Coordinates from device:
- 37.7749° N, 122.4194° W (Primary location)
- 34.0522° N, 118.2437° W (Secondary location - Los Angeles)

Timestamps:
2024-01-15 23:45:00
2024-01-15 23:50:30
2024-01-16 00:15:45

END OF EVIDENCE FILE
"""
    
    # 2. Network Logs (High Threat)
    network_logs = """2024-01-15 10:00:00 INFO Connection established from 192.168.1.100
2024-01-15 10:00:05 INFO User authentication successful: admin
2024-01-15 10:00:10 WARN Multiple failed login attempts detected from 203.0.113.42
2024-01-15 10:00:15 ERROR Port scan detected from 198.51.100.50 targeting ports 20-25
2024-01-15 10:00:20 CRITICAL Suspicious file download: exploit_kit.exe
2024-01-15 10:00:25 WARN Outbound connection to known malicious IP: 185.220.101.1
2024-01-15 10:00:30 INFO Data transfer: 2.5 GB to 10.0.0.1
2024-01-15 10:00:35 ERROR Firewall rule violation: Unauthorized access attempt
2024-01-15 10:00:40 CRITICAL Ransomware signature detected in network traffic
2024-01-15 10:00:45 WARN Encrypted traffic to Tor exit node: 198.98.57.207
2024-01-15 10:00:50 INFO Connection closed from 192.168.1.100
2024-01-15 10:00:55 ALERT System compromise suspected - initiating incident response
2024-01-15 10:01:00 INFO Suspicious DNS queries to malware-command.example.com
2024-01-15 10:01:05 ERROR Attempted privilege escalation detected from 172.16.0.5
2024-01-15 10:01:10 CRITICAL Data exfiltration to external IP: 93.184.216.34
"""
    
    # 3. Clean Document (Low Threat)
    clean_content = """Project Meeting Notes
====================
Date: 2024-01-10
Attendees: John, Sarah, Mike

Agenda:
1. Review Q4 performance
2. Plan Q1 initiatives
3. Budget allocation

Discussion Points:
- Sales increased by 15% this quarter
- Customer satisfaction score: 4.5/5
- New product launch scheduled for March

Action Items:
- John: Prepare budget proposal by Jan 20
- Sarah: Schedule team training session
- Mike: Update project timeline

Next Meeting: 2024-01-25 at 2:00 PM
Location: Conference Room B

Notes:
Team performed excellently this quarter. Looking forward to continued success in Q1.
All departmental goals were met or exceeded. Budget approved for Q1 expansion.
"""
    
    # Write files
    files_created = []
    
    suspicious_file = test_dir / "suspicious.txt"
    with open(suspicious_file, 'w', encoding='utf-8') as f:
        f.write(suspicious_content)
    files_created.append(suspicious_file)
    print(f"[OK] Created: {suspicious_file.name} ({len(suspicious_content)} bytes)")
    
    network_file = test_dir / "network_logs.log"
    with open(network_file, 'w', encoding='utf-8') as f:
        f.write(network_logs)
    files_created.append(network_file)
    print(f"[OK] Created: {network_file.name} ({len(network_logs)} bytes)")
    
    clean_file = test_dir / "clean.txt"
    with open(clean_file, 'w', encoding='utf-8') as f:
        f.write(clean_content)
    files_created.append(clean_file)
    print(f"[OK] Created: {clean_file.name} ({len(clean_content)} bytes)")
    
    # Create ZIP bundle
    zip_file = test_dir / "evidence-bundle.zip"
    with zipfile.ZipFile(zip_file, 'w', zipfile.ZIP_DEFLATED) as zipf:
        for file in files_created:
            zipf.write(file, arcname=file.name)
            print(f"[OK] Added to ZIP: {file.name}")
    
    print(f"\n[OK] Created ZIP bundle: {zip_file.name} ({os.path.getsize(zip_file)} bytes)")
    
    # Summary
    print("\n" + "="*60)
    print("TEST EVIDENCE FILES CREATED SUCCESSFULLY")
    print("="*60)
    print(f"\nLocation: {test_dir}")
    print(f"\nFiles:")
    print(f"  1. suspicious.txt       - High threat (IPs, exploits, crypto)")
    print(f"  2. network_logs.log     - High threat (port scans, malware)")
    print(f"  3. clean.txt            - Low threat (normal business doc)")
    print(f"  4. evidence-bundle.zip  - All 3 files combined")
    print(f"\nReady for upload testing!")
    print("="*60)
    
    return test_dir

if __name__ == "__main__":
    create_test_evidence_files()

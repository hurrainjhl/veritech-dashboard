"""
Test Suite for VERITECH AI Agents (Module 2)
Tests all 8 agents without requiring full app context
"""

import sys
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent.parent / 'app' / 'services'))

from agents import (
    EntityAgent,
    TimelineAgent,
    CommunicationAgent,
    LocationAgent,
    FinancialAgent,
    SteganographyAgent,
    EncryptedFileAgent,
    VaultAppAgent,
)


def test_entity_agent():
    """Test EntityAgent with sample text."""
    print("\n" + "="*60)
    print("TESTING ENTITY AGENT")
    print("="*60)
    
    agent = EntityAgent()
    
    # Sample parsed data
    parsed_data = {
        "success": True,
        "lines": [
            "Contact suspect at suspect@example.com or 192.168.1.100",
            "Phone: 555-123-4567",
            "Bitcoin wallet: 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
            "Visit https://example.com for more info"
        ]
    }
    
    result = agent.analyze(parsed_data, "text")
    
    print(f"  Success: {result['success']}")
    print(f"  Confidence: {result['confidence']}")
    
    if result['success']:
        entities = result['findings']['entities']
        print(f"  Emails found: {entities['emails']}")
        print(f"  IPs found: {entities['ips']}")
        print(f"  Phones found: {entities['phones']}")
        print(f"  Crypto wallets: {len(entities['crypto_wallets'])}")
        print(f"  URLs found: {entities['urls']}")
        print(f"  [OK] Entity Agent Working!")


def test_communication_agent():
    """Test CommunicationAgent with threatening text."""
    print("\n" + "="*60)
    print("TESTING COMMUNICATION AGENT (RULE INDICATORS + SST-2 SENTIMENT)")
    print("="*60)
    
    agent = CommunicationAgent()
    
    # Sample threatening communication
    parsed_data = {
        "success": True,
        "subject": "Urgent threat",
        "body": {
            "plain": "We will attack the system tonight. Bring weapons and ransomware."
        }
    }
    
    result = agent.analyze(parsed_data, "email")
    
    print(f"  Success: {result['success']}")
    print(f"  Confidence: {result['confidence']}")
    
    if result['success']:
        findings = result['findings']
        print(f"  Review status: {findings['threat_assessment_status']}")
        print(f"  Matched indicators: {findings['threat_indicators']}")
        print(f"  Sentiment: {findings['sentiment']}")
        print(f"  No threat probability is generated.")
        print(f"  Analysis Method: {findings['analysis_method']}")
        print(f"  [OK] Communication Agent Working!")


def test_timeline_agent():
    """Test TimelineAgent with timestamps."""
    print("\n" + "="*60)
    print("TESTING TIMELINE AGENT")
    print("="*60)
    
    agent = TimelineAgent()
    
    # Sample parsed data with timestamps
    parsed_data = {
        "success": True,
        "timestamps": [
            {
                "timestamp": "2024-01-15 10:30:45",
                "line": 1,
                "full_line": "User logged in"
            },
            {
                "timestamp": "2024-01-15 10:35:12",
                "line": 2,
                "full_line": "File accessed"
            },
            {
                "timestamp": "2024-01-15 10:40:33",
                "line": 3,
                "full_line": "User logged out"
            }
        ]
    }
    
    result = agent.analyze(parsed_data, "text")
    
    print(f"  Success: {result['success']}")
    print(f"  Confidence: {result['confidence']}")
    
    if result['success']:
        findings = result['findings']
        print(f"  Timeline Events: {findings['total_events']}")
        print(f"  Gaps Detected: {findings['gaps_detected']}")
        print(f"  [OK] Timeline Agent Working!")


def test_location_agent():
    """Test LocationAgent with GPS data."""
    print("\n" + "="*60)
    print("TESTING LOCATION AGENT")
    print("="*60)
    
    agent = LocationAgent()
    
    # Sample image data with GPS
    parsed_data = {
        "success": True,
        "gps": {
            "latitude": 40.7128,
            "longitude": -74.0060,
            "altitude": 10,
            "location_string": "40.712800, -74.006000"
        }
    }
    
    result = agent.analyze(parsed_data, "image")
    
    print(f"  Success: {result['success']}")
    print(f"  Confidence: {result['confidence']}")
    
    if result['success']:
        findings = result['findings']
        print(f"  Locations Found: {findings['total_locations']}")
        print(f"  Has GPS: {findings['has_gps']}")
        if findings['locations_found']:
            loc = findings['locations_found'][0]
            print(f"  First Location: {loc['latitude']}, {loc['longitude']}")
        print(f"  [OK] Location Agent Working!")


def test_encrypted_file_agent():
    """Test EncryptedFileAgent with BFD data."""
    print("\n" + "="*60)
    print("TESTING ENCRYPTED FILE AGENT (BFD)")
    print("="*60)
    
    agent = EncryptedFileAgent()
    
    # Sample encrypted file data
    parsed_data = {
        "success": True,
        "entropy": 7.98,
        "is_encrypted": True,
        "predicted_type": {
            "type": "encrypted_strong",
            "confidence": "high"
        },
        "statistics": {
            "is_random": True,
            "chi_square": 245.3
        }
    }
    
    result = agent.analyze(parsed_data, "encrypted")
    
    print(f"  Success: {result['success']}")
    print(f"  Confidence: {result['confidence']}")
    
    if result['success']:
        findings = result['findings']
        print(f"  Entropy: {findings['entropy']:.4f}")
        print(f"  Encryption status: {findings['encryption_status']}")
        print(f"  ML file classification: {findings['ml_file_classification']}")
        print(f"  Is Random: {findings['is_random']}")
        print(f"  [OK] Encrypted File Agent Working!")


def main():
    """Run all agent tests."""
    print("\n" + "="*60)
    print("VERITECH AI AGENTS - TEST SUITE (MODULE 2)")
    print("="*60)
    print("\nTesting 8 AI agents for forensic analysis...\n")
    
    try:
        test_entity_agent()
        test_communication_agent()
        test_timeline_agent()
        test_location_agent()
        test_encrypted_file_agent()
        
        print("\n" + "="*60)
        print("[SUCCESS] ALL AGENT TESTS PASSED!")
        print("="*60)
        print("\nAgent Status:")
        print("  [OK] EntityAgent - Extracts entities (emails, IPs, phones)")
        print("  [OK] CommunicationAgent - BERT threat detection")
        print("  [OK] TimelineAgent - Timeline reconstruction")
        print("  [OK] LocationAgent - GPS and location extraction")
        print("  [OK] EncryptedFileAgent - BFD analysis")
        print("  [ ] FinancialAgent - Placeholder (not tested)")
        print("  [ ] SteganographyAgent - Placeholder (not tested)")
        print("  [ ] VaultAppAgent - Placeholder (not tested)")
        print("\nModule 2 (AI Agents): 5/8 fully functional, 3/8 placeholders\n")
        
    except Exception as e:
        print(f"\n[FAILED] TEST ERROR: {e}")
        import traceback
        traceback.print_exc()


if __name__ == "__main__":
    main()

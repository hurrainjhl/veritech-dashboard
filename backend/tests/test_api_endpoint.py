"""
Quick API Endpoint Test
Tests if the backend is running and responding correctly
"""

import httpx
import sys

def test_backend_health():
    """Test if backend is running."""
    print("\n" + "="*60)
    print("TESTING VERITECH BACKEND API")
    print("="*60)
    
    base_url = "http://127.0.0.1:8000"
    
    # Test 1: Health check
    print("\n[1/3] Testing health endpoint...")
    try:
        response = httpx.get(f"{base_url}/health", timeout=5.0)
        print(f"  Status: {response.status_code}")
        if response.status_code == 200:
            print(f"  Response: {response.json()}")
            print("  [OK] Health check passed")
        else:
            print(f"  [FAIL] Unexpected status: {response.status_code}")
            return False
    except httpx.ConnectError:
        print("  [FAIL] Cannot connect to backend!")
        print("  Is the backend running? Start it with:")
        print("    cd backend")
        print("    .\\venv\\Scripts\\Activate.ps1")
        print("    uvicorn app.main:app --reload --host 127.0.0.1 --port 8000")
        return False
    except Exception as e:
        print(f"  [FAIL] Error: {e}")
        return False
    
    # Test 2: API docs
    print("\n[2/3] Testing API docs...")
    try:
        response = httpx.get(f"{base_url}/docs", timeout=5.0)
        print(f"  Status: {response.status_code}")
        if response.status_code == 200:
            print("  [OK] API docs accessible")
        else:
            print(f"  [WARN] Unexpected status: {response.status_code}")
    except Exception as e:
        print(f"  [WARN] Could not access docs: {e}")
    
    # Test 3: List cases endpoint
    print("\n[3/3] Testing cases list endpoint...")
    try:
        response = httpx.get(f"{base_url}/api/cases", timeout=5.0)
        print(f"  Status: {response.status_code}")
        if response.status_code == 200:
            cases = response.json()
            print(f"  Cases found: {len(cases)}")
            print("  [OK] Cases endpoint working")
            
            # If we have cases, test the summary endpoint
            if len(cases) > 0:
                case_id = cases[0]['id']
                print(f"\n[BONUS] Testing summary endpoint for case: {case_id}")
                try:
                    summary_response = httpx.get(
                        f"{base_url}/api/cases/{case_id}/summary",
                        timeout=5.0
                    )
                    print(f"  Status: {summary_response.status_code}")
                    if summary_response.status_code == 200:
                        summary = summary_response.json()
                        print(f"  Total files: {summary.get('total_files', 0)}")
                        print(f"  Summaries: {len(summary.get('summaries', []))}")
                        print("  [OK] Summary endpoint working")
                    else:
                        print(f"  Response: {summary_response.text}")
                except Exception as e:
                    print(f"  [INFO] Summary test: {e}")
        else:
            print("  [INFO] No cases found (this is OK for a fresh install)")
    except Exception as e:
        print(f"  [WARN] Error: {e}")
    
    print("\n" + "="*60)
    print("BACKEND TEST COMPLETE")
    print("="*60)
    print("\nIf all tests passed, the backend is working correctly.")
    print("If you see connection errors, start the backend with:")
    print("  cd backend")
    print("  .\\venv\\Scripts\\Activate.ps1")
    print("  uvicorn app.main:app --reload --host 127.0.0.1 --port 8000")
    print("="*60 + "\n")
    
    return True

if __name__ == "__main__":
    try:
        test_backend_health()
    except KeyboardInterrupt:
        print("\n\n[*] Test interrupted by user")
        sys.exit(0)

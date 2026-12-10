import os
import sys
import time
import requests
import kagglehub
from pathlib import Path

# Fix the path so it can find the 'app' module
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Ensure Kaggle API token is loaded from ~/.kaggle/access_token if present
TOKEN_PATH = os.path.expanduser("~/.kaggle/access_token")
if os.path.exists(TOKEN_PATH):
    try:
        with open(TOKEN_PATH, "rb") as f:
            raw = f.read()
        for enc in ["utf-16", "utf-8-sig", "utf-8"]:
            try:
                tok = raw.decode(enc).strip()
                if tok:
                    os.environ["KAGGLE_API_TOKEN"] = tok
                    break
            except Exception:
                continue
    except Exception as e:
        print(f"Warning reading Kaggle token: {e}")

BASE_URL = "http://127.0.0.1:8000/api"

print("Downloading/Locating Kaggle Dataset...")
DATASET_PATH = kagglehub.dataset_download("marryum333/final-trained")
dataset_files = list(Path(DATASET_PATH).rglob("own_dataset.json"))

if not dataset_files:
    cache_path = Path(os.path.expanduser("~/.cache/kagglehub/datasets/marryum333/final-trained"))
    dataset_files = list(cache_path.rglob("own_dataset.json"))

if not dataset_files:
    raise FileNotFoundError(f"own_dataset.json was not found inside {DATASET_PATH}")

REAL_DATASET_FILE = str(dataset_files[0])
print(f"Using Evidence File: {REAL_DATASET_FILE}")


def run_test():
    # 1. Create a new case
    print("1. Creating a new case...")
    case_data = {
        "case_name": "Real Dataset Test",
        "investigator": "QA Bot",
        "case_type": "Data Exfiltration",
        "status": "Open",
        "description": "Testing with a real dataset file"
    }
    response = requests.post(f"{BASE_URL}/cases", json=case_data)
    response.raise_for_status()
    case_id = response.json()["id"]
    print(f"   -> Created Case ID: {case_id}")

    # 2. Check if file exists
    if not os.path.exists(REAL_DATASET_FILE):
        print(f"❌ ERROR: File not found at {REAL_DATASET_FILE}")
        print("Please update the REAL_DATASET_FILE path in the script.")
        return

    # 3. Upload the evidence file
    print(f"2. Uploading real dataset file: {os.path.basename(REAL_DATASET_FILE)}...")
    with open(REAL_DATASET_FILE, "rb") as f:
        files = {"file": (os.path.basename(REAL_DATASET_FILE), f, "application/json")}
        response = requests.post(f"{BASE_URL}/cases/{case_id}/evidence", files=files)
        response.raise_for_status()
        task_id = response.json()["task_id"]
        print(f"   -> Upload successful. Task ID: {task_id}")

    # 4. Poll for task completion
    print("3. Waiting for Celery worker to process file...")
    status_url = f"{BASE_URL}/tasks/{task_id}/status"
    deadline = time.monotonic() + 300
    while time.monotonic() < deadline:
        time.sleep(2)  # Check every 2 seconds
        response = requests.get(status_url)
        response.raise_for_status()
        status_data = response.json()
        print(f"   -> Task Status: {status_data['status']} ({status_data['progress']}%)")
        if status_data["status"] in ["SUCCESS", "FAILURE"]:
            break
    else:
        raise TimeoutError(f"Celery task {task_id} did not finish within 300 seconds")

    if status_data["status"] == "FAILURE":
        print(f"   -> ❌ Task FAILED: {status_data.get('error') or status_data.get('result')}")
        return

    print("   -> ✅ Task Completed successfully.")

    # 5. Verify data in Neo4j
    print("\n4. Verifying data in Neo4j...")
    neo4j_check_url = f"{BASE_URL}/cases/{case_id}/graph"
    response = requests.get(neo4j_check_url)
    response.raise_for_status()
    graph_data = response.json()
    print(f"   -> Found {len(graph_data['nodes'])} nodes and {len(graph_data['edges'])} edges in the graph.")
    if len(graph_data["nodes"]) > 0:
        print("   -> ✅ Neo4j population verified.")
        print("\nNodes created:")
        for node in graph_data["nodes"]:
            print(f"      - {node['id']} ({node['type']})")
        print("\nEdges created:")
        for edge in graph_data["edges"]:
            print(f"      - {edge['source']} -[{edge['label']}]-> {edge['target']}")
    else:
        print("   -> ⚠️ Neo4j graph is empty. AI might not have extracted entities from this specific file.")

    print("\n--- Test Complete ---")


if __name__ == "__main__":
    run_test()

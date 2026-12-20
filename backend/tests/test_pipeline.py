import os
import sys
import time
import requests
from pathlib import Path

# Fix the path so it can find the 'app' module
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

BASE_URL = "http://127.0.0.1:8000/api"


def run_test():
    evidence_file = os.environ.get("VERITECH_TEST_EVIDENCE_FILE")
    if not evidence_file:
        raise RuntimeError(
            "Set VERITECH_TEST_EVIDENCE_FILE to a local evidence file before running this "
            "manual end-to-end test. The test does not download datasets."
        )
    evidence_path = Path(evidence_file).expanduser().resolve()
    if not evidence_path.is_file():
        raise FileNotFoundError(f"Evidence file does not exist: {evidence_path}")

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

    # 3. Upload the evidence file
    print(f"2. Uploading local evidence file: {evidence_path.name}...")
    with evidence_path.open("rb") as f:
        files = {"file": (evidence_path.name, f, "application/octet-stream")}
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

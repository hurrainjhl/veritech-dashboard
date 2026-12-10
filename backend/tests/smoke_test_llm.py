"""Live smoke test for an installed, local Ollama model.

Run from backend/ after Ollama is running and OLLAMA_MODEL is available locally:
    python tests/smoke_test_llm.py
"""

import json

from app.services.agents.entity_agent import EntityAgent


def main() -> None:
    evidence = {
        "success": True,
        "source_file": "sample-email.txt",
        "lines": [
            "Contact analyst@example.test from 192.0.2.10.",
            "The meeting note mentions Morgan Lee.",
        ],
    }
    result = EntityAgent().analyze(evidence, "text")
    if not result["success"]:
        raise RuntimeError(result["error"] or "Local entity analysis failed.")

    findings = result["findings"]["entities"]
    if "analyst@example.test" not in findings["emails"]:
        raise AssertionError("The local model did not return the sample email as JSON.")
    print(json.dumps(findings, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

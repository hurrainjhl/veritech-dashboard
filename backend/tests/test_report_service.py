"""Tests for reproducible technical report artifacts."""

import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from app.services.report_service import report_service


class ReportServiceTests(unittest.TestCase):
    def test_report_writes_verifiable_json_and_pdf(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            report = {
                "report_id": "cde3f8b4-1d3b-4a8d-a4e8-6f8d19f5c201",
                "report_version": 1,
                "generated_at": "2026-12-26T00:00:00+00:00",
                "case": {
                    "id": "case-123",
                    "case_name": "D-case-file",
                    "case_number": "VT-5ACBA72EF1",
                    "investigator": "Analyst",
                    "case_type": "Digital Forensics",
                    "status": "Active",
                },
                "evidence_inventory": [
                    {
                        "evidence_id": "ev-1",
                        "original_filename": "SCHARDT.002.txt",
                        "file_size_bytes": 635400000,
                        "sha256_hash": "a" * 64,
                        "validation_status": "type_mismatch",
                        "analysis_status": "type_mismatch",
                        "integrity_verification": {"status": "match"},
                    },
                    {
                        "evidence_id": "ev-2",
                        "original_filename": "SCHARDT.001",
                        "file_size_bytes": 635400000,
                        "sha256_hash": "b" * 64,
                        "validation_status": "unknown",
                        "analysis_status": "unknown",
                        "integrity_verification": {"status": "match"},
                    },
                ],
                "findings": {
                    "entities": [],
                    "timeline_events": [],
                    "summaries": [],
                    "graph": {"status": "no_evidence", "nodes": [], "edges": []},
                },
                "agent_execution": [],
                "audit_history": [],
                "analyst_notes": [],
                "examination_environment": {"application": "VERITECH"},
                "limitations": [
                    "The two supplied files are not parser-validated.",
                    "No legal admissibility determination is made.",
                ],
            }

            artifacts = report_service.generate_report_files(report, temp_dir)
            json_path = Path(artifacts["json_path"])
            pdf_path = Path(artifacts["pdf_path"])

            self.assertTrue(json_path.is_file())
            self.assertTrue(pdf_path.is_file())
            self.assertGreater(pdf_path.stat().st_size, 500)
            self.assertTrue(pdf_path.read_bytes().startswith(b"%PDF-"))

            stored_json = json_path.read_bytes()
            self.assertEqual(
                hashlib.sha256(stored_json).hexdigest(),
                artifacts["json_sha256"],
            )
            self.assertEqual(
                hashlib.sha256(pdf_path.read_bytes()).hexdigest(),
                artifacts["pdf_sha256"],
            )

            payload = json.loads(stored_json.decode("utf-8"))
            self.assertEqual(payload["case"]["case_number"], "VT-5ACBA72EF1")
            self.assertEqual(len(payload["evidence_inventory"]), 2)
            self.assertEqual(
                payload["evidence_inventory"][0]["validation_status"],
                "type_mismatch",
            )
            self.assertEqual(
                payload["evidence_inventory"][1]["validation_status"],
                "unknown",
            )


if __name__ == "__main__":
    unittest.main()

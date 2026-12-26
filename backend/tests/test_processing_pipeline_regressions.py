"""Regression tests for evidence parsing and nested structured timelines."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services.agents.timeline_agent import TimelineAgent
from app.services.parsers.text_parser import TextParser
from app.worker.tasks import _require_parsed_evidence


class ProcessingPipelineRegressionTests(unittest.TestCase):
    def test_invalid_json_is_not_reported_as_successfully_parsed(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "malformed.json"
            path.write_text('{"events": [}', encoding="utf-8")

            result = TextParser().parse(str(path))

        self.assertFalse(result["success"])
        self.assertIn("parse_error", result)

    def test_valid_json_remains_successfully_parsed(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "valid.json"
            path.write_text(
                '{"events": [{"timestamp": "2026-12-26 10:30:00"}]}',
                encoding="utf-8",
            )

            result = TextParser().parse(str(path))

        self.assertTrue(result["success"])
        self.assertEqual(result["content"]["events"][0]["timestamp"], "2026-12-26 10:30:00")

    def test_empty_archive_parse_fails_instead_of_reporting_success(self):
        with self.assertRaisesRegex(ValueError, "No evidence files could be parsed"):
            _require_parsed_evidence(
                [],
                [{"source_file": "nested/unsupported.bin", "error": "No parser is registered"}],
                1,
            )

    def test_partial_archive_parse_is_allowed_when_at_least_one_member_parsed(self):
        _require_parsed_evidence(
            [{"source_file": "events.json"}],
            [{"source_file": "unsupported.bin", "error": "No parser is registered"}],
            2,
        )

    def test_timeline_preflight_finds_timestamps_inside_nested_json(self):
        parsed = {
            "success": True,
            "content": {
                "case": {
                    "artifacts": [
                        {
                            "timestamp": "2026-12-26 10:30:00",
                            "description": "Transfer recorded",
                        }
                    ]
                }
            },
        }
        model_result = {
            "timeline_events": [
                {
                    "timestamp": "2026-12-26 10:30:00",
                    "event_type": "financial_transaction",
                    "description": "Transfer recorded",
                    "evidence_quote": "Transfer recorded",
                }
            ]
        }

        with patch(
            "app.services.agents.base_agent.llm_service.generate_json",
            return_value=model_result,
        ) as generate:
            result = TimelineAgent().analyze(parsed, "text")

        generate.assert_called_once()
        self.assertTrue(result["success"])
        self.assertEqual(result["findings"]["total_events"], 1)
        self.assertEqual(
            result["findings"]["timeline_events"][0]["timestamp"],
            "2026-12-26 10:30:00",
        )


if __name__ == "__main__":
    unittest.main()

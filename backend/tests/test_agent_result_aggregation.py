"""Regression tests for multi-file forensic agent result aggregation."""

import unittest

from app.worker.tasks import (
    _merge_agent_result_aggregates,
    _should_replace_agent_result,
)


class AgentResultAggregationTests(unittest.TestCase):
    def test_applicable_result_replaces_earlier_not_applicable_success(self):
        skipped = {
            "success": True,
            "findings": {"applicable": False, "message": "No timestamp was found."},
        }
        applicable = {
            "success": True,
            "findings": {"applicable": True, "timeline_events": [{"timestamp": "2026-12-26T10:00:00"}]},
        }

        self.assertTrue(_should_replace_agent_result(skipped, applicable))
        self.assertFalse(_should_replace_agent_result(applicable, skipped))

    def test_timeline_events_from_later_files_are_merged(self):
        event = {
            "timestamp": "2026-12-26T10:00:00",
            "event_type": "message",
            "content": "Message recorded",
            "source_file": "nested/messages.json",
        }
        agent_results = {
            "timeline": {
                "success": True,
                "findings": {
                    "applicable": False,
                    "timeline_events": [],
                    "message": "No explicit timestamp was found.",
                },
            }
        }

        _merge_agent_result_aggregates(
            agent_results,
            {"timeline": [{"source_file": "nested/messages.json", "success": True, "findings": {"timeline_events": [event]}}]},
            {"timeline_events": [event]},
        )

        findings = agent_results["timeline"]["findings"]
        self.assertEqual(findings["timeline_events"], [event])
        self.assertEqual(findings["total_events"], 1)
        self.assertTrue(findings["applicable"])
        self.assertIsNone(findings["message"])

    def test_communication_findings_include_all_file_indicators(self):
        indicators = [
            {"category": "payment_request", "evidence_quote": "send payment", "source_file": "a.txt"},
            {"category": "credential_request", "evidence_quote": "share password", "source_file": "b.txt"},
        ]
        agent_results = {"communication": {"success": True, "findings": {"threat_indicators": []}}}

        _merge_agent_result_aggregates(
            agent_results,
            {"communication": []},
            {
                "communication_indicators": indicators,
                "suspicious_text": ["send payment", "share password"],
                "communication_assessed": True,
            },
        )

        findings = agent_results["communication"]["findings"]
        self.assertEqual(findings["threat_indicators"], indicators)
        self.assertEqual(findings["suspicious_text"], ["send payment", "share password"])
        self.assertEqual(findings["keywords_found"], ["payment_request", "credential_request"])
        self.assertEqual(findings["threat_assessment_status"], "review_required")

    def test_financial_location_steganography_and_vault_results_are_aggregated(self):
        agent_results = {
            "location": {"success": True, "findings": {"locations_found": []}},
            "financial": {"success": True, "findings": {"transactions": [], "anomalies": []}},
            "steganography": {"success": True, "findings": {"indicators": [], "observations": []}},
            "vault_app": {"success": True, "findings": {"indicators": []}},
        }
        location = [{"type": "gps_exif", "source_file": "photo.jpg"}]
        transaction = {"amount": "250", "source_file": "bank.csv"}
        anomaly = {"type": "repeated_amount", "source_file": "bank.csv"}
        stego = [{"observation": "metadata indicator", "source_file": "photo.jpg"}]
        observation = [{"observation": "review required", "source_file": "photo.jpg"}]
        vault = [{"indicator": "vault reference", "source_file": "notes.txt"}]
        location_analysis = {"proximity_candidates": []}
        financial_analysis = {"alerts": [{"pattern": "repeated_amount"}]}

        _merge_agent_result_aggregates(
            agent_results,
            {"location": [], "financial": [], "steganography": [], "vault_app": []},
            {
                "agent_locations": location,
                "location_records": [{"latitude": 1.0, "longitude": 2.0}],
                "location_analysis": location_analysis,
                "financial_transactions": [transaction],
                "financial_anomalies": [anomaly],
                "financial_analysis": financial_analysis,
                "steganography_indicators": stego,
                "steganography_observations": observation,
                "vault_indicators": vault,
            },
        )

        self.assertEqual(agent_results["location"]["findings"]["locations_found"], location)
        self.assertEqual(agent_results["location"]["findings"]["case_upload_geospatial_analysis"], location_analysis)
        self.assertEqual(agent_results["financial"]["findings"]["transactions"], [transaction])
        self.assertEqual(agent_results["financial"]["findings"]["anomalies"], [anomaly])
        self.assertEqual(agent_results["financial"]["findings"]["case_upload_transaction_analysis"], financial_analysis)
        self.assertEqual(agent_results["steganography"]["findings"]["indicators"], stego)
        self.assertEqual(agent_results["steganography"]["findings"]["observations"], observation)
        self.assertEqual(agent_results["vault_app"]["findings"]["indicators"], vault)

    def test_all_per_file_results_are_retained_even_for_specialist_agents(self):
        file_results = [
            {"source_file": "one.bin", "success": True, "findings": {"entropy": 7.9}},
            {"source_file": "two.bin", "success": True, "findings": {"entropy": 7.8}},
        ]
        agent_results = {
            "encrypted_file": {"success": True, "findings": {"entropy": 7.9}},
        }

        _merge_agent_result_aggregates(
            agent_results,
            {"encrypted_file": file_results},
            {},
        )

        self.assertEqual(agent_results["encrypted_file"]["per_file_results"], file_results)
        self.assertEqual(agent_results["encrypted_file"]["files_analyzed"], 2)
        self.assertEqual(agent_results["encrypted_file"]["findings"]["entropy"], 7.9)


if __name__ == "__main__":
    unittest.main()

"""Individual diagnostic tests for all 8 registered VERITECH AI agents.

These tests verify real initialization, input validation, canonical registration,
actual local model inference where models are present (DistilBERT SST-2 and
encrypted_file_rf.pkl), and honest UNAVAILABLE/BLOCKED diagnostics where external
models or training schemas are absent. No mocked LLM output is claimed as real
inference.
"""

import unittest

from app.services.agent_registry import (
    AGENT_DEFINITIONS,
    DISPLAY_NAME_BY_KEY,
    classify_agent_execution_status,
    create_agents,
    inspect_agents_health,
)
from app.services.agents import (
    CommunicationAgent,
    EncryptedFileAgent,
    EntityAgent,
    FinancialAgent,
    LocationAgent,
    SteganographyAgent,
    TimelineAgent,
    VaultAppAgent,
)


class TestIndividualAgents(unittest.TestCase):
    def test_registry_registers_all_eight_agents_with_canonical_names(self):
        agents = create_agents()
        self.assertEqual(len(AGENT_DEFINITIONS), 8)
        self.assertEqual(len(agents), 8)
        expected_names = {
            "Entity Extraction",
            "Timeline Reconstruction",
            "Communication Analysis",
            "Location Analysis",
            "Financial Analysis",
            "Steganography Analysis",
            "Encrypted File Analysis",
            "Vault App Analysis",
        }
        self.assertEqual(set(DISPLAY_NAME_BY_KEY.values()), expected_names)

    def test_entity_agent_validation_and_live_availability(self):
        agent = EntityAgent()
        invalid = agent.analyze({}, "text")
        self.assertFalse(invalid["success"])
        self.assertEqual(invalid["error"], "Invalid input data")

        no_text = agent.analyze({"success": True, "file_type": "image"}, "image")
        self.assertFalse(no_text["success"])
        self.assertEqual(no_text["error"], "No text content to analyze")

        live = agent.analyze(
            {"success": True, "source_file": "sample.txt", "lines": ["Contact alice@example.com"]},
            "text",
        )
        if not live["success"]:
            status, detail = classify_agent_execution_status("entity", live, 1)
            self.assertEqual(status, "unavailable")
            self.assertTrue(len(detail) > 0)

    def test_timeline_agent_validation_and_live_availability(self):
        agent = TimelineAgent()
        invalid = agent.analyze({}, "text")
        self.assertFalse(invalid["success"])

        live = agent.analyze(
            {"success": True, "source_file": "log.txt", "lines": ["2025-01-01T10:00:00Z Login"]},
            "text",
        )
        if not live["success"]:
            status, _ = classify_agent_execution_status("timeline", live, 1)
            self.assertEqual(status, "unavailable")

    def test_communication_agent_handles_json_dict_content_and_reuses_distilbert(self):
        agent_a = CommunicationAgent()
        agent_b = CommunicationAgent()
        invalid = agent_a.analyze({}, "text")
        self.assertFalse(invalid["success"])

        json_payload = {
            "success": True,
            "file_type": "json",
            "content": {
                "message": "I will kill the server process unless paid or else.",
                "case_id": "TEST-JSON-01",
            },
        }
        res_a = agent_a.analyze(json_payload, "text")
        self.assertTrue(res_a["success"])
        findings = res_a["findings"]
        self.assertGreater(findings["text_analyzed_length"], 0)
        self.assertIsNone(findings["threat_score"])
        self.assertEqual(findings["threat_level"], "unassessed")
        self.assertGreaterEqual(len(findings["threat_indicators"]), 1)
        self.assertEqual(findings["sentiment_model"]["status"], "available")
        self.assertIn(findings["sentiment_model"]["label"], {"POSITIVE", "NEGATIVE"})

        # Second instance must reuse the exact same loaded DistilBERT model object.
        res_b = agent_b.analyze(
            {"success": True, "messages": ["Routine status update."]},
            "text",
        )
        self.assertTrue(res_b["success"])
        self.assertEqual(res_b["findings"]["sentiment_model"]["status"], "available")
        self.assertIs(agent_a._bert[1], agent_b._bert[1])

    def test_location_agent_validation_and_live_availability(self):
        agent = LocationAgent()
        invalid = agent.analyze({}, "image")
        self.assertFalse(invalid["success"])

        live = agent.analyze(
            {
                "success": True,
                "source_file": "photo.jpg",
                "gps": {"latitude": 37.7749, "longitude": -122.4194},
            },
            "image",
        )
        if not live["success"]:
            status, _ = classify_agent_execution_status("location", live, 1)
            self.assertEqual(status, "unavailable")

    def test_financial_agent_validation_and_live_availability(self):
        agent = FinancialAgent()
        invalid = agent.analyze({}, "text")
        self.assertFalse(invalid["success"])

        live = agent.analyze(
            {"success": True, "lines": ["Transferred $500 on 2025-02-01"]},
            "text",
        )
        if not live["success"]:
            status, _ = classify_agent_execution_status("financial", live, 1)
            self.assertEqual(status, "unavailable")

    def test_steganography_agent_skips_non_images_accurately(self):
        agent = SteganographyAgent()
        invalid = agent.analyze({}, "image")
        self.assertFalse(invalid["success"])

        skipped = agent.analyze({"success": True, "content": "plain text"}, "text")
        self.assertTrue(skipped["success"])
        self.assertFalse(skipped["findings"]["applicable"])
        status, detail = classify_agent_execution_status("steganography", skipped, 1)
        self.assertEqual(status, "ready")
        self.assertIn("Only applicable to images", detail)

    def test_encrypted_file_agent_runs_real_rf_and_surfaces_llm_error(self):
        agent = EncryptedFileAgent()
        skipped = agent.analyze({"success": True, "content": "plain text"}, "text")
        self.assertTrue(skipped["success"])
        self.assertFalse(skipped["findings"]["applicable"])
        skip_status, _ = classify_agent_execution_status("encrypted_file", skipped, 1)
        self.assertEqual(skip_status, "ready")

        byte_freq = {i: 1.0 / 256.0 for i in range(256)}
        result = agent.analyze(
            {
                "success": True,
                "entropy": 7.99,
                "byte_frequency": byte_freq,
                "statistics": {"is_random": True},
            },
            "binary",
        )
        self.assertTrue(result["success"])
        findings = result["findings"]
        self.assertIsNone(findings["is_encrypted"])
        self.assertEqual(findings["encryption_status"], "unconfirmed")
        self.assertEqual(findings["ml_file_classification"]["prediction_status"], "available")
        status, detail = classify_agent_execution_status("encrypted_file", result, 1)
        self.assertEqual(status, "completed")
        if findings.get("llm_error"):
            self.assertIn("LLM summary unavailable", detail)

    def test_vault_app_agent_reports_schema_block_honestly(self):
        agent = VaultAppAgent()
        invalid = agent.analyze({}, "text")
        self.assertFalse(invalid["success"])

        rf_status = agent._random_forest_status()
        self.assertEqual(rf_status["prediction_status"], "blocked_missing_feature_schema")
        self.assertEqual(rf_status["n_features"], 14)

        live = agent.analyze({"success": True, "lines": ["App: VaultX"]}, "text")
        if not live["success"]:
            status, _ = classify_agent_execution_status("vault_app", live, 1)
            self.assertEqual(status, "unavailable")

    def test_global_health_diagnostics_report_real_readiness(self):
        health = inspect_agents_health()
        self.assertEqual(health["counts"]["total"], 8)
        self.assertEqual(len(health["agents"]), 8)
        by_key = {item["key"]: item for item in health["agents"]}
        self.assertEqual(by_key["communication"]["status"], "ready")
        self.assertEqual(by_key["encrypted_file"]["status"], "ready")
        self.assertIn("schema-blocked", by_key["vault_app"]["assigned_model"])


if __name__ == "__main__":
    unittest.main()

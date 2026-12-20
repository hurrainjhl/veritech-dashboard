import unittest
from unittest.mock import patch

from app.services.agents.communication_agent import CommunicationAgent
from app.services.agents.encrypted_file_agent import EncryptedFileAgent
from app.services.agents.vault_app_agent import VaultAppAgent
from app.services.ml_model_service import ml_model_service


class TestMLModelIntegration(unittest.TestCase):
    def test_encrypted_model_metadata(self):
        metadata = ml_model_service.metadata("encrypted_file_rf.pkl")
        self.assertTrue(metadata["exists"])
        self.assertEqual(metadata["n_features"], 257)
        self.assertEqual(metadata["classes"], ["JPEG", "PDF", "TXT", "ZIP"])

    def test_vault_model_metadata(self):
        metadata = ml_model_service.metadata("vault_app_rf.pkl")
        self.assertTrue(metadata["exists"])
        self.assertEqual(metadata["n_features"], 14)
        self.assertEqual(metadata["classes"], ["0", "1"])

    def test_agents_report_missing_schema_without_fake_predictions(self):
        parsed = {"success": True, "entropy": 7.9, "statistics": {"is_random": True}}
        vault = VaultAppAgent()._random_forest_status()
        self.assertEqual(vault["prediction_status"], "blocked_missing_feature_schema")

    def test_encrypted_model_schema_status(self):
        status = EncryptedFileAgent()._random_forest_status()
        self.assertEqual(status["n_features"], 257)
        self.assertIn("0-255", status["required_feature_schema"])

    def test_encrypted_random_forest_inference(self):
        byte_frequency = {str(value): (1.0 / 256.0) for value in range(256)}
        parsed = {
            "success": True,
            "entropy": 8.0,
            "byte_frequency": byte_frequency,
            "statistics": {"is_random": True},
        }
        result = EncryptedFileAgent()._run_random_forest(parsed)
        self.assertIn(result["prediction_status"], {"available", "failed"})
        if result["prediction_status"] == "available":
            self.assertIn(result["prediction"], {"JPEG", "PDF", "TXT", "ZIP"})

    def test_encrypted_agent_runs_random_forest_without_ollama(self):
        byte_frequency = {str(value): (1.0 / 256.0) for value in range(256)}
        parsed = {
            "success": True,
            "entropy": 8.0,
            "byte_frequency": byte_frequency,
            "statistics": {"is_random": True},
        }
        with patch(
            "app.services.agents.base_agent.llm_service.generate_json",
            side_effect=RuntimeError("Ollama unavailable"),
        ):
            result = EncryptedFileAgent().analyze(parsed, "encrypted")
        self.assertTrue(result["success"])
        self.assertEqual(
            result["findings"]["random_forest"]["prediction_status"],
            "available",
        )

    def test_distilbert_runs_from_local_cache(self):
        result = CommunicationAgent()._run_bert("This is a serious threat")
        self.assertEqual(result["status"], "available")
        self.assertIn(result["label"], {"POSITIVE", "NEGATIVE"})
        self.assertIn(result["sentiment"], {"positive", "negative"})
        self.assertIn("not threat likelihood", result["class_score_semantics"])

    def test_communication_rules_report_review_indicators_not_threat_scores(self):
        agent = CommunicationAgent()
        with patch.object(
            agent,
            "_run_bert",
            return_value={"status": "unavailable"},
        ):
            result = agent.analyze(
                {
                    "success": True,
                    "subject": "Plan",
                    "body": {"plain": "We will attack the system tonight."},
                },
                "email",
            )

        self.assertTrue(result["success"])
        findings = result["findings"]
        self.assertIsNone(findings["threat_score"])
        self.assertEqual(findings["threat_level"], "unassessed")
        self.assertEqual(findings["threat_assessment_status"], "review_required")
        self.assertEqual(
            findings["threat_indicators"][0]["category"],
            "explicit_direct_violence_threat",
        )
        self.assertEqual(findings["sentiment_model"]["status"], "unavailable")

    def test_no_rule_match_is_not_reported_as_safe(self):
        agent = CommunicationAgent()
        with patch.object(agent, "_run_bert", return_value={"status": "unavailable"}):
            result = agent.analyze(
                {"success": True, "body": {"plain": "Hello, how are you?"}},
                "email",
            )

        self.assertEqual(
            result["findings"]["threat_assessment_status"],
            "no_configured_indicators",
        )
        self.assertIsNone(result["findings"]["threat_score"])


if __name__ == "__main__":
    unittest.main()

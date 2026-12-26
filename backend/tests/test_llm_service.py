import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

from app.core.config import settings
from app.api.routes.chat import chat_status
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
from app.services.llm_service import (
    AGENT_SYSTEM_PROMPT,
    FORENSIC_SYSTEM_PROMPT,
    LLMService,
    LLMServiceError,
    llm_service,
)
from app.services.ai_service import AIService


class LLMServiceTests(unittest.TestCase):
    def test_transformers_lora_provider_routes_sync_generation(self):
        service = LLMService()
        with (
            patch.object(settings, "LLM_PROVIDER", "transformers_lora"),
            patch.object(
                service,
                "_generate_transformers_text",
                return_value='{"ok": true}',
            ) as generate,
        ):
            result = service.generate_text("analyze", json_mode=True)

        self.assertEqual(result, '{"ok": true}')
        generate.assert_called_once_with("analyze", None, None, True)

    def test_transformers_lora_reports_missing_base_weights_explicitly(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            adapter_directory = Path(temporary_directory) / "adapter"
            adapter_directory.mkdir()
            (adapter_directory / "adapter_config.json").write_text(
                json.dumps({
                    "base_model_name_or_path": "example/nonexistent-base",
                    "peft_type": "LORA",
                    "task_type": "CAUSAL_LM",
                    "r": 8,
                }),
                encoding="utf-8",
            )
            (adapter_directory / "adapter_model.safetensors").write_bytes(b"adapter")
            service = LLMService()
            with (
                patch.object(settings, "LLM_PROVIDER", "transformers_lora"),
                patch.object(settings, "LORA_ADAPTER_PATH", str(adapter_directory)),
                patch.object(settings, "BASE_MODEL_NAME", "example/nonexistent-base"),
                patch.object(settings, "LORA_LOCAL_FILES_ONLY", True),
            ):
                with self.assertRaisesRegex(LLMServiceError, "not available locally"):
                    service.generate_text("analyze")

    def test_generate_json_uses_local_ollama_and_json_mode(self):
        response = Mock()
        response.json.return_value = {
            "response": json.dumps({"emails": ["analyst@example.test"]})
        }
        client = Mock()
        client.__enter__ = Mock(return_value=client)
        client.__exit__ = Mock(return_value=False)
        client.post.return_value = response

        with (
            patch("app.services.llm_service.httpx.Client", return_value=client),
            patch.object(settings, "OLLAMA_BASE_URL", "http://127.0.0.1:11434"),
        ):
            result = LLMService().generate_json("Extract entities")

        self.assertEqual(result, {"emails": ["analyst@example.test"]})
        request = client.post.call_args
        self.assertEqual(request.args[0], "http://127.0.0.1:11434/api/generate")
        self.assertEqual(request.kwargs["json"]["format"], "json")
        self.assertEqual(request.kwargs["json"]["system"], AGENT_SYSTEM_PROMPT)

    def test_rejects_non_loopback_ollama_url(self):
        with (
            patch.object(settings, "OLLAMA_BASE_URL", "http://example.com:11434"),
            patch.object(settings, "OLLAMA_ALLOW_DOCKER_HOST", False),
        ):
            with self.assertRaises(LLMServiceError):
                LLMService()._endpoint()

    def test_docker_worker_host_requires_explicit_opt_in(self):
        with (
            patch.object(settings, "OLLAMA_BASE_URL", "http://host.docker.internal:11434"),
            patch.object(settings, "OLLAMA_ALLOW_DOCKER_HOST", False),
        ):
            with self.assertRaises(LLMServiceError):
                LLMService()._endpoint()

    def test_docker_worker_host_is_allowed_only_with_opt_in(self):
        with (
            patch.object(settings, "OLLAMA_BASE_URL", "http://host.docker.internal:11434"),
            patch.object(settings, "OLLAMA_ALLOW_DOCKER_HOST", True),
        ):
            self.assertEqual(
                LLMService()._endpoint(),
                "http://host.docker.internal:11434/api/generate",
            )

    def test_docker_worker_host_rejects_nonstandard_port(self):
        with (
            patch.object(settings, "OLLAMA_BASE_URL", "http://host.docker.internal:11435"),
            patch.object(settings, "OLLAMA_ALLOW_DOCKER_HOST", True),
        ):
            with self.assertRaises(LLMServiceError):
                LLMService()._endpoint()

    def test_rejects_invalid_json_response(self):
        with self.assertRaises(LLMServiceError):
            LLMService._parse_json("not-json")

    def test_entity_agent_discards_unquoted_model_entities(self):
        model_result = {
            "emails": ["analyst@example.test", "invented@example.test"],
            "ips": [],
            "phones": [],
            "crypto_wallets": [],
            "urls": [],
            "people": [],
        }
        parsed_data = {
            "success": True,
            "source_file": "mail.txt",
            "lines": ["Contact analyst@example.test for the report."],
        }

        with patch(
            "app.services.agents.base_agent.llm_service.generate_json",
            return_value=model_result,
        ):
            result = EntityAgent().analyze(parsed_data, "text")

        self.assertTrue(result["success"])
        self.assertEqual(
            result["findings"]["entities"]["emails"],
            ["analyst@example.test"],
        )

    def test_entity_agent_uses_selected_transformers_provider(self):
        parsed_data = {
            "success": True,
            "source_file": "mail.txt",
            "lines": ["Contact analyst@example.test for the report."],
        }
        with (
            patch.object(settings, "LLM_PROVIDER", "transformers_lora"),
            patch.object(
                llm_service,
                "_generate_transformers_text",
                return_value=json.dumps({
                    "emails": ["analyst@example.test"],
                    "ips": [],
                    "phones": [],
                    "crypto_wallets": [],
                    "urls": [],
                    "people": [],
                    "locations": [],
                }),
            ) as generate,
        ):
            result = EntityAgent().analyze(parsed_data, "text")

        self.assertTrue(result["success"], result["error"])
        self.assertEqual(
            result["findings"]["entities"]["emails"],
            ["analyst@example.test"],
        )
        generate.assert_called_once()

    def test_seven_structured_agents_use_shared_local_inference(self):
        test_cases = [
            (
                TimelineAgent(),
                {"success": True, "lines": ["2024-01-15 10:30 User logged in"]},
                "text",
                {"timeline_events": [{
                    "timestamp": "2024-01-15 10:30",
                    "event_type": "login",
                    "description": "User logged in",
                    "evidence_quote": "2024-01-15 10:30 User logged in",
                }]},
            ),
            (
                LocationAgent(),
                {"success": True, "lines": ["Meeting in London."]},
                "text",
                {"locations": [{
                    "location_name": "London",
                    "evidence_quote": "Meeting in London.",
                }]},
            ),
            (
                FinancialAgent(),
                {"success": True, "lines": ["Transfer of $20 to account 123 on 2024-01-15."]},
                "text",
                {"transactions": [], "anomalies": []},
            ),
            (
                SteganographyAgent(),
                {
                    "success": True,
                    "steganography_indicators": {
                        "has_indicators": True,
                        "indicator_count": 1,
                        "indicators": ["trailing data"],
                    },
                },
                "image",
                {
                    "assessment": "A parser indicator was recorded.",
                    "observations": [{
                        "observation": "trailing data",
                        "evidence_quote": "trailing data",
                    }],
                },
            ),
            (
                EncryptedFileAgent(),
                {"success": True, "entropy": 7.9, "statistics": {"is_random": True}},
                "encrypted",
                {"assessment": "High entropy was measured.", "evidence_quote": "7.9"},
            ),
            (
                VaultAppAgent(),
                {"success": True, "content": "Package com.example.vault found."},
                "text",
                {"indicators": [{
                    "description": "com.example.vault",
                    "evidence_quote": "com.example.vault",
                }]},
            ),
        ]

        for agent, parsed_data, category, model_result in test_cases:
            with self.subTest(agent=agent.name):
                with patch(
                    "app.services.agents.base_agent.llm_service.generate_json",
                    return_value=model_result,
                ) as generate_json:
                    result = agent.analyze(parsed_data, category)
                self.assertTrue(result["success"], result["error"])
                generate_json.assert_called_once()

    def test_communication_agent_skips_sentiment_model_for_generic_text(self):
        agent = CommunicationAgent()
        parsed_data = {
            "success": True,
            "lines": ["We will attack the system tonight."],
        }
        with patch.object(agent, "_run_bert") as run_bert:
            result = agent.analyze(parsed_data, "text")

        self.assertTrue(result["success"])
        self.assertEqual(
            result["findings"]["sentiment_model"]["status"],
            "skipped",
        )
        self.assertTrue(result["findings"]["threat_indicators"])
        run_bert.assert_not_called()

    def test_timeline_skips_llm_when_no_timestamp_is_present(self):
        with patch(
            "app.services.agents.base_agent.llm_service.generate_json"
        ) as generate_json:
            result = TimelineAgent().analyze(
                {"success": True, "lines": ["A user opened a document."]},
                "text",
            )

        self.assertTrue(result["success"])
        self.assertFalse(result["findings"]["applicable"])
        generate_json.assert_not_called()

    def test_financial_agent_skips_llm_without_transaction_indicators(self):
        with patch(
            "app.services.agents.base_agent.llm_service.generate_json"
        ) as generate_json:
            result = FinancialAgent().analyze(
                {"success": True, "lines": ["No relevant activity was recorded."]},
                "text",
            )

        self.assertTrue(result["success"])
        self.assertEqual(result["findings"]["transactions_found"], 0)
        self.assertEqual(
            result["findings"]["extraction_source"],
            "deterministic_preflight_no_signal",
        )
        generate_json.assert_not_called()

    def test_location_agent_skips_llm_without_location_signals(self):
        with patch(
            "app.services.agents.base_agent.llm_service.generate_json"
        ) as generate_json:
            result = LocationAgent().analyze(
                {"success": True, "lines": ["A user opened a document."]},
                "text",
            )

        self.assertTrue(result["success"])
        self.assertEqual(
            result["findings"]["model_extraction_status"],
            "skipped_no_explicit_location_signal",
        )
        generate_json.assert_not_called()

    def test_vault_agent_skips_llm_without_vault_indicators(self):
        with patch(
            "app.services.agents.base_agent.llm_service.generate_json"
        ) as generate_json:
            result = VaultAppAgent().analyze(
                {"success": True, "content": "Ordinary application notes."},
                "text",
            )

        self.assertTrue(result["success"])
        self.assertFalse(result["findings"]["applicable"])
        generate_json.assert_not_called()

    def test_timeline_discards_unquoted_descriptions(self):
        parsed_data = {
            "success": True,
            "lines": ["2024-01-15 10:30 User logged in"],
        }
        model_result = {
            "timeline_events": [{
                "timestamp": "2024-01-15 10:30",
                "event_type": "login",
                "description": "User logged in from Paris",
                "evidence_quote": "2024-01-15 10:30 User logged in",
            }]
        }

        with patch(
            "app.services.agents.base_agent.llm_service.generate_json",
            return_value=model_result,
        ):
            result = TimelineAgent().analyze(parsed_data, "text")

        self.assertEqual(result["findings"]["timeline_events"], [])

    def test_location_agent_preserves_zero_gps_coordinates(self):
        parsed_data = {
            "success": True,
            "gps": {"latitude": 0.0, "longitude": 0.0},
        }
        with patch(
            "app.services.agents.base_agent.llm_service.generate_json",
            return_value={"locations": []},
        ):
            result = LocationAgent().analyze(parsed_data, "image")

        gps_location = result["findings"]["locations_found"][0]
        self.assertEqual(gps_location["latitude"], 0.0)
        self.assertEqual(gps_location["longitude"], 0.0)

    def test_financial_agent_drops_transaction_without_supported_amount(self):
        parsed_data = {
            "success": True,
            "lines": ["Transfer of $20 on 2024-01-15"],
        }
        model_result = {
            "transactions": [{
                "date": "2024-01-15",
                "amount": "$2000",
                "currency": "USD",
                "account_identifier": "unseen-account",
                "description": "Transfer of $20",
                "evidence_quote": "Transfer of $20 on 2024-01-15",
            }],
            "anomalies": [],
        }

        with patch(
            "app.services.agents.base_agent.llm_service.generate_json",
            return_value=model_result,
        ):
            result = FinancialAgent().analyze(parsed_data, "text")

        self.assertTrue(result["success"])
        self.assertEqual(result["findings"]["transactions"], [])
        self.assertEqual(result["findings"]["transactions_found"], 0)
        self.assertEqual(
            result["findings"]["extraction_source"],
            "llm_with_quote_validation",
        )

    def test_relationship_ids_match_truncated_entity_ids(self):
        long_id = "entity-" + "x" * 140
        analysis = AIService()._validate_evidence_analysis(
            {
                "entities": [{
                    "id": long_id,
                    "name": "Alice",
                    "type": "person",
                    "evidence_quote": "Alice met Alice",
                }],
                "relationships": [{
                    "source": long_id,
                    "target": long_id,
                    "label": "met",
                    "evidence_quote": "Alice met Alice",
                }],
                "timeline": [],
                "summary": "",
            },
            "Alice met Alice",
        )

        self.assertEqual(
            analysis["relationships"][0]["source"],
            analysis["entities"][0]["id"],
        )


class ForensicPromptTests(unittest.IsolatedAsyncioTestCase):
    async def test_chat_status_reports_unavailable_lora_base_without_claiming_ollama(self):
        with (
            patch.object(settings, "LLM_PROVIDER", "transformers_lora"),
            patch(
                "app.api.routes.chat.llm_service.list_models",
                new=AsyncMock(side_effect=LLMServiceError("base weights missing")),
            ),
            patch(
                "app.api.routes.chat.model_status_service.lora_status",
                return_value={"error": "Base model weights are missing."},
            ),
        ):
            status = await chat_status()

        self.assertEqual(status["provider"], "transformers_lora")
        self.assertFalse(status["ollama_available"])
        self.assertFalse(status["model_available"])
        self.assertEqual(status["message"], "Base model weights are missing.")

    async def test_transformers_lora_provider_routes_async_generation_off_loop(self):
        service = LLMService()
        with (
            patch.object(settings, "LLM_PROVIDER", "transformers_lora"),
            patch.object(
                service,
                "_generate_transformers_text",
                return_value="supported answer",
            ) as generate,
        ):
            result = await service.agenerate_text("question")

        self.assertEqual(result, "supported answer")
        generate.assert_called_once_with("question", None, None, False)

    def test_chat_prompt_requires_evidence_only_answering(self):
        self.assertIn("ONLY based on the provided case evidence", FORENSIC_SYSTEM_PROMPT)
        self.assertIn("Data not found in current case files.", FORENSIC_SYSTEM_PROMPT)

    async def test_chat_uses_case_context_and_local_model(self):
        context = {
            "evidence_files": [{
                "source_file": "mail.txt",
                "summary": {"ip_addresses_found": ["192.0.2.10"]},
                "entities": {"ips": ["192.0.2.10"]},
                "timeline": [],
            }]
        }
        with patch(
            "app.services.ai_service.llm_service.agenerate_text",
            new=AsyncMock(return_value="The evidence mentions 192.0.2.10."),
        ) as generate_text:
            result = await AIService().ask_forensic_assistant(
                "Which IP is present?",
                "case-1",
                context,
            )

        self.assertEqual(result["answer"], "The evidence mentions 192.0.2.10.")
        self.assertEqual(result["sources_cited"], ["mail.txt"])
        self.assertIn("192.0.2.10", generate_text.await_args.kwargs["prompt"])
        self.assertEqual(
            generate_text.await_args.kwargs["system_prompt"],
            FORENSIC_SYSTEM_PROMPT,
        )


if __name__ == "__main__":
    unittest.main()

import json
import unittest
from unittest.mock import AsyncMock, patch

from sqlalchemy.exc import OperationalError

from app.main import health_check


class _HealthyDatabase:
    @staticmethod
    async def execute(_statement):
        return None


class _UnavailableDatabase:
    @staticmethod
    async def execute(_statement):
        raise OperationalError("SELECT 1", {}, RuntimeError("database offline"))


class HealthRouteTests(unittest.IsolatedAsyncioTestCase):
    async def test_health_reports_available_ai_and_database(self):
        with (
            patch("app.main.neo4j_service.check_connection", return_value=False),
            patch(
                "app.main.llm_service.list_models",
                new=AsyncMock(return_value=["llama3.1:8b"]),
            ),
            patch("app.main.settings.LLM_PROVIDER", "ollama"),
            patch("app.main.settings.OLLAMA_MODEL", "llama3.1:8b"),
            patch("app.main.model_status_service.lora_status", return_value={"status": "not_selected"}),
        ):
            response = await health_check(_HealthyDatabase())

        payload = json.loads(response.body)
        self.assertEqual(payload["status"], "healthy")
        self.assertEqual(payload["services"]["database"], "connected")
        self.assertEqual(payload["services"]["ai_engine"], "available")
        self.assertEqual(payload["services"]["neo4j"], "disconnected")

    async def test_health_is_degraded_when_database_or_model_is_unavailable(self):
        with (
            patch("app.main.neo4j_service.check_connection", return_value=False),
            patch(
                "app.main.llm_service.list_models",
                new=AsyncMock(return_value=[]),
            ),
            patch("app.main.settings.LLM_PROVIDER", "ollama"),
            patch("app.main.settings.OLLAMA_MODEL", "llama3.1:8b"),
            patch("app.main.model_status_service.lora_status", return_value={"status": "not_selected"}),
        ):
            response = await health_check(_UnavailableDatabase())

        payload = json.loads(response.body)
        self.assertEqual(payload["status"], "degraded")
        self.assertEqual(payload["services"]["database"], "disconnected")
        self.assertEqual(payload["services"]["ai_engine"], "model_missing")


if __name__ == "__main__":
    unittest.main()

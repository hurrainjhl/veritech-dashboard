import asyncio
import os
import unittest
from unittest.mock import AsyncMock, Mock, patch

from app.core.config import settings
from app.services.llm_service import LLMServiceError
from app.services.ollama_runtime import ensure_ollama_running


class OllamaRuntimeTests(unittest.IsolatedAsyncioTestCase):
    async def test_does_not_spawn_when_service_is_already_available(self):
        with (
            patch.object(settings, "OLLAMA_MODEL", "llama3.1:8b"),
            patch(
                "app.services.ollama_runtime.llm_service.list_models",
                new=AsyncMock(return_value=["llama3.1:8b"]),
            ),
            patch("app.services.ollama_runtime.subprocess.Popen") as popen,
        ):
            await ensure_ollama_running()

        popen.assert_not_called()

    async def test_missing_ollama_executable_leaves_startup_available_for_fallback(self):
        with (
            patch(
                "app.services.ollama_runtime.llm_service.list_models",
                new=AsyncMock(side_effect=LLMServiceError("not available")),
            ),
            patch("app.services.ollama_runtime.shutil.which", return_value=None),
            patch("app.services.ollama_runtime.subprocess.Popen") as popen,
        ):
            await ensure_ollama_running()

        popen.assert_not_called()

    async def test_starts_detached_without_ollama_cors_override(self):
        with (
            patch(
                "app.services.ollama_runtime.llm_service.list_models",
                new=AsyncMock(
                    side_effect=[
                        LLMServiceError("not available"),
                        ["llama3.1:8b"],
                        ["llama3.1:8b"],
                    ]
                ),
            ),
            patch("app.services.ollama_runtime.shutil.which", return_value="C:\\Ollama\\ollama.exe"),
            patch("app.services.ollama_runtime.subprocess.Popen") as popen,
            patch("app.services.ollama_runtime.asyncio.sleep", new=AsyncMock()),
            patch.dict(os.environ, {"OLLAMA_ORIGINS": "*"}),
        ):
            await ensure_ollama_running()

        args, kwargs = popen.call_args
        self.assertEqual(args[0], ["C:\\Ollama\\ollama.exe", "serve"])
        self.assertFalse(kwargs["shell"])
        self.assertNotIn("OLLAMA_ORIGINS", kwargs["env"])
        self.assertEqual(kwargs["env"]["OLLAMA_HOST"], "localhost:11434")

    async def test_pulls_configured_model_only_when_enabled(self):
        process = Mock(returncode=0)
        process.communicate = AsyncMock(return_value=(b"success", None))
        with (
            patch.object(settings, "OLLAMA_MODEL", "llama3.1:8b"),
            patch.object(settings, "OLLAMA_AUTO_PULL", True),
            patch.object(settings, "OLLAMA_PULL_TIMEOUT_SECONDS", 60),
            patch(
                "app.services.ollama_runtime.llm_service.list_models",
                new=AsyncMock(side_effect=[[], [], ["llama3.1:8b"]]),
            ) as list_models,
            patch(
                "app.services.ollama_runtime.shutil.which",
                return_value="C:\\Ollama\\ollama.exe",
            ),
            patch(
                "app.services.ollama_runtime.asyncio.create_subprocess_exec",
                new=AsyncMock(return_value=process),
            ) as create_process,
        ):
            await ensure_ollama_running()

        self.assertEqual(list_models.await_count, 3)
        create_process.assert_awaited_once_with(
            "C:\\Ollama\\ollama.exe",
            "pull",
            "llama3.1:8b",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )


if __name__ == "__main__":
    unittest.main()

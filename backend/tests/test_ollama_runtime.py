import os
import unittest
from unittest.mock import AsyncMock, patch

from app.services.llm_service import LLMServiceError
from app.services.ollama_runtime import ensure_ollama_running


class OllamaRuntimeTests(unittest.IsolatedAsyncioTestCase):
    async def test_does_not_spawn_when_service_is_already_available(self):
        with (
            patch(
                "app.services.ollama_runtime.llm_service.list_models",
                new=AsyncMock(return_value=["llama3:latest"]),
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
                new=AsyncMock(side_effect=[LLMServiceError("not available"), ["llama3:latest"]]),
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


if __name__ == "__main__":
    unittest.main()

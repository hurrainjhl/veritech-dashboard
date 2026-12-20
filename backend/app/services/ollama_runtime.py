"""Best-effort local Ollama process startup for the FastAPI application."""

import asyncio
import logging
import os
import shutil
import subprocess
from urllib.parse import urlsplit

from app.core.config import settings
from app.services.llm_service import LLMServiceError, llm_service

logger = logging.getLogger(__name__)


async def ensure_ollama_running() -> None:
    """Start Ollama detached when installed but not already listening."""
    if settings.LLM_PROVIDER.strip().lower() != "ollama":
        logger.info("Ollama startup skipped; LLM_PROVIDER selects %s.", settings.LLM_PROVIDER)
        return

    try:
        await llm_service.list_models()
        logger.info("Local Ollama service is already available.")
        return
    except LLMServiceError:
        pass

    executable = shutil.which("ollama")
    if not executable:
        logger.warning("Ollama executable not found; chat will use the keyword fallback.")
        return

    try:
        llm_service._endpoint()
        ollama_host = urlsplit(settings.OLLAMA_BASE_URL).netloc
        process_env = os.environ.copy()
        process_env.pop("OLLAMA_ORIGINS", None)
        process_env["OLLAMA_HOST"] = ollama_host
        process_options = {
            "stdin": subprocess.DEVNULL,
            "stdout": subprocess.DEVNULL,
            "stderr": subprocess.DEVNULL,
            "env": process_env,
            "shell": False,
        }
        if os.name == "nt":
            subprocess.Popen(
                [executable, "serve"],
                creationflags=(
                    subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
                ),
                **process_options,
            )
        else:
            subprocess.Popen(
                [executable, "serve"],
                start_new_session=True,
                **process_options,
            )
    except (LLMServiceError, OSError) as error:
        logger.warning("Could not start local Ollama: %s", error)
        return

    for _ in range(20):
        await asyncio.sleep(0.25)
        try:
            await llm_service.list_models()
            logger.info("Started local Ollama service.")
            return
        except LLMServiceError:
            continue

    logger.warning("Ollama was started but did not become ready; chat will use keyword fallback.")

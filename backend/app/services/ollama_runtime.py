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

def _has_configured_model(models: list[str]) -> bool:
    configured = settings.OLLAMA_MODEL
    return any(
        name == configured or (":" not in configured and name == f"{configured}:latest")
        for name in models
    )


async def _ensure_configured_model(executable: str | None) -> None:
    try:
        models = await llm_service.list_models()
    except LLMServiceError as error:
        logger.warning("Ollama model availability could not be checked: %s", error)
        return

    if _has_configured_model(models):
        logger.info("Configured Ollama model %s is available.", settings.OLLAMA_MODEL)
        return
    if not settings.OLLAMA_AUTO_PULL:
        logger.warning(
            "Configured Ollama model %s is not installed. Run `ollama pull %s` "
            "or explicitly enable OLLAMA_AUTO_PULL.",
            settings.OLLAMA_MODEL,
            settings.OLLAMA_MODEL,
        )
        return
    if not executable:
        logger.error("OLLAMA_AUTO_PULL is enabled, but the Ollama executable is missing.")
        return

    try:
        process = await asyncio.create_subprocess_exec(
            executable,
            "pull",
            settings.OLLAMA_MODEL,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )
        output, _ = await asyncio.wait_for(
            process.communicate(),
            timeout=settings.OLLAMA_PULL_TIMEOUT_SECONDS,
        )
    except asyncio.TimeoutError:
        process.kill()
        await process.communicate()
        logger.error(
            "Timed out pulling Ollama model %s after %.0f seconds.",
            settings.OLLAMA_MODEL,
            settings.OLLAMA_PULL_TIMEOUT_SECONDS,
        )
        return
    except OSError as error:
        logger.error("Could not pull Ollama model %s: %s", settings.OLLAMA_MODEL, error)
        return

    if process.returncode != 0:
        details = output.decode("utf-8", errors="replace")[-1000:] if output else ""
        logger.error("Ollama pull failed for %s: %s", settings.OLLAMA_MODEL, details)
        return

    try:
        models = await llm_service.list_models()
    except LLMServiceError as error:
        logger.error("Pulled model but could not verify Ollama availability: %s", error)
        return
    if not _has_configured_model(models):
        logger.error("Ollama pull exited successfully but %s is not listed.", settings.OLLAMA_MODEL)
        return
    logger.info("Pulled and verified Ollama model %s.", settings.OLLAMA_MODEL)


async def ensure_ollama_running() -> None:
    """Start Ollama detached when installed but not already listening."""
    if settings.LLM_PROVIDER.strip().lower() != "ollama":
        logger.info("Ollama startup skipped; LLM_PROVIDER selects %s.", settings.LLM_PROVIDER)
        return

    try:
        await llm_service.list_models()
        logger.info("Local Ollama service is already available.")
        await _ensure_configured_model(shutil.which("ollama"))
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
            await _ensure_configured_model(executable)
            return
        except LLMServiceError:
            continue

    logger.warning("Ollama was started but did not become ready; chat will use keyword fallback.")

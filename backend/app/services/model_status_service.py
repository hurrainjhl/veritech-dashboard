"""Reports status for the optional PEFT LoRA adapter without loading a missing base model."""

import json
import os
from pathlib import Path
from typing import Dict

from app.core.config import settings


class ModelStatusService:
    @staticmethod
    def _base_model_is_local() -> bool:
        base_path = Path(settings.BASE_MODEL_NAME).expanduser()
        if base_path.is_dir():
            return ModelStatusService._contains_model_weights(base_path)

        cache_roots = {
            Path(os.environ.get("HF_HUB_CACHE", "")) if os.environ.get("HF_HUB_CACHE") else None,
            Path(os.environ.get("HF_HOME", "")) / "hub" if os.environ.get("HF_HOME") else None,
            Path.home() / ".cache" / "huggingface" / "hub",
        }
        repo_cache_name = "models--" + settings.BASE_MODEL_NAME.replace("/", "--")
        for cache_root in cache_roots:
            if cache_root is None:
                continue
            snapshots = cache_root / repo_cache_name / "snapshots"
            if snapshots.is_dir() and any(
                ModelStatusService._contains_model_weights(snapshot)
                for snapshot in snapshots.iterdir()
                if snapshot.is_dir()
            ):
                return True
        return False

    @staticmethod
    def _contains_model_weights(directory: Path) -> bool:
        has_config = (directory / "config.json").is_file()
        has_weights = any(
            (directory / filename).is_file()
            for filename in (
                "model.safetensors",
                "model.safetensors.index.json",
                "pytorch_model.bin",
                "pytorch_model.bin.index.json",
            )
        )
        return has_config and has_weights

    def lora_status(self) -> Dict[str, object]:
        adapter_dir = Path(settings.LORA_ADAPTER_PATH)
        adapter_file = adapter_dir / "adapter_config.json"
        weights_file = adapter_dir / "adapter_model.safetensors"
        provider_enabled = settings.LLM_PROVIDER.strip().lower() == "transformers_lora"
        result = {
            "provider": settings.LLM_PROVIDER,
            "configured": provider_enabled,
            "adapter_dir": str(adapter_dir),
            "adapter_config_exists": adapter_file.is_file(),
            "adapter_weights_exist": weights_file.is_file(),
            "base_model": settings.BASE_MODEL_NAME,
            "base_model_weights_available": False,
            "inference_available": False,
            "status": "disabled" if not provider_enabled else "checking",
        }
        if not provider_enabled:
            return result
        if not adapter_file.is_file() or not weights_file.is_file():
            result["status"] = "adapter_assets_missing"
            result["error"] = "LoRA configuration or adapter weights are missing."
            return result
        try:
            config = json.loads(adapter_file.read_text(encoding="utf-8"))
        except (OSError, UnicodeError, json.JSONDecodeError) as error:
            result["status"] = "invalid_adapter_config"
            result["error"] = str(error)
            return result
        if not isinstance(config, dict):
            result["status"] = "invalid_adapter_config"
            result["error"] = "LoRA adapter configuration must be a JSON object."
            return result
        configured_base = config.get("base_model_name_or_path")
        if configured_base and configured_base != settings.BASE_MODEL_NAME:
            result["status"] = "base_model_mismatch"
            result["error"] = (
                f"Adapter expects {configured_base}, but configuration uses "
                f"{settings.BASE_MODEL_NAME}."
            )
            return result
        if config.get("peft_type") != "LORA" or config.get("task_type") != "CAUSAL_LM":
            result["status"] = "unsupported_adapter_config"
            result["error"] = "The adapter must be a PEFT LoRA causal-language-model adapter."
            return result

        base_model_available = self._base_model_is_local()
        result["base_model_weights_available"] = base_model_available
        if not base_model_available:
            result["status"] = "adapter_ready_base_model_not_local"
            result["error"] = (
                f"Base weights for {settings.BASE_MODEL_NAME} are not available locally."
            )
            if settings.LORA_LOCAL_FILES_ONLY:
                result["error"] += " LORA_LOCAL_FILES_ONLY is enabled."
            return result

        result["inference_available"] = True
        result["status"] = "ready"
        return result


model_status_service = ModelStatusService()

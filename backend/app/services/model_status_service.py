"""Reports status for the optional PEFT LoRA adapter without loading a missing base model."""

import json
from pathlib import Path
from typing import Dict

from app.core.config import settings


class ModelStatusService:
    def lora_status(self) -> Dict[str, object]:
        adapter_dir = Path(settings.LORA_ADAPTER_PATH)
        adapter_file = adapter_dir / "adapter_config.json"
        weights_file = adapter_dir / "adapter_model.safetensors"
        result = {
            "configured": settings.USE_LORA_MODEL,
            "adapter_dir": str(adapter_dir),
            "adapter_config_exists": adapter_file.is_file(),
            "adapter_weights_exist": weights_file.is_file(),
            "base_model": settings.BASE_MODEL_NAME,
            "inference_available": False,
            "status": "disabled",
        }
        if not settings.USE_LORA_MODEL:
            return result
        if not adapter_file.is_file() or not weights_file.is_file():
            result["status"] = "adapter_assets_missing"
            result["error"] = "LoRA configuration or adapter weights are missing."
            return result
        try:
            config = json.loads(adapter_file.read_text(encoding="utf-8"))
            configured_base = config.get("base_model_name_or_path")
            if configured_base and configured_base != settings.BASE_MODEL_NAME:
                result["status"] = "base_model_mismatch"
                result["error"] = (
                    f"Adapter expects {configured_base}, but configuration uses "
                    f"{settings.BASE_MODEL_NAME}."
                )
                return result
        except Exception as error:
            result["status"] = "invalid_adapter_config"
            result["error"] = str(error)
            return result
        result["status"] = "adapter_ready_base_model_not_local"
        result["error"] = "Matching local base-model weights were not found."
        return result


model_status_service = ModelStatusService()

import logging
import re
from typing import Any, Dict
from .base_agent import BaseAgent
from app.services.ml_model_service import ml_model_service

logger = logging.getLogger(__name__)


class VaultAppAgent(BaseAgent):
    def __init__(self):
        super().__init__(name="VaultAppAgent")
        self._ml = ml_model_service
    
    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        """Identify explicitly parsed vault-app indicators."""
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input")
            
            evidence_text = self._serialize_evidence(parsed_data)
            vault_signal = re.search(
                r"\b(?:vault|hidden\s+(?:photos?|files?|folder)|private\s+(?:photos?|folder)|"
                r"secret\s+folder|calculator\s+vault|gallery\s+lock|app\s+lock|"
                r"hide\s+(?:photos?|files?))\b|com\.[a-z0-9_.-]*vault",
                evidence_text,
                re.IGNORECASE,
            )
            if not vault_signal:
                return self._create_response({
                    "applicable": False,
                    "app_data_found": False,
                    "indicators": [],
                    "analysis_scope": "No explicit vault-app indicator was present in parser output.",
                    "random_forest": self._random_forest_status(),
                }, confidence=1.0)

            model_data = self._generate_json(
                task=(
                    "Identify explicit references to vault applications or vault-app "
                    "metadata in the supplied parser output. Do not infer hidden content, "
                    "identify an app from generic encrypted data, or claim to decrypt "
                    "an application. Include a verbatim supporting excerpt per indicator."
                ),
                parsed_data=parsed_data,
                file_category=file_category,
                output_shape=(
                    '{"indicators":[{"description":"specific indicator",'
                    '"evidence_quote":"verbatim parser excerpt"}]}'
                ),
            )
            evidence_text = self._serialize_evidence(parsed_data)
            indicators = model_data.get("indicators", [])
            if not isinstance(indicators, list):
                raise ValueError("VaultAppAgent expected indicators to be an array.")
            supported_indicators = [
                item for item in indicators
                if isinstance(item, dict)
                and isinstance(item.get("description"), str)
                and self._quote_is_supported(item.get("description"), evidence_text)
                and self._quote_is_supported(item.get("evidence_quote"), evidence_text)
            ][:20]
            findings = {
                "app_data_found": bool(supported_indicators),
                "indicators": supported_indicators,
                "analysis_scope": "parser output only; no app decryption was performed",
                "random_forest": self._random_forest_status(),
            }
            
            return self._create_response(findings, confidence=0.5)
        except Exception as e:
            return self._create_response(None, 0.0, str(e))

    def _random_forest_status(self) -> Dict[str, Any]:
        """Do not generate predictions until the original 14-feature schema is available."""
        metadata = self._ml.metadata("vault_app_rf.pkl")
        metadata["prediction_status"] = (
            "blocked_missing_feature_schema"
            if metadata["exists"] and not metadata.get("error")
            else "unavailable"
        )
        metadata["required_feature_schema"] = (
            "14 exact training-time feature names, order, types, and preprocessing"
        )
        return metadata

import logging
from typing import Any, Dict

from .base_agent import BaseAgent

logger = logging.getLogger(__name__)


class VaultAppAgent(BaseAgent):
    def __init__(self):
        super().__init__(name="VaultAppAgent")
    
    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        """Identify explicitly parsed vault-app indicators."""
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input")
            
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
            }
            
            return self._create_response(findings, confidence=0.5)
        except Exception as e:
            return self._create_response(None, 0.0, str(e))

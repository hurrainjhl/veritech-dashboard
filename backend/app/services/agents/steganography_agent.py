"""Steganography Agent - Detects hidden data in images"""
import logging
from typing import Dict, Any
from .base_agent import BaseAgent

logger = logging.getLogger(__name__)

class SteganographyAgent(BaseAgent):
    def __init__(self):
        super().__init__(name="SteganographyAgent")
    
    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        """Detect steganography in images."""
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input")
            
            if file_category != "image":
                return self._create_response({
                    "applicable": False,
                    "message": "Only applicable to images"
                }, 0.5)
            
            indicators = parsed_data.get('steganography_indicators', {})
            model_data = self._generate_json(
                task=(
                    "Interpret only the image-parser metadata and indicators supplied. "
                    "You cannot inspect image pixels or prove hidden payloads. Describe "
                    "what the metadata does and does not establish; do not claim that "
                    "steganography is present or absent without a concrete parser indicator."
                ),
                parsed_data=parsed_data,
                file_category=file_category,
                output_shape=(
                    '{"assessment":"short evidence-bounded assessment",'
                    '"observations":[{"observation":"string",'
                    '"evidence_quote":"verbatim parser excerpt"}]}'
                ),
            )
            evidence_text = self._serialize_evidence(parsed_data)
            observations = model_data.get("observations", [])
            if not isinstance(observations, list):
                raise ValueError("SteganographyAgent expected observations to be an array.")
            supported_observations = [
                item for item in observations
                if isinstance(item, dict)
                and isinstance(item.get("observation"), str)
                and self._quote_is_supported(item.get("evidence_quote"), evidence_text)
            ][:20]
            findings = {
                "has_indicators": bool(indicators.get('has_indicators', False)),
                "indicator_count": indicators.get('indicator_count', 0),
                "indicators": indicators.get('indicators', []),
                "llm_assessment": model_data.get("assessment", ""),
                "observations": supported_observations,
                "analysis_scope": "parser metadata only; image pixels were not analyzed",
            }
            
            return self._create_response(findings, confidence=0.7)
        except Exception as e:
            return self._create_response(None, 0.0, str(e))

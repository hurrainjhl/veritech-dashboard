"""Encrypted File Agent - Uses BFD analysis from Module 1"""
import logging
from typing import Dict, Any
from .base_agent import BaseAgent

logger = logging.getLogger(__name__)

class EncryptedFileAgent(BaseAgent):
    def __init__(self):
        super().__init__(name="EncryptedFileAgent")
    
    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        """Analyze encrypted files using BFD data."""
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input")
            
            if file_category != "encrypted":
                return self._create_response({
                    "applicable": False,
                    "message": "Only applicable to encrypted/unknown files"
                }, 0.5)
            
            model_data = self._generate_json(
                task=(
                    "Interpret the supplied entropy and file-type statistics only. "
                    "Explain that high entropy is not proof of encryption and do not "
                    "claim to decrypt or identify a file format without parser evidence. "
                    "Include a verbatim parser-data quote supporting the assessment."
                ),
                parsed_data=parsed_data,
                file_category=file_category,
                output_shape=(
                    '{"assessment":"evidence-bounded assessment",'
                    '"evidence_quote":"verbatim parser excerpt"}'
                ),
            )
            evidence_text = self._serialize_evidence(parsed_data)
            quote = model_data.get("evidence_quote")
            if not self._quote_is_supported(quote, evidence_text):
                raise ValueError("EncryptedFileAgent returned an unsupported evidence quote.")

            findings = {
                "entropy": parsed_data.get('entropy', 0.0),
                "is_encrypted": parsed_data.get('is_encrypted', False),
                "predicted_type": parsed_data.get('predicted_type', {}),
                "is_random": parsed_data.get('statistics', {}).get('is_random', False),
                "llm_assessment": model_data.get("assessment", ""),
                "evidence_quote": quote,
            }
            
            return self._create_response(findings, confidence=0.9)
        except Exception as e:
            return self._create_response(None, 0.0, str(e))

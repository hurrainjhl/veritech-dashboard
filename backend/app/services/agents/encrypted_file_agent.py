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
            
            # Use BFD analysis from EncryptedParser
            findings = {
                "entropy": parsed_data.get('entropy', 0.0),
                "is_encrypted": parsed_data.get('is_encrypted', False),
                "predicted_type": parsed_data.get('predicted_type', {}),
                "is_random": parsed_data.get('statistics', {}).get('is_random', False),
            }
            
            return self._create_response(findings, confidence=0.9)
        except Exception as e:
            return self._create_response(None, 0.0, str(e))

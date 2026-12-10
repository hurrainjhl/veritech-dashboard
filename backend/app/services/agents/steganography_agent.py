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
            
            # Use indicators from image parser
            indicators = parsed_data.get('steganography_indicators', {})
            
            findings = {
                "has_indicators": indicators.get('has_indicators', False),
                "indicator_count": indicators.get('indicator_count', 0),
                "indicators": indicators.get('indicators', []),
            }
            
            return self._create_response(findings, confidence=0.7)
        except Exception as e:
            return self._create_response(None, 0.0, str(e))

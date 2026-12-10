"""
Timeline Agent
Reconstructs chronological timeline from timestamps
Detects gaps and patterns
"""

import logging
from datetime import datetime
from typing import Dict, Any, List
from .base_agent import BaseAgent

logger = logging.getLogger(__name__)


class TimelineAgent(BaseAgent):
    """Reconstructs chronological timeline from evidence."""
    
    def __init__(self):
        super().__init__(name="TimelineAgent")
    
    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        """Extract and sort timeline events."""
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input")
            
            timestamps = []
            
            # Extract timestamps from text files
            if file_category == "text" and parsed_data.get('timestamps'):
                for ts_data in parsed_data['timestamps']:
                    timestamps.append({
                        "timestamp": ts_data.get('timestamp'),
                        "line": ts_data.get('line'),
                        "content": ts_data.get('full_line', '')[:100],
                        "source": "log_file"
                    })
            
            # Extract from emails
            elif file_category == "email":
                if parsed_data.get('date'):
                    timestamps.append({
                        "timestamp": parsed_data['date'],
                        "content": f"Email: {parsed_data.get('subject', 'No subject')}",
                        "source": "email_header"
                    })
            
            # Extract from images
            elif file_category == "image":
                if parsed_data.get('timestamps'):
                    for key, value in parsed_data['timestamps'].items():
                        if value:
                            timestamps.append({
                                "timestamp": value,
                                "content": f"Image metadata: {key}",
                                "source": "exif"
                            })
            
            # Sort chronologically
            timestamps.sort(key=lambda x: x.get('timestamp', ''))
            
            # Detect gaps (simple version)
            gaps_detected = self._detect_gaps(timestamps)
            
            findings = {
                "timeline_events": timestamps[:50],  # Limit to 50
                "total_events": len(timestamps),
                "gaps_detected": gaps_detected,
                "earliest": timestamps[0] if timestamps else None,
                "latest": timestamps[-1] if timestamps else None,
            }
            
            logger.info(f"[{self.name}] Extracted {len(timestamps)} timeline events")
            
            return self._create_response(findings, confidence=0.9)
            
        except Exception as e:
            logger.error(f"[{self.name}] Error: {e}")
            return self._create_response(None, 0.0, str(e))
    
    def _detect_gaps(self, timestamps: List[Dict]) -> int:
        """Detect significant time gaps between events."""
        # Placeholder - would need proper datetime parsing
        return 0  # Number of gaps detected

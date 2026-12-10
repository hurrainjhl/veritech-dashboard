"""
Location Agent
Extracts and maps GPS coordinates and IP-based locations
"""

import logging
import re
from typing import Dict, Any, List
from .base_agent import BaseAgent

logger = logging.getLogger(__name__)


class LocationAgent(BaseAgent):
    """Extracts GPS coordinates and location data."""
    
    def __init__(self):
        super().__init__(name="LocationAgent")
    
    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        """Extract location data from evidence."""
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input")
            
            locations = []
            
            # Extract GPS from images (EXIF)
            if file_category == "image" and parsed_data.get('gps'):
                gps = parsed_data['gps']
                if gps.get('latitude') and gps.get('longitude'):
                    locations.append({
                        "type": "gps_exif",
                        "latitude": gps['latitude'],
                        "longitude": gps['longitude'],
                        "altitude": gps.get('altitude'),
                        "source": "image_exif",
                        "location_string": gps.get('location_string', ''),
                    })
            
            # Extract location mentions from text
            text_content = self._extract_text(parsed_data, file_category)
            if text_content:
                text_locations = self._extract_location_mentions(text_content)
                locations.extend(text_locations)
            
            findings = {
                "locations_found": locations,
                "total_locations": len(locations),
                "has_gps": any(loc['type'] == 'gps_exif' for loc in locations),
            }
            
            logger.info(f"[{self.name}] Found {len(locations)} locations")
            
            return self._create_response(findings, confidence=0.85)
            
        except Exception as e:
            logger.error(f"[{self.name}] Error: {e}")
            return self._create_response(None, 0.0, str(e))
    
    def _extract_text(self, parsed_data: Dict[str, Any], category: str) -> str:
        """Extract text from parsed data."""
        if category in ("text", "office"):
            if 'lines' in parsed_data and isinstance(parsed_data['lines'], list):
                return '\n'.join(str(x) for x in parsed_data['lines'])
            elif 'content' in parsed_data:
                content = parsed_data['content']
                return content if isinstance(content, str) else str(content)
        elif category == "email":
            parts = []
            if parsed_data.get('subject'):
                parts.append(parsed_data['subject'])
            if parsed_data.get('body', {}).get('plain'):
                parts.append(parsed_data['body']['plain'])
            return ' '.join(parts)
        return ""
    
    def _extract_location_mentions(self, text: str) -> List[Dict[str, Any]]:
        """Extract location mentions from text (cities, countries, addresses)."""
        # Basic implementation - would use NER in production
        common_locations = ['New York', 'London', 'Paris', 'Tokyo', 'Los Angeles', 
                           'Chicago', 'San Francisco', 'Washington', 'Boston']
        
        locations = []
        for location in common_locations:
            if location in text:
                locations.append({
                    "type": "text_mention",
                    "location_name": location,
                    "source": "text_content",
                    "latitude": None,  # Would use geocoding API
                    "longitude": None,
                })
        
        return locations[:10]  # Limit to 10

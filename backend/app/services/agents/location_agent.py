"""
Location Agent
Extracts and maps GPS coordinates and IP-based locations
"""

import logging
from typing import Dict, Any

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
            gps = parsed_data.get("gps")
            if file_category == "image" and isinstance(gps, dict):
                if gps.get("latitude") is not None and gps.get("longitude") is not None:
                    locations.append({
                        "type": "gps_exif",
                        "latitude": gps["latitude"],
                        "longitude": gps["longitude"],
                        "altitude": gps.get('altitude'),
                        "source": "image_exif",
                        "location_string": gps.get('location_string', ''),
                    })
            
            model_data = self._generate_json(
                task=(
                    "Extract explicit place names, addresses, or coordinate strings from "
                    "the parser data. Do not geocode, infer a location from an IP address, "
                    "or invent coordinates. Include the exact supporting excerpt."
                ),
                parsed_data=parsed_data,
                file_category=file_category,
                output_shape=(
                    '{"locations":[{"location_name":"verbatim place or coordinate",'
                    '"evidence_quote":"verbatim supporting excerpt"}]}'
                ),
            )
            evidence_text = self._serialize_evidence(parsed_data)
            raw_locations = model_data.get("locations", [])
            if not isinstance(raw_locations, list):
                raise ValueError("LocationAgent expected locations to be an array.")

            for item in raw_locations:
                if not isinstance(item, dict):
                    continue
                name = item.get("location_name")
                quote = item.get("evidence_quote")
                if (
                    not isinstance(name, str)
                    or not name.strip()
                    or not self._quote_is_supported(name, evidence_text)
                    or not self._quote_is_supported(quote, evidence_text)
                ):
                    continue
                locations.append({
                    "type": "text_mention",
                    "location_name": name,
                    "source": "text_content",
                    "latitude": None,
                    "longitude": None,
                    "evidence_quote": quote,
                })
            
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

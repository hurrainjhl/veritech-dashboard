"""Location agent: LLM extraction plus deterministic geospatial validation and analysis."""
import logging
from typing import Any, Dict, List

from .base_agent import BaseAgent
from app.services.location_analysis import analyze_location_track, validate_gps_record

logger = logging.getLogger(__name__)


class LocationAgent(BaseAgent):
    """Extract explicit locations and calculate evidence-backed geospatial indicators."""

    def __init__(self):
        super().__init__(name="LocationAgent")

    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input")

            locations: List[Dict[str, Any]] = []
            gps = parsed_data.get("gps")
            gps_analysis = None
            if file_category == "image" and isinstance(gps, dict):
                gps_analysis = validate_gps_record(gps, parsed_data.get("timestamps"))
                if gps_analysis["coordinates_valid"]:
                    locations.append({
                        "type": "gps_exif",
                        "latitude": gps_analysis["latitude"],
                        "longitude": gps_analysis["longitude"],
                        "altitude": gps.get("altitude"),
                        "timestamp": gps.get("datestamp"),
                        "source": "image_exif",
                        "source_evidence": parsed_data.get("source_file") or parsed_data.get("file_name"),
                        "location_string": gps.get("location_string", ""),
                        "validation": gps_analysis,
                    })

            # Track calculations require multiple explicit records. The worker can
            # later supply a case-level collection under location_records.
            supplied_records = parsed_data.get("location_records")
            if not isinstance(supplied_records, list):
                supplied_records = []
            if isinstance(gps, dict):
                supplied_records = [{
                    "gps": gps,
                    "timestamps": parsed_data.get("timestamps"),
                    "source_file": parsed_data.get("source_file") or parsed_data.get("file_name"),
                }, *supplied_records]
            track_analysis = analyze_location_track(supplied_records) if supplied_records else {
                "valid_location_records": 0,
                "movement_segments": [],
                "track_assessment": "insufficient_records",
                "limitations": ["Multiple explicit GPS records are required to calculate movement."],
            }

            # LLM is optional for place-name extraction. Deterministic GPS findings
            # remain available if local inference is unavailable.
            model_error = None
            try:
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
                    name, quote = item.get("location_name"), item.get("evidence_quote")
                    if (
                        isinstance(name, str) and name.strip()
                        and self._quote_is_supported(name, evidence_text)
                        and self._quote_is_supported(quote, evidence_text)
                    ):
                        locations.append({
                            "type": "text_mention",
                            "location_name": name,
                            "source": "text_content",
                            "latitude": None,
                            "longitude": None,
                            "evidence_quote": quote,
                        })
            except Exception as error:
                model_error = str(error)
                logger.warning("[%s] LLM place extraction unavailable: %s", self.name, error)

            findings = {
                "locations_found": locations,
                "total_locations": len(locations),
                "has_gps": any(item["type"] == "gps_exif" for item in locations),
                "gps_validation": gps_analysis,
                "geospatial_track_analysis": track_analysis,
                "ip_geolocation": {
                    "status": "not_implemented",
                    "reason": "No IP geolocation provider/database is configured.",
                },
                "gps_authenticity": "not_determined",
                "model_extraction_error": model_error,
                "limitations": [
                    "EXIF coordinates can be edited; this agent does not authenticate GPS data.",
                    "Device proximity does not establish that two people were together.",
                    "Movement calculations require multiple timestamped GPS records.",
                    "No IP-to-GPS attribution is performed.",
                ],
            }
            return self._create_response(findings, confidence=0.0 if model_error and not locations else 0.85)
        except Exception as error:
            logger.exception("[%s] Error", self.name)
            return self._create_response(None, 0.0, str(error))

"""Location agent: evidence extraction plus deterministic geospatial correlation."""
import logging
import re
from typing import Any, Dict, List

from .base_agent import BaseAgent
from app.services.location_analysis_service import location_analysis_service

logger = logging.getLogger(__name__)


class LocationAgent(BaseAgent):
    def __init__(self):
        super().__init__(name="LocationAgent")

    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input")

            locations: List[Dict[str, Any]] = []
            observations: List[Dict[str, Any]] = []
            gps = parsed_data.get("gps")
            if file_category == "image" and isinstance(gps, dict):
                camera = parsed_data.get("camera") or {}
                exif = parsed_data.get("exif") or {}
                device_id = (
                    parsed_data.get("device_id")
                    or exif.get("BodySerialNumber")
                    or exif.get("CameraSerialNumber")
                )
                observation = {
                    "latitude": gps.get("latitude"),
                    "longitude": gps.get("longitude"),
                    "timestamp": gps.get("timestamp_iso"),
                    "datestamp": gps.get("datestamp"),
                    "gps_timestamp": gps.get("timestamp"),
                    "device_id": device_id,
                    "accuracy_meters": gps.get("accuracy_meters"),
                    "location_string": gps.get("location_string"),
                    "raw_gps": gps.get("raw"),
                    "source_file": parsed_data.get("source_file") or (parsed_data.get("metadata") or {}).get("file_name"),
                    "evidence_id": parsed_data.get("evidence_id"),
                }
                observations.append(observation)
                locations.append({
                    "type": "gps_exif",
                    "latitude": gps.get("latitude"),
                    "longitude": gps.get("longitude"),
                    "altitude": gps.get("altitude"),
                    "timestamp": gps.get("timestamp_iso") or gps.get("datestamp"),
                    "gps_datestamp": gps.get("datestamp"),
                    "gps_timestamp": gps.get("timestamp"),
                    "accuracy_meters": gps.get("accuracy_meters"),
                    "device_id": device_id,
                    "source": "image_exif",
                    "source_file": observation["source_file"],
                    "location_string": gps.get("location_string", ""),
                })

            supplied_observations = parsed_data.get("location_observations")
            if isinstance(supplied_observations, list):
                observations.extend(item for item in supplied_observations if isinstance(item, dict))
            geospatial = location_analysis_service.analyze_observations(observations)

            model_error = None
            evidence_text = self._serialize_evidence(parsed_data)
            place_signal = (
                re.search(
                    r"\b(?:in|at|near|from|to|within|outside|inside)\s+[A-Z][A-Za-z.'-]+"
                    r"(?:\s+[A-Z][A-Za-z.'-]+){0,2}\b",
                    evidence_text,
                )
                or re.search(
                    r"\b(?:street|st\.|road|rd\.|avenue|ave\.|boulevard|blvd\.|postcode|"
                    r"postal code|latitude|longitude|coordinates?|gps)\b|"
                    r"[-+]?\d{1,2}\.\d{3,}\s*[,;/]\s*[-+]?\d{1,3}\.\d{3,}",
                    evidence_text,
                    re.IGNORECASE,
                )
            )
            if place_signal:
                try:
                    model_data = self._generate_json(
                        task=(
                            "Extract explicit place names, addresses, or coordinate strings from "
                            "the parser data. Do not geocode or infer a location from an IP address. "
                            "Include an exact supporting excerpt."
                        ),
                        parsed_data=parsed_data,
                        file_category=file_category,
                        output_shape=(
                            '{"locations":[{"location_name":"verbatim place or coordinate",'
                            '"evidence_quote":"verbatim supporting excerpt"}]}'
                        ),
                    )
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
                "geospatial_analysis": geospatial,
                "gps_authenticity": "not_verifiable_from_metadata_alone",
                "ip_geolocation": {
                    "status": "not_implemented",
                    "reason": "No trusted IP geolocation dataset is configured.",
                },
                "model_extraction_error": model_error,
                "model_extraction_status": (
                    "completed" if place_signal else "skipped_no_explicit_location_signal"
                ),
                "limitations": [
                    "EXIF coordinates can be edited or spoofed; this agent does not authenticate GPS.",
                    "Device proximity requires explicit device identifiers and comparable timestamps.",
                    "Proximity does not prove device owners were physically together.",
                    "Movement requires multiple timestamped observations tied to the same device identifier.",
                ],
            }
            return self._create_response(
                findings,
                confidence=0.0 if model_error and not locations else 0.85,
            )
        except Exception as error:
            logger.exception("[%s] Error", self.name)
            return self._create_response(None, 0.0, str(error))

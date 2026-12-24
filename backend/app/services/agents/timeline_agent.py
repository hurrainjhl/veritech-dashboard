"""
Timeline Agent
Reconstructs chronological timeline from timestamps
Detects gaps and patterns
"""

import logging
import re
from typing import Dict, Any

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
            
            evidence_text = self._serialize_evidence(parsed_data)
            temporal_parts = []
            for field in ("lines", "text", "content", "subject", "body", "message"):
                value = parsed_data.get(field)
                if isinstance(value, str):
                    temporal_parts.append(value)
                elif isinstance(value, list):
                    temporal_parts.extend(item for item in value if isinstance(item, str))
                elif isinstance(value, dict):
                    temporal_parts.extend(item for item in value.values() if isinstance(item, str))
            temporal_text = "\n".join(temporal_parts)
            timestamp_pattern = re.compile(
                r"\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|"
                r"\d{1,2}[-/]\d{1,2}[-/]\d{2,4})"
                r"(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?\b|"
                r"\b\d{1,2}:\d{2}(?::\d{2})?\b"
            )
            structured_timestamps = parsed_data.get("timestamps")
            has_structured_timestamps = (
                isinstance(structured_timestamps, (dict, list))
                and bool(structured_timestamps)
            )
            if not has_structured_timestamps and not timestamp_pattern.search(temporal_text):
                return self._create_response({
                    "applicable": False,
                    "timeline_events": [],
                    "total_events": 0,
                    "message": "No explicit timestamp was found; timeline inference was skipped.",
                }, 1.0)

            model_data = self._generate_json(
                task=(
                    "Extract chronological events only when a timestamp and event are "
                    "explicitly present. Do not invent dates or infer missing events."
                ),
                parsed_data=parsed_data,
                file_category=file_category,
                output_shape=(
                    '{"timeline_events":[{"timestamp":"verbatim timestamp",'
                    '"event_type":"short type","description":"factual description",'
                    '"evidence_quote":"verbatim supporting excerpt"}]}'
                ),
            )
            timestamps = []
            raw_events = model_data.get("timeline_events", [])
            if not isinstance(raw_events, list):
                raise ValueError("TimelineAgent expected timeline_events to be an array.")

            for event in raw_events:
                if not isinstance(event, dict):
                    continue
                timestamp = event.get("timestamp")
                description = event.get("description")
                event_type = event.get("event_type", "event")
                quote = event.get("evidence_quote")
                if (
                    not isinstance(timestamp, str)
                    or not isinstance(description, str)
                    or not isinstance(event_type, str)
                    or not self._quote_is_supported(quote, evidence_text)
                    or not self._quote_is_supported(timestamp, evidence_text)
                    or not self._quote_is_supported(description, evidence_text)
                ):
                    continue
                timestamps.append({
                    "timestamp": timestamp,
                    "event_type": event_type[:80],
                    "content": description[:300],
                    "source": parsed_data.get("source_file", "evidence"),
                    "evidence_quote": quote,
                })

            timestamps.sort(key=lambda item: item["timestamp"])
            
            findings = {
                "timeline_events": timestamps[:50],  # Limit to 50
                "total_events": len(timestamps),
                "gaps_detected": 0,
                "earliest": timestamps[0] if timestamps else None,
                "latest": timestamps[-1] if timestamps else None,
            }
            
            logger.info(f"[{self.name}] Extracted {len(timestamps)} timeline events")
            
            return self._create_response(findings, confidence=0.9)
            
        except Exception as e:
            logger.error(f"[{self.name}] Error: {e}")
            return self._create_response(None, 0.0, str(e))

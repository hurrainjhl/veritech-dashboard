"""Local-LLM communication triage grounded in parser evidence."""

import logging
import math
from typing import Any, Dict

from .base_agent import BaseAgent

logger = logging.getLogger(__name__)


class CommunicationAgent(BaseAgent):
    """Classifies communication evidence and returns supported excerpts."""

    def __init__(self):
        super().__init__(name="CommunicationAgent", max_tokens=512)

    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input data")

            model_data = self._generate_json(
                task=(
                    "Assess communication content for explicit suspicious or harmful "
                    "language. This is triage, not a finding of intent. Return a score "
                    "from 0 to 1, a level (none, low, medium, high, critical), "
                    "sentiment, matched keywords, behavioral indicators, and exact "
                    "supporting snippets."
                ),
                parsed_data=parsed_data,
                file_category=file_category,
                output_shape=(
                    '{"threat_score":0.0,"threat_level":"none","sentiment":"neutral",'
                    '"keywords_found":["verbatim keyword"],'
                    '"behavioral_indicators":["evidence_quote"],'
                    '"suspicious_text":["verbatim excerpt"]}'
                ),
            )
            evidence_text = self._serialize_evidence(parsed_data)
            score = model_data.get("threat_score")
            if isinstance(score, bool) or not isinstance(score, (int, float)):
                raise ValueError("CommunicationAgent returned an invalid threat_score.")
            if not math.isfinite(score) or not 0 <= score <= 1:
                raise ValueError("CommunicationAgent threat_score must be between 0 and 1.")

            level = model_data.get("threat_level")
            if level not in {"none", "low", "medium", "high", "critical"}:
                raise ValueError("CommunicationAgent returned an invalid threat_level.")

            suspicious_text = [
                item for item in self._string_list(model_data.get("suspicious_text", []))
                if self._quote_is_supported(item, evidence_text)
            ][:5]
            keywords = [
                item for item in self._string_list(model_data.get("keywords_found", []))
                if self._quote_is_supported(item, evidence_text)
            ][:50]
            indicators = [
                item for item in self._string_list(model_data.get("behavioral_indicators", []))
                if self._quote_is_supported(item, evidence_text)
            ][:20]
            sentiment = model_data.get("sentiment", "neutral")
            if sentiment not in {"positive", "negative", "neutral", "mixed"}:
                sentiment = "neutral"

            findings = {
                "threat_score": round(float(score), 3),
                "threat_level": level,
                "suspicious_text": suspicious_text,
                "keywords_found": keywords,
                "sentiment": sentiment,
                "behavioral_indicators": indicators,
                "analysis_method": "local_ollama",
                "text_analyzed_length": len(evidence_text),
            }
            return self._create_response(findings, confidence=0.5)
        except Exception as error:
            logger.error("[%s] Local LLM analysis failed: %s", self.name, error)
            return self._create_response(None, 0.0, str(error))

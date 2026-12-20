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
        self._bert = None
        self._bert_error = None

    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        evidence_text = ""
        bert_result: Dict[str, Any] = {"status": "unavailable", "label": None}
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input data")

            evidence_text = self._serialize_evidence(parsed_data)
            bert_result = self._run_bert(evidence_text)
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
            if bert_result.get("label"):
                sentiment = bert_result["sentiment"]

            findings = {
                "threat_score": round(float(score), 3),
                "threat_level": level,
                "suspicious_text": suspicious_text,
                "keywords_found": keywords,
                "sentiment": sentiment,
                "behavioral_indicators": indicators,
                "bert": bert_result,
                "analysis_method": "local_ollama_with_distilbert",
                "text_analyzed_length": len(evidence_text),
            }
            return self._create_response(findings, confidence=0.5)
        except Exception as error:
            logger.error("[%s] Local LLM analysis failed: %s", self.name, error)
            if bert_result.get("label"):
                findings = {
                    "threat_score": None,
                    "threat_level": "none",
                    "suspicious_text": [],
                    "keywords_found": [],
                    "sentiment": bert_result["sentiment"],
                    "behavioral_indicators": [],
                    "bert": bert_result,
                    "analysis_method": "distilbert_only",
                    "text_analyzed_length": len(evidence_text),
                    "ollama_error": str(error),
                }
                return self._create_response(findings, confidence=bert_result["confidence"])
            return self._create_response(None, 0.0, str(error))

    def _run_bert(self, evidence_text: str) -> Dict[str, Any]:
        """Run the cached Hugging Face sentiment model for the communication agent."""
        if not evidence_text.strip():
            return {"status": "unavailable", "error": "No communication text", "label": None}
        if self._bert_error:
            return {"status": "unavailable", "error": self._bert_error, "label": None}

        if self._bert is None:
            try:
                import torch
                from transformers import AutoModelForSequenceClassification, AutoTokenizer

                model_name = "distilbert-base-uncased-finetuned-sst-2-english"
                tokenizer = AutoTokenizer.from_pretrained(model_name, local_files_only=True)
                model = AutoModelForSequenceClassification.from_pretrained(
                    model_name,
                    local_files_only=True,
                )
                model.eval()
                if torch.cuda.is_available():
                    model.to("cuda")
                self._bert = (tokenizer, model)
            except Exception as error:
                self._bert_error = f"Unable to load cached DistilBERT: {error}"
                logger.warning("[%s] %s", self.name, self._bert_error)
                return {"status": "unavailable", "error": self._bert_error, "label": None}

        try:
            import torch

            tokenizer, model = self._bert
            encoded = tokenizer(
                evidence_text[:4000],
                truncation=True,
                max_length=128,
                return_tensors="pt",
            )
            device = next(model.parameters()).device
            encoded = {key: value.to(device) for key, value in encoded.items()}
            with torch.no_grad():
                logits = model(**encoded).logits
                probabilities = torch.softmax(logits, dim=-1)[0]
                index = int(torch.argmax(probabilities).item())

            label = str(model.config.id2label.get(index, str(index)))
            score = float(probabilities[index].item())
            return {
                "status": "available",
                "model": "distilbert-base-uncased-finetuned-sst-2-english",
                "label": label,
                "sentiment": "positive" if label.upper() == "POSITIVE" else "negative",
                "confidence": round(score, 6),
            }
        except Exception as error:
            self._bert_error = f"DistilBERT inference failed: {error}"
            logger.warning("[%s] %s", self.name, self._bert_error)
            return {"status": "unavailable", "error": self._bert_error, "label": None}

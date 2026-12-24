"""Evidence-based communication indicators with separate SST-2 sentiment output."""

import json
import logging
import re
import threading
from typing import Any, Dict, List

from app.core.config import settings
from .base_agent import BaseAgent

logger = logging.getLogger(__name__)

_BERT_LOCK = threading.Lock()
_BERT_BUNDLE = None
_BERT_LOAD_ERROR = None


def get_cached_distilbert_status() -> Dict[str, Any]:
    """Report DistilBERT SST-2 cache/load readiness without fabricating inference."""
    if _BERT_BUNDLE is not None:
        return {
            "status": "ready",
            "model": _BERT_BUNDLE[2],
            "loaded": True,
        }
    if _BERT_LOAD_ERROR is not None:
        return {
            "status": "unavailable",
            "model": "distilbert/distilbert-base-uncased-finetuned-sst-2-english",
            "loaded": False,
            "error": _BERT_LOAD_ERROR,
        }
    try:
        from pathlib import Path
        import os

        cache_roots = [
            Path(os.environ["HF_HUB_CACHE"]) if os.environ.get("HF_HUB_CACHE") else None,
            Path(os.environ["HF_HOME"]) / "hub" if os.environ.get("HF_HOME") else None,
            Path.home() / ".cache" / "huggingface" / "hub",
        ]
        repo_names = (
            "models--distilbert--distilbert-base-uncased-finetuned-sst-2-english",
            "models--distilbert-base-uncased-finetuned-sst-2-english",
        )
        found = any(
            root is not None
            and (root / repo / "snapshots").is_dir()
            and any((root / repo / "snapshots").iterdir())
            for root in cache_roots
            for repo in repo_names
        )
        if found:
            return {
                "status": "ready",
                "model": "distilbert/distilbert-base-uncased-finetuned-sst-2-english",
                "loaded": False,
                "detail": "Cached locally; will lazy-load on first communication analysis.",
            }
        return {
            "status": "unavailable",
            "model": "distilbert/distilbert-base-uncased-finetuned-sst-2-english",
            "loaded": False,
            "error": "DistilBERT SST-2 weights are not present in local Hugging Face cache.",
        }
    except Exception as error:
        return {
            "status": "unavailable",
            "model": "distilbert/distilbert-base-uncased-finetuned-sst-2-english",
            "loaded": False,
            "error": str(error),
        }

INDICATOR_RULES = (
    (
        "explicit_direct_violence_threat",
        re.compile(
            r"\b(?:i|we)\s+(?:will|['’]ll|are going to)\s+"
            r"(?:kill|murder|shoot|attack|hurt|harm|burn|destroy)\b"
            r"[^.!?\r\n]{0,100}",
            re.IGNORECASE,
        ),
    ),
    (
        "coercive_payment_threat",
        re.compile(
            r"\b(?:pay|send|transfer)\b[^.!?\r\n]{0,100}"
            r"\b(?:or else|or i will|or we will)\b[^.!?\r\n]{0,80}",
            re.IGNORECASE,
        ),
    ),
    (
        "explicit_credential_theft_language",
        re.compile(
            r"\b(?:steal|exfiltrate|harvest)\b[^.!?\r\n]{0,80}"
            r"\b(?:passwords?|credentials?|tokens?)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "explicit_malware_activity_language",
        re.compile(
            r"\b(?:deploy|launch|execute|install)\b[^.!?\r\n]{0,80}"
            r"\b(?:ransomware|malware|payload)\b",
            re.IGNORECASE,
        ),
    ),
)


class CommunicationAgent(BaseAgent):
    """Reports literal indicator matches; it does not calculate threat probability."""

    def __init__(self):
        super().__init__(name="CommunicationAgent")
        self._bert = None
        self._bert_error = None

    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        if not self._validate_input(parsed_data):
            return self._create_response(None, 0.0, "Invalid input data")

        evidence_text = self._extract_communication_text(parsed_data)
        indicators = self._find_indicators(evidence_text)
        if self._is_communication_evidence(parsed_data, file_category, evidence_text):
            bert_result = self._run_bert(evidence_text)
        else:
            bert_result = {
                "status": "skipped",
                "reason": "Sentiment analysis is limited to identifiable communication evidence.",
            }
        if not evidence_text.strip():
            assessment_status = "not_assessed_no_text"
        else:
            assessment_status = "review_required" if indicators else "no_configured_indicators"
        findings = {
            "threat_score": None,
            "threat_level": "unassessed",
            "threat_assessment_status": assessment_status,
            "assessment_method": "transparent_literal_indicator_rules",
            "threat_indicators": indicators,
            "suspicious_text": [item["evidence_quote"] for item in indicators],
            "keywords_found": [item["category"] for item in indicators],
            "behavioral_indicators": [item["category"] for item in indicators],
            "sentiment": bert_result.get("sentiment"),
            "sentiment_model": bert_result,
            "bert": bert_result,
            "text_analyzed_length": len(evidence_text),
            "assessment_limitations": (
                "A matched phrase is a review lead, not proof of intent or a threat; "
                "no match does not establish that a message is safe."
            ),
        }
        return self._create_response(findings, confidence=None)

    @staticmethod
    def _extract_communication_text(parsed_data: Dict[str, Any]) -> str:
        parts: List[str] = []
        subject = parsed_data.get("subject")
        if isinstance(subject, str):
            parts.append(subject)
        body = parsed_data.get("body")
        if isinstance(body, dict):
            for key in ("plain", "text", "html"):
                value = body.get(key)
                if isinstance(value, str) and value:
                    parts.append(value)
        for key in ("text", "content", "message", "messages", "chat_messages", "conversation"):
            value = parsed_data.get(key)
            if isinstance(value, str) and value:
                parts.append(value)
            elif isinstance(value, (dict, list)) and value:
                parts.append(json.dumps(value, ensure_ascii=False, default=str))
        lines = parsed_data.get("lines")
        if isinstance(lines, list):
            parts.extend(line for line in lines if isinstance(line, str))
        return "\n".join(parts)[: settings.LLM_MAX_INPUT_CHARS]

    @staticmethod
    def _is_communication_evidence(
        parsed_data: Dict[str, Any],
        file_category: str,
        evidence_text: str,
    ) -> bool:
        if file_category == "email":
            return True
        communication_fields = {
            "subject", "sender", "recipient", "message", "messages",
            "chat_messages", "participants", "conversation", "from", "to",
        }

        def contains_communication_structure(value: Any, depth: int = 0) -> bool:
            # Parsed JSON may nest message records under a generic "content" field.
            # Bound traversal so malformed/deep structures cannot make preflight costly.
            if depth > 4:
                return False
            if isinstance(value, dict):
                for key, child in list(value.items())[:100]:
                    if str(key).casefold() in communication_fields and child not in (None, "", [], {}):
                        return True
                    if isinstance(child, (dict, list)) and contains_communication_structure(child, depth + 1):
                        return True
            elif isinstance(value, list):
                return any(
                    contains_communication_structure(child, depth + 1)
                    for child in value[:100]
                    if isinstance(child, (dict, list))
                )
            return False

        if contains_communication_structure(parsed_data):
            return True
        return bool(re.search(
            r"(?im)^\s*(?:from|to|subject|sender|recipient|message|sms|"
            r"whatsapp|telegram|signal)\s*[:>-]",
            evidence_text,
        ))

    @staticmethod
    def _find_indicators(text: str) -> List[Dict[str, str]]:
        findings: List[Dict[str, str]] = []
        seen = set()
        for category, pattern in INDICATOR_RULES:
            for match in pattern.finditer(text):
                quote = match.group(0).strip()
                key = (category, quote.casefold())
                if quote and key not in seen:
                    findings.append({"category": category, "evidence_quote": quote})
                    seen.add(key)
                if len(findings) >= 20:
                    return findings
        return findings

    def _run_bert(self, evidence_text: str) -> Dict[str, Any]:
        """Return sentiment from the verified SST-2 classifier, never a threat score."""
        global _BERT_BUNDLE, _BERT_LOAD_ERROR
        if not evidence_text.strip():
            return {"status": "unavailable", "reason": "No communication text."}
        if self._bert_error:
            return {"status": "unavailable", "error": self._bert_error}

        if self._bert is None:
            if _BERT_BUNDLE is not None:
                self._bert = _BERT_BUNDLE
            else:
                with _BERT_LOCK:
                    if _BERT_BUNDLE is not None:
                        self._bert = _BERT_BUNDLE
                    elif _BERT_LOAD_ERROR is not None:
                        self._bert_error = _BERT_LOAD_ERROR
                        return {"status": "unavailable", "error": self._bert_error}
                    else:
                        try:
                            import torch
                            from transformers import (
                                AutoModelForSequenceClassification,
                                AutoTokenizer,
                            )
                        except ImportError as error:
                            _BERT_LOAD_ERROR = (
                                f"Unable to load cached DistilBERT SST-2: {error}"
                            )
                            self._bert_error = _BERT_LOAD_ERROR
                            logger.warning("[%s] %s", self.name, self._bert_error)
                            return {"status": "unavailable", "error": self._bert_error}

                        model_ids = (
                            "distilbert/distilbert-base-uncased-finetuned-sst-2-english",
                            "distilbert-base-uncased-finetuned-sst-2-english",
                        )
                        load_error = None
                        for model_id in model_ids:
                            try:
                                tokenizer = AutoTokenizer.from_pretrained(
                                    model_id,
                                    local_files_only=True,
                                )
                                model = AutoModelForSequenceClassification.from_pretrained(
                                    model_id,
                                    local_files_only=True,
                                )
                                model.eval()
                                if torch.cuda.is_available():
                                    model.to("cuda")
                                _BERT_BUNDLE = (tokenizer, model, model_id)
                                _BERT_LOAD_ERROR = None
                                self._bert = _BERT_BUNDLE
                                logger.info(
                                    "[%s] Loaded cached DistilBERT SST-2 (%s) once per process.",
                                    self.name,
                                    model_id,
                                )
                                break
                            except (OSError, RuntimeError, ValueError) as error:
                                load_error = error

                        if self._bert is None:
                            _BERT_LOAD_ERROR = (
                                f"Unable to load cached DistilBERT SST-2: {load_error}"
                            )
                            self._bert_error = _BERT_LOAD_ERROR
                            logger.warning("[%s] %s", self.name, self._bert_error)
                            return {"status": "unavailable", "error": self._bert_error}

        try:
            import torch

            tokenizer, model, model_id = self._bert
            encoded = tokenizer(
                evidence_text,
                truncation=True,
                max_length=128,
                return_tensors="pt",
            )
            device = next(model.parameters()).device
            encoded = {key: value.to(device) for key, value in encoded.items()}
            with torch.inference_mode():
                logits = model(**encoded).logits
                class_scores = torch.softmax(logits, dim=-1)[0]
                index = int(torch.argmax(class_scores).item())

            label = str(model.config.id2label.get(index, str(index)))
            if label.upper() not in {"POSITIVE", "NEGATIVE"}:
                return {
                    "status": "unavailable",
                    "error": f"Unexpected SST-2 label: {label}",
                }
            return {
                "status": "available",
                "model": model_id,
                "task": "binary sentiment classification",
                "label": label,
                "sentiment": label.lower(),
                "class_score": round(float(class_scores[index].item()), 6),
                "class_score_semantics": (
                    "Uncalibrated SST-2 softmax class score; not threat likelihood."
                ),
            }
        except (RuntimeError, ValueError, KeyError) as error:
            self._bert_error = f"DistilBERT SST-2 inference failed: {error}"
            logger.warning("[%s] %s", self.name, self._bert_error)
            return {"status": "unavailable", "error": self._bert_error}

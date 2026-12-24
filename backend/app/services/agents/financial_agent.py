"""Financial agent: LLM extraction plus deterministic transaction pattern analysis."""
import logging
from typing import Any, Dict, List

from .base_agent import BaseAgent
from app.services.financial_analysis import analyze_transactions

logger = logging.getLogger(__name__)


class FinancialAgent(BaseAgent):
    """Extract transaction details and calculate explainable statistical indicators."""

    def __init__(self):
        super().__init__(name="FinancialAgent")

    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input")

            model_error = None
            transactions: List[Dict[str, Any]] = []
            anomalies: List[Dict[str, Any]] = []
            try:
                model_data = self._generate_json(
                    task=(
                        "Extract explicit financial transactions, amounts, currencies, "
                        "dates, and account identifiers. Do not infer criminality or intent. "
                        "Include a verbatim evidence quote for each transaction or anomaly."
                    ),
                    parsed_data=parsed_data,
                    file_category=file_category,
                    output_shape=(
                        '{"transactions":[{"date":"string or null","amount":"string or null",'
                        '"currency":"string or null","account_identifier":"string or null",'
                        '"description":"verbatim text","evidence_quote":"verbatim excerpt"}],'
                        '"anomalies":[{"description":"verbatim text",'
                        '"evidence_quote":"verbatim excerpt"}]}'
                    ),
                )
                evidence_text = self._serialize_evidence(parsed_data)
                transactions = self._supported_items(
                    model_data.get("transactions", []), evidence_text,
                    ("date", "amount", "currency", "account_identifier"),
                )
                anomalies = self._supported_items(
                    model_data.get("anomalies", []), evidence_text, (),
                )
            except Exception as error:
                model_error = str(error)
                logger.warning("[%s] LLM extraction unavailable: %s", self.name, error)

            # Also accept normalized transaction rows produced by a parser. Keep
            # them only when parser-supplied; no model-generated unsupported values.
            parser_rows = parsed_data.get("transactions")
            if isinstance(parser_rows, list):
                for row in parser_rows:
                    if isinstance(row, dict):
                        transactions.append(dict(row))

            deterministic = analyze_transactions(
                transactions,
                repeated_amount_minimum=3,
                frequency_window_days=1,
            )
            findings = {
                "transactions_found": len(transactions),
                "transactions": transactions[:100],
                "anomalies_detected": len(anomalies),
                "anomalies": anomalies[:50],
                "deterministic_financial_analysis": deterministic,
                "model_extraction_error": model_error,
                "assessment": "investigative_indicators_only",
                "limitations": [
                    "Patterns are limited to transactions present in this evidence item.",
                    "Cross-case or multi-file analysis requires a case-level aggregation stage.",
                    "No jurisdiction-specific reporting threshold is assumed.",
                    "Statistical outliers and repeated transfers do not prove fraud or money laundering.",
                ],
            }
            return self._create_response(findings, confidence=0.0 if model_error and not transactions else 0.5)
        except Exception as error:
            logger.exception("[%s] Financial analysis failed", self.name)
            return self._create_response(None, 0.0, str(error))

    def _supported_items(self, items: Any, evidence_text: str, optional_fields: tuple) -> List[Dict[str, Any]]:
        if not isinstance(items, list):
            raise ValueError(f"{self.name} expected an array from the local model.")
        supported_items = []
        for item in items:
            if not isinstance(item, dict):
                continue
            description, quote = item.get("description"), item.get("evidence_quote")
            if (
                not self._quote_is_supported(description, evidence_text)
                or not self._quote_is_supported(quote, evidence_text)
            ):
                continue
            supported = {"description": description[:500], "evidence_quote": quote[:1000]}
            for field in optional_fields:
                value = item.get(field)
                supported[field] = (
                    value[:200]
                    if isinstance(value, str) and self._quote_is_supported(value, evidence_text)
                    else None
                )
            supported_items.append(supported)
        return supported_items

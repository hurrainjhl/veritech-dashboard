import logging
from typing import Any, Dict, List

from .base_agent import BaseAgent

logger = logging.getLogger(__name__)


class FinancialAgent(BaseAgent):
    def __init__(self):
        super().__init__(name="FinancialAgent")
    
    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input")

            model_data = self._generate_json(
                task=(
                    "Extract explicit financial transactions, amounts, currencies, "
                    "dates, and account identifiers. Only flag an anomaly when the "
                    "parser data itself provides a concrete basis; do not infer "
                    "criminality or intent. Include a verbatim evidence quote for "
                    "each transaction or anomaly."
                ),
                parsed_data=parsed_data,
                file_category=file_category,
                output_shape=(
                    '{"transactions":[{"date":"string or null","amount":"string or null",'
                    '"currency":"string or null","account_identifier":"string or null",'
                    '"description":"verbatim text",'
                    '"evidence_quote":"verbatim excerpt"}],'
                    '"anomalies":[{"description":"verbatim text",'
                    '"evidence_quote":"verbatim excerpt"}]}'
                ),
            )
            evidence_text = self._serialize_evidence(parsed_data)
            transactions = self._supported_items(
                model_data.get("transactions", []),
                evidence_text,
                ("date", "amount", "currency", "account_identifier"),
            )
            anomalies = self._supported_items(
                model_data.get("anomalies", []), evidence_text, (),
            )
            findings = {
                "transactions_found": len(transactions),
                "transactions": transactions[:100],
                "anomalies_detected": len(anomalies),
                "anomalies": anomalies[:50],
            }
            return self._create_response(findings, confidence=0.5)
        except Exception as error:
            logger.error("[%s] Local LLM analysis failed: %s", self.name, error)
            return self._create_response(None, 0.0, str(error))

    def _supported_items(
        self,
        items: Any,
        evidence_text: str,
        optional_fields: tuple,
    ) -> List[Dict[str, Any]]:
        if not isinstance(items, list):
            raise ValueError(f"{self.name} expected an array from the local model.")
        supported_items = []
        for item in items:
            if not isinstance(item, dict):
                continue
            description = item.get("description")
            quote = item.get("evidence_quote")
            if (
                not self._quote_is_supported(description, evidence_text)
                or not self._quote_is_supported(quote, evidence_text)
            ):
                continue

            supported = {
                "description": description[:500],
                "evidence_quote": quote[:1000],
            }
            for field in optional_fields:
                value = item.get(field)
                supported[field] = (
                    value[:200]
                    if isinstance(value, str)
                    and self._quote_is_supported(value, evidence_text)
                    else None
                )
            supported_items.append(supported)
        return supported_items

"""Financial agent: LLM-supported extraction plus deterministic transaction analysis."""
import logging
from typing import Any, Dict, List

from .base_agent import BaseAgent
from app.services.financial_analysis_service import financial_analysis_service

logger = logging.getLogger(__name__)


class FinancialAgent(BaseAgent):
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
                        "Extract explicit financial transactions, including date/time, amount, "
                        "currency, sender/source account, receiver/beneficiary account, and "
                        "account identifier. Include verbatim evidence quotes. Do not infer "
                        "criminality, intent, fraud, or money laundering."
                    ),
                    parsed_data=parsed_data,
                    file_category=file_category,
                    output_shape=(
                        '{"transactions":[{"date":"string or null","amount":"string or null",'
                        '"currency":"string or null","account_identifier":"string or null",'
                        '"sender_account":"string or null","receiver_account":"string or null",'
                        '"description":"verbatim text","evidence_quote":"verbatim excerpt"}],'
                        '"anomalies":[{"description":"verbatim text",'
                        '"evidence_quote":"verbatim excerpt"}]}'
                    ),
                )
                evidence_text = self._serialize_evidence(parsed_data)
                transactions = self._supported_items(
                    model_data.get("transactions", []), evidence_text,
                    ("date", "amount", "currency", "account_identifier", "sender_account", "receiver_account"),
                )
                anomalies = self._supported_items(
                    model_data.get("anomalies", []), evidence_text, (),
                )
            except Exception as error:
                model_error = str(error)
                logger.warning("[%s] LLM extraction unavailable: %s", self.name, error)

            parser_rows = parsed_data.get("transactions")
            if isinstance(parser_rows, list):
                transactions.extend(dict(row) for row in parser_rows if isinstance(row, dict))

            deterministic = financial_analysis_service.analyze_transactions(transactions)
            findings = {
                "transactions_found": len(transactions),
                "transactions": transactions[:10000],
                "transactions_truncated": len(transactions) > 10000,
                "anomalies_detected": len(anomalies),
                "anomalies": anomalies[:50],
                "deterministic_financial_analysis": deterministic,
                "model_extraction_error": model_error,
                "assessment": "investigative_indicators_only",
                "limitations": [
                    "Analysis is limited to transactions extracted from the supplied evidence.",
                    "No jurisdiction-specific threshold is assumed.",
                    "Statistical patterns do not prove fraud, money laundering or structuring.",
                    "Cross-case correlation is not performed by this individual agent.",
                ],
            }
            return self._create_response(
                findings,
                confidence=0.0 if model_error and not transactions else 0.5,
            )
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

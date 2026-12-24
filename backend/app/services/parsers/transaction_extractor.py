"""Conservative structured transaction extraction from tabular evidence."""
from __future__ import annotations

import json
import re
from typing import Any, Dict, Iterable, List, Optional


ALIASES = {
    "date": {"date", "transaction date", "datetime", "timestamp", "time", "value date", "posted date"},
    "amount": {"amount", "transaction amount", "value", "withdrawal", "deposit", "paid", "received"},
    "debit": {"debit", "withdrawal amount", "money out"},
    "credit": {"credit", "deposit amount", "money in"},
    "currency": {"currency", "ccy", "currency code"},
    "sender_account": {"sender", "sender account", "from account", "source account", "payer", "originator"},
    "receiver_account": {"receiver", "receiver account", "to account", "destination account", "beneficiary", "beneficiary account", "payee"},
    "account_identifier": {"account number", "account", "account id", "account identifier", "statement account"},
    "description": {"description", "details", "narration", "memo", "particulars", "remarks", "reference"},
}


def _key(value: Any) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").strip().lower()).strip()


def extract_transaction_rows(
    rows: Iterable[Dict[str, Any]],
    *,
    source_prefix: Optional[str] = None,
    first_data_row: int = 2,
) -> List[Dict[str, Any]]:
    """Map recognizable table columns to transaction fields; retain row-level source quotes."""
    materialized = list(rows or [])
    if not materialized:
        return []

    headers = {_key(header): header for header in materialized[0].keys()}
    mapped: Dict[str, Any] = {}
    for field, aliases in ALIASES.items():
        for normalized, original in headers.items():
            if normalized in aliases:
                mapped[field] = original
                break

    has_debit_credit = "debit" in mapped or "credit" in mapped
    if not has_debit_credit and (
        "amount" not in mapped
        or not any(field in mapped for field in ("date", "sender_account", "receiver_account", "account_identifier", "description"))
    ):
        return []

    transactions: List[Dict[str, Any]] = []
    for offset, row in enumerate(materialized, start=first_data_row):
        if not isinstance(row, dict):
            continue
        source_row = {
            str(key): value for key, value in row.items()
            if key != "__source_row_number__"
        }
        quote = json.dumps(source_row, ensure_ascii=False, default=str, sort_keys=True)
        source_row_number = row.get("__source_row_number__", offset)
        amount_sources = []
        if has_debit_credit:
            for field in ("debit", "credit"):
                column = mapped.get(field)
                value = row.get(column) if column else None
                if value is not None and str(value).strip() not in ("", "-", "—", "0", "0.0", "0.00"):
                    amount_sources.append((field, value))
        else:
            value = row.get(mapped["amount"])
            if value is not None and str(value).strip():
                amount_sources.append(("amount", value))

        for amount_field, amount_value in amount_sources:
            transaction: Dict[str, Any] = {
                "amount": str(amount_value),
                "date": str(row.get(mapped["date"])) if mapped.get("date") and row.get(mapped["date"]) is not None else None,
                "currency": str(row.get(mapped["currency"])) if mapped.get("currency") and row.get(mapped["currency"]) is not None else None,
                "sender_account": str(row.get(mapped["sender_account"])) if mapped.get("sender_account") and row.get(mapped["sender_account"]) is not None else None,
                "receiver_account": str(row.get(mapped["receiver_account"])) if mapped.get("receiver_account") and row.get(mapped["receiver_account"]) is not None else None,
                "account_identifier": str(row.get(mapped["account_identifier"])) if mapped.get("account_identifier") and row.get(mapped["account_identifier"]) is not None else None,
                "description": str(row.get(mapped["description"])) if mapped.get("description") and row.get(mapped["description"]) is not None else "",
                "evidence_quote": quote[:2000],
                "source_row": int(source_row_number) if str(source_row_number).isdigit() else offset,
                "amount_column": amount_field,
                "amount_direction": amount_field if amount_field in ("debit", "credit") else None,
                "extraction_method": "structured_table_column_mapping",
                "source_prefix": source_prefix,
            }
            transactions.append(transaction)
    return transactions

def extract_json_transactions(content: Any) -> List[Dict[str, Any]]:
    """Extract explicit transaction objects from common JSON export containers."""
    if isinstance(content, dict):
        candidates = None
        for key in ("transactions", "transaction", "payments", "transfers", "records", "items"):
            value = content.get(key)
            if isinstance(value, list):
                candidates = value
                break
        if candidates is None and any(_key(k) in ALIASES["amount"] for k in content):
            candidates = [content]
    elif isinstance(content, list):
        candidates = content
    else:
        candidates = None

    if not candidates:
        return []

    transactions: List[Dict[str, Any]] = []
    for index, row in enumerate(candidates, start=1):
        if not isinstance(row, dict):
            continue
        normalized = {_key(key): value for key, value in row.items()}
        def value_for(field: str) -> Any:
            for alias in ALIASES[field]:
                if alias in normalized and normalized[alias] is not None:
                    return normalized[alias]
            return None

        amount = value_for("amount")
        if amount is None:
            continue
        quote = json.dumps(row, ensure_ascii=False, default=str, sort_keys=True)
        transactions.append({
            "amount": str(amount),
            "date": str(value_for("date")) if value_for("date") is not None else None,
            "currency": str(value_for("currency")) if value_for("currency") is not None else None,
            "sender_account": str(value_for("sender_account")) if value_for("sender_account") is not None else None,
            "receiver_account": str(value_for("receiver_account")) if value_for("receiver_account") is not None else None,
            "account_identifier": str(value_for("account_identifier")) if value_for("account_identifier") is not None else None,
            "description": str(value_for("description") or ""),
            "evidence_quote": quote[:2000],
            "source_row": index,
            "extraction_method": "structured_json_field_mapping",
        })
    return transactions

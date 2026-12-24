"""Deterministic financial pattern analysis; flags are investigative leads, not conclusions."""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime
from statistics import median
from typing import Any, Dict, Iterable, List, Optional


def _amount(value: Any) -> Optional[float]:
    if value is None or isinstance(value, bool):
        return None
    try:
        if isinstance(value, (int, float)):
            result = float(value)
        else:
            cleaned = str(value).strip().replace(",", "").replace("$", "").replace("€", "").replace("£", "")
            result = float(cleaned)
        if result != result or abs(result) == float("inf"):
            return None
        return result
    except (TypeError, ValueError, OverflowError):
        return None


def _date(value: Any) -> Optional[datetime]:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        return datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y", "%Y-%m-%d %H:%M:%S"):
            try:
                return datetime.strptime(value.strip(), fmt)
            except ValueError:
                pass
    return None


def analyze_transactions(
    transactions: Iterable[Dict[str, Any]],
    *,
    repeated_amount_minimum: int = 3,
    frequency_window_days: int = 1,
) -> Dict[str, Any]:
    """Normalize supported transaction fields and identify explainable patterns."""
    normalized: List[Dict[str, Any]] = []
    for index, item in enumerate(transactions):
        if not isinstance(item, dict):
            continue
        amount = _amount(item.get("amount"))
        date_value = item.get("date") or item.get("timestamp")
        parsed_date = _date(date_value)
        currency = item.get("currency")
        account = item.get("account_identifier") or item.get("account") or item.get("wallet")
        normalized.append({
            **item,
            "transaction_index": index,
            "amount_numeric": amount,
            "date_normalized": parsed_date.isoformat() if parsed_date else None,
            "account_identifier": str(account)[:200] if account is not None else None,
            "currency_normalized": str(currency).upper()[:12] if currency else None,
        })

    findings: List[Dict[str, Any]] = []
    by_currency_amount = Counter(
        (row["currency_normalized"], row["amount_numeric"])
        for row in normalized
        if row["amount_numeric"] is not None
    )
    for (currency, amount), count in by_currency_amount.items():
        if count >= repeated_amount_minimum:
            findings.append({
                "type": "repeated_amount_pattern",
                "currency": currency,
                "amount": amount,
                "occurrences": count,
                "review_reason": "Same amount appears repeatedly in the supplied transactions.",
                "assessment": "pattern_only_not_proof_of_structuring",
            })

    by_account: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for row in normalized:
        if row["account_identifier"] and row["date_normalized"]:
            by_account[row["account_identifier"]].append(row)
    for account, rows in by_account.items():
        dated = [(row, _date(row["date_normalized"])) for row in rows]
        dated = [(row, dt) for row, dt in dated if dt]
        dated.sort(key=lambda pair: pair[1])
        for start in range(len(dated)):
            window = [pair for pair in dated[start:] if (pair[1] - dated[start][1]).total_seconds() <= frequency_window_days * 86400]
            if len(window) >= repeated_amount_minimum:
                findings.append({
                    "type": "high_transaction_frequency",
                    "account_identifier": account,
                    "window_days": frequency_window_days,
                    "occurrences": len(window),
                    "review_reason": "Multiple dated transactions for one identifier occur within the configured window.",
                    "assessment": "frequency_indicator_not_proof_of_suspicious_activity",
                })
                break

    valid_amounts = [row["amount_numeric"] for row in normalized if row["amount_numeric"] is not None]
    amount_stats = None
    if valid_amounts:
        center = median(valid_amounts)
        deviations = [abs(value - center) for value in valid_amounts]
        mad = median(deviations)
        outliers = []
        for row in normalized:
            value = row["amount_numeric"]
            if value is not None and mad > 0 and abs(value - center) > 3 * 1.4826 * mad:
                outliers.append({
                    "transaction_index": row["transaction_index"],
                    "amount": value,
                    "median_amount": center,
                    "median_absolute_deviation": mad,
                })
        amount_stats = {
            "count": len(valid_amounts),
            "median": center,
            "minimum": min(valid_amounts),
            "maximum": max(valid_amounts),
            "mad_outliers": outliers,
        }
        if outliers:
            findings.append({
                "type": "amount_outlier",
                "occurrences": len(outliers),
                "transactions": outliers,
                "review_reason": "Amounts differ substantially from the median under a MAD heuristic.",
                "assessment": "statistical_outlier_not_proof_of_fraud",
            })

    account_counts = Counter(row["account_identifier"] for row in normalized if row["account_identifier"])
    shared_identifiers = [
        {"account_identifier": account, "transaction_count": count}
        for account, count in account_counts.items() if count > 1
    ]
    return {
        "transactions_normalized": normalized[:500],
        "transactions_analyzed": len(normalized),
        "amount_statistics": amount_stats,
        "pattern_findings": findings[:100],
        "repeated_account_identifiers": shared_identifiers[:100],
        "analysis_parameters": {
            "repeated_amount_minimum": repeated_amount_minimum,
            "frequency_window_days": frequency_window_days,
            "outlier_method": "median_absolute_deviation",
        },
        "limitations": [
            "Analysis is limited to transactions extracted from the current evidence item.",
            "No jurisdiction-specific reporting thresholds are assumed.",
            "Missing dates, currencies, or identifiers reduce the patterns that can be assessed.",
            "Flags are not determinations of fraud, money laundering, intent, or criminality.",
        ],
    }

"""Deterministic transaction-pattern analysis for forensic review.

No fraud probability or criminal conclusion is produced. Heuristics are explicit,
configurable review leads and retain references to the source evidence.
"""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from statistics import median
from typing import Any, Dict, Iterable, List, Optional, Tuple


_AMOUNT_PATTERN = re.compile(r"[-+]?(?:\d[\d.,]*\d|\d)")
_SYMBOL_CURRENCIES = {"$": "USD", "€": "EUR", "£": "GBP", "₨": "PKR", "₹": "INR"}


def _parse_datetime(value: Any) -> Optional[datetime]:
    if isinstance(value, datetime):
        return value
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        pass
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    return None


def _parse_amount(value: Any) -> Optional[Decimal]:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float, Decimal)):
        try:
            amount = Decimal(str(value))
            return amount if amount.is_finite() else None
        except InvalidOperation:
            return None
    if not isinstance(value, str):
        return None
    compact = value.replace(" ", "").replace("−", "-")
    match = _AMOUNT_PATTERN.search(compact)
    if not match:
        return None
    token = match.group(0)
    comma, dot = token.rfind(","), token.rfind(".")
    if comma >= 0 and dot >= 0:
        decimal_separator = "," if comma > dot else "."
        grouping_separator = "." if decimal_separator == "," else ","
        token = token.replace(grouping_separator, "")
        if decimal_separator == ",":
            token = token.replace(",", ".")
    elif comma >= 0:
        digits_after = len(token) - comma - 1
        token = token.replace(",", ".") if digits_after in (1, 2) else token.replace(",", "")
    try:
        amount = Decimal(token)
        # Parentheses are a common accounting convention for negative values.
        if compact.startswith("(") and compact.endswith(")"):
            amount = -abs(amount)
        return amount if amount.is_finite() else None
    except InvalidOperation:
        return None


def _currency(value: Any, raw_amount: Any) -> str:
    if isinstance(value, str) and value.strip():
        return value.strip().upper()[:12]
    text = str(raw_amount or "")
    for symbol, code in _SYMBOL_CURRENCIES.items():
        if symbol in text:
            return code
    for code in ("PKR", "USD", "EUR", "GBP", "INR", "AED", "SAR", "CAD", "AUD"):
        if re.search(rf"\b{code}\b", text, re.IGNORECASE):
            return code
    return "UNKNOWN"


def _account(value: Any) -> Optional[str]:
    if not isinstance(value, str) or not value.strip():
        return None
    return value.strip()[:200]


def _timestamp_sort_key(value: datetime) -> Tuple[int, float]:
    if value.tzinfo is not None:
        return (0, value.astimezone(timezone.utc).timestamp())
    return (1, value.timestamp())


def _seconds_between(left: datetime, right: datetime) -> Optional[float]:
    if (left.tzinfo is None) != (right.tzinfo is None):
        return None
    if left.tzinfo is not None:
        left, right = left.astimezone(timezone.utc), right.astimezone(timezone.utc)
    return abs((left - right).total_seconds())


class FinancialAnalysisService:
    """Normalize transaction records and identify explainable review patterns."""

    def analyze_transactions(
        self,
        transactions: Iterable[Dict[str, Any]],
        high_frequency_count: int = 5,
        time_window_hours: int = 24,
        repeated_amount_count: int = 3,
        minimum_outlier_sample: int = 6,
        robust_z_threshold: float = 3.5,
        minimum_counterparties: int = 3,
    ) -> Dict[str, Any]:
        transaction_rows = list(transactions or [])
        normalized: List[Dict[str, Any]] = []
        warnings: List[Dict[str, Any]] = []

        for index, raw in enumerate(transaction_rows):
            if not isinstance(raw, dict):
                warnings.append({"index": index, "reason": "transaction_not_an_object"})
                continue
            raw_amount = raw.get("amount")
            amount = _parse_amount(raw_amount)
            direction = str(raw.get("amount_direction") or "").strip().lower()
            if amount is not None and direction == "debit":
                amount = -abs(amount)
            elif amount is not None and direction == "credit":
                amount = abs(amount)
            timestamp_value = raw.get("timestamp") or raw.get("date")
            timestamp = _parse_datetime(timestamp_value)
            sender = _account(
                raw.get("sender_account") or raw.get("source_account")
                or raw.get("account_identifier") or raw.get("account")
            )
            receiver = _account(
                raw.get("receiver_account") or raw.get("beneficiary_account")
                or raw.get("destination_account")
            )
            currency = _currency(raw.get("currency"), raw_amount)
            if amount is None:
                warnings.append({
                    "index": index,
                    "source_file": raw.get("source_file"),
                    "reason": "amount_not_parseable",
                })
            normalized.append({
                "transaction_index": index,
                "timestamp": timestamp.isoformat() if timestamp else None,
                "amount": str(amount) if amount is not None else None,
                "currency": currency,
                "sender_account": sender,
                "receiver_account": receiver,
                "account_identifier": _account(raw.get("account_identifier")),
                "description": str(raw.get("description") or "")[:500],
                "evidence_quote": raw.get("evidence_quote"),
                "source_file": str(raw.get("source_file") or "unknown"),
                "evidence_id": raw.get("evidence_id"),
            })

        alerts: List[Dict[str, Any]] = []
        seen_alerts = set()

        def add_alert(pattern: str, severity: str, indices: List[int], interpretation: str) -> None:
            unique_indices = sorted(set(indices))
            signature = (pattern, tuple(unique_indices))
            if signature in seen_alerts:
                return
            seen_alerts.add(signature)
            refs = [
                {
                    "source_file": normalized[i]["source_file"],
                    "evidence_id": normalized[i]["evidence_id"],
                    "evidence_quote": normalized[i]["evidence_quote"],
                    "transaction_index": i,
                }
                for i in unique_indices
            ]
            alerts.append({
                "pattern": pattern,
                "severity": severity,
                "transaction_indices": unique_indices,
                "source_references": refs,
                "interpretation": interpretation,
                "assessment": "review_candidate_not_a_criminal_conclusion",
            })

        window_seconds = time_window_hours * 3600
        by_sender: Dict[Tuple[str, str], List[Tuple[datetime, int]]] = defaultdict(list)
        repeated: Dict[Tuple[str, str, str], List[Tuple[datetime, int]]] = defaultdict(list)
        amounts_by_account: Dict[Tuple[str, str], List[Tuple[float, int]]] = defaultdict(list)
        graph: Dict[str, set] = defaultdict(set)
        edge_indices: Dict[Tuple[str, str], List[int]] = defaultdict(list)
        counterparties: Dict[str, set] = defaultdict(set)

        for item in normalized:
            index = item["transaction_index"]
            amount = _parse_amount(item["amount"])
            timestamp = _parse_datetime(item["timestamp"])
            sender = item["sender_account"]
            receiver = item["receiver_account"]
            currency = item["currency"]
            if sender and timestamp:
                by_sender[(sender, currency)].append((timestamp, index))
            if sender and timestamp and amount is not None:
                repeated[(sender, currency, str(amount))].append((timestamp, index))
            if sender and amount is not None and amount >= 0:
                amounts_by_account[(sender, currency)].append((float(amount), index))
            if sender and receiver:
                graph[sender].add(receiver)
                edge_indices[(sender, receiver)].append(index)
                counterparties[sender].add(receiver)
                counterparties[receiver].add(sender)

        for (sender, currency), entries in by_sender.items():
            entries.sort(key=lambda item: _timestamp_sort_key(item[0]))
            for start in range(len(entries)):
                window = [idx for stamp, idx in entries[start:]
                          if _seconds_between(stamp, entries[start][0]) is not None
                          and _seconds_between(stamp, entries[start][0]) <= window_seconds]
                if len(window) >= high_frequency_count:
                    add_alert(
                        "high_transaction_frequency", "medium", window,
                        f"{len(window)} transactions from the same account and currency fall within the configured {time_window_hours}-hour window.",
                    )
                    break

        for (sender, currency, amount), entries in repeated.items():
            entries.sort(key=lambda item: _timestamp_sort_key(item[0]))
            for start in range(len(entries)):
                window = [idx for stamp, idx in entries[start:]
                          if _seconds_between(stamp, entries[start][0]) is not None
                          and _seconds_between(stamp, entries[start][0]) <= window_seconds]
                if len(window) >= repeated_amount_count:
                    add_alert(
                        "repeated_similar_amount_activity", "low", window,
                        f"Repeated transactions of {amount} {currency} appear for one account within the configured time window. This is not, by itself, evidence of structuring.",
                    )
                    break

        for (account, currency), values in amounts_by_account.items():
            if len(values) < minimum_outlier_sample:
                continue
            sample = [value for value, _ in values]
            center = median(sample)
            deviations = [abs(value - center) for value in sample]
            mad = median(deviations)
            if mad <= 0:
                continue
            for value, index in values:
                robust_z = 0.6745 * (value - center) / mad
                if abs(robust_z) >= robust_z_threshold:
                    add_alert(
                        "transaction_amount_outlier", "medium", [index],
                        f"Amount {value} {currency} is statistically unusual relative to this account's available sample (robust z-score {robust_z:.2f}; median absolute deviation method).",
                    )

        for account, peers in counterparties.items():
            if len(peers) >= minimum_counterparties:
                indices = [
                    idx for (source, target), found in edge_indices.items()
                    if source == account or target == account for idx in found
                ]
                add_alert(
                    "multiple_counterparty_relationships", "low", indices,
                    f"Account {account} is connected to {len(peers)} distinct counterparties in the supplied transactions.",
                )

        # Bound cycle discovery so dense transaction networks cannot trigger
        # unbounded depth-first traversal. Other analyses still use all records.
        max_cycle_accounts = 250
        max_cycle_neighbors = 50
        cycle_nodes = sorted(graph)[:max_cycle_accounts]
        cycle_node_set = set(cycle_nodes)
        cycle_graph = {
            node: sorted(
                neighbor for neighbor in graph.get(node, set())
                if neighbor in cycle_node_set
            )[:max_cycle_neighbors]
            for node in cycle_nodes
        }
        cycle_detection_truncated = (
            len(graph) > max_cycle_accounts
            or any(
                len([n for n in graph.get(node, set()) if n in cycle_node_set]) > max_cycle_neighbors
                for node in cycle_nodes
            )
        )
        cycles = set()

        def visit(start: str, current: str, path: List[str]) -> None:
            if len(path) > 4:
                return
            for neighbor in cycle_graph.get(current, []):
                if neighbor == start and len(path) >= 2:
                    cycle = path[:]
                    rotations = [tuple(cycle[i:] + cycle[:i]) for i in range(len(cycle))]
                    cycles.add(min(rotations))
                elif neighbor not in path and len(path) < 4 and neighbor >= start:
                    visit(start, neighbor, path + [neighbor])

        for node in cycle_nodes:
            visit(node, node, [node])
        for cycle in sorted(cycles):
            indices = []
            for source, target in zip(cycle, cycle[1:] + cycle[:1]):
                indices.extend(edge_indices.get((source, target), []))
            add_alert(
                "circular_transfer_path", "medium", indices,
                "The supplied directed transactions form a short circular account path. Verify transaction completeness, timing and account ownership before drawing conclusions.",
            )

        return {
            "analysis_method": "deterministic_transaction_rules_and_robust_statistics",
            "transactions_received": len(transaction_rows),
            "transactions_normalized": len(normalized),
            "transactions": normalized,
            "normalization_warnings": warnings,
            "alerts": alerts,
            "alert_count": len(alerts),
            "fraud_probability": None,
            "structuring_assessment": {
                "status": "not_assessed",
                "reason": "No jurisdiction-specific reporting threshold or verified account-level baseline is configured. Repeated activity is surfaced only as a review lead.",
            },
            "rules_applied": {
                "high_frequency_count": high_frequency_count,
                "time_window_hours": time_window_hours,
                "repeated_amount_count": repeated_amount_count,
                "minimum_outlier_sample": minimum_outlier_sample,
                "robust_z_threshold": robust_z_threshold,
                "minimum_counterparties": minimum_counterparties,
                "cycle_detection_max_accounts": max_cycle_accounts,
                "cycle_detection_max_neighbors_per_account": max_cycle_neighbors,
                "cycle_detection_truncated": cycle_detection_truncated,
            },
            "limitations": [
                "No currency conversion is performed; amounts in different currencies are never compared.",
                "A statistical outlier or repeated transfer pattern is not proof of fraud, money laundering or structuring.",
                "Structuring is not assessed because jurisdiction-specific thresholds and legal context are not configured.",
                "Graph patterns are limited to transactions extracted from the supplied evidence batch; no cross-case conclusion is made here.",
                "Results depend on extraction completeness, correct account attribution and source timestamps.",
            ],
        }


financial_analysis_service = FinancialAnalysisService()

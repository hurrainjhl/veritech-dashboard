"""Deterministic, evidence-only keyword answers for when local inference is unavailable."""

from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List


FALLBACK_NOTICE = "AI model not found locally. Using keyword search fallback."
UNAVAILABLE_NOTICE = "Local AI is unavailable. Using keyword search fallback."

ENTITY_LABELS = {
    "email": "Email",
    "emails": "Email",
    "ip": "IP Address",
    "ips": "IP Address",
    "ip address": "IP Address",
    "ip addresses": "IP Address",
    "phone": "Phone Number",
    "phones": "Phone Number",
    "person": "Name",
    "people": "Name",
    "name": "Name",
    "names": "Name",
    "crypto_wallets": "Crypto Wallet",
    "crypto wallet": "Crypto Wallet",
    "url": "URL",
    "urls": "URL",
    "hash": "Hash (MD5/SHA)",
    "hashes": "Hash (MD5/SHA)",
    "location": "Location",
    "locations": "Location",
    "date/time": "Date/Time",
    "dates": "Date/Time",
}


def _entity_values(evidence_file: Dict[str, Any]) -> List[Dict[str, str]]:
    raw_entities = evidence_file.get("entities", [])
    collected: List[Dict[str, str]] = []

    def add(entity_type: Any, value: Any, confidence: Any = None) -> None:
        if isinstance(value, dict):
            confidence = confidence or value.get("confidence")
            value = value.get("value") or value.get("address") or value.get("name")
        if not isinstance(value, str) or not value.strip():
            return
        label = ENTITY_LABELS.get(str(entity_type).casefold(), str(entity_type))
        item = {"type": label, "value": value.strip()}
        if isinstance(confidence, str):
            item["confidence"] = confidence
        collected.append(item)

    if isinstance(raw_entities, list):
        for item in raw_entities:
            if isinstance(item, dict):
                add(item.get("type", "Entity"), item.get("value"), item.get("confidence"))
    elif isinstance(raw_entities, dict):
        nested = raw_entities.get("entities")
        if isinstance(nested, list):
            for item in nested:
                if isinstance(item, dict):
                    add(item.get("type", "Entity"), item.get("value"), item.get("confidence"))
        for entity_type, values in raw_entities.items():
            if entity_type == "entities":
                continue
            if isinstance(values, list):
                for value in values:
                    add(entity_type, value)
            else:
                add(entity_type, values)

    unique = []
    seen = set()
    for entity in collected:
        key = (entity["type"], entity["value"].casefold())
        if key not in seen:
            seen.add(key)
            unique.append(entity)
    return unique


def _evidence_files(context: Dict[str, Any]) -> List[Dict[str, Any]]:
    files = context.get("evidence_files", [])
    return [item for item in files if isinstance(item, dict)] if isinstance(files, list) else []


def _timeline_lines(files: Iterable[Dict[str, Any]]) -> List[str]:
    events: List[tuple[datetime, str]] = []
    for evidence_file in files:
        raw_timeline = evidence_file.get("timeline", [])
        if not isinstance(raw_timeline, list):
            continue
        for event in raw_timeline:
            if not isinstance(event, dict):
                continue
            timestamp = event.get("timestamp")
            if not isinstance(timestamp, str):
                continue
            try:
                parsed = datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
            except ValueError:
                continue
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
            description = event.get("description") or event.get("event_type") or "Evidence timestamp"
            source = evidence_file.get("source_file")
            label = f"{parsed.isoformat()}: {description}"
            if isinstance(source, str) and source:
                label += f" (source: {source})"
            events.append((parsed, label))
    return [label for _, label in sorted(events, key=lambda item: item[0])]


def keyword_answer(question: str, context: Dict[str, Any]) -> str:
    """Answer common evidence questions without inferring facts not in the case context."""
    files = _evidence_files(context)
    entities = [
        entity
        for evidence_file in files
        for entity in _entity_values(evidence_file)
    ]
    normalized_question = " ".join(question.casefold().split())
    summary_parts = []
    risks = []
    alerts = []
    for evidence_file in files:
        summary = evidence_file.get("summary")
        if isinstance(summary, dict):
            text = summary.get("summary")
            if isinstance(text, str) and text.strip():
                summary_parts.append(text.strip())
            risk = summary.get("risk_level") or summary.get("riskLevel") or summary.get("threat_level")
            if isinstance(risk, str) and risk.strip():
                risks.append(risk.strip())
            case_alerts = summary.get("cross_case_alerts")
            if isinstance(case_alerts, list):
                alerts.extend(item for item in case_alerts if isinstance(item, dict))
        elif isinstance(summary, str) and summary.strip():
            summary_parts.append(summary.strip())

    if any(term in normalized_question for term in ("timeline", "chronology", "events", "when")):
        events = _timeline_lines(files)
        answer = "\n".join(f"- {event}" for event in events) if events else "No evidence timestamps were found."
    elif any(term in normalized_question for term in ("suspicious", "suspicion", "red flag", "red flags")):
        candidates = [
            item for item in entities
            if item["type"] in ("IP Address", "Hash (MD5/SHA)")
        ]
        level = risks[0] if risks else "unavailable"
        values = "\n".join(f"- [{item['type']}] {item['value']}" for item in candidates)
        answer = (
            f"Based on the recorded risk level ({level}), these extracted IPs and hashes "
            "are candidates for review, not confirmed suspicious indicators:\n"
            f"{values or 'No IP addresses or hashes were extracted.'}"
        )
    elif any(term in normalized_question for term in ("risk", "threat", "severity")):
        answer = f"Recorded risk level: {risks[0]}." if risks else "No risk level is available in the evidence context."
        if summary_parts:
            answer += f"\n\n{summary_parts[0]}"
    elif any(term in normalized_question for term in ("email", "mail")):
        answer = _list_entities(entities, "Email", "No email addresses were extracted.")
    elif any(term in normalized_question for term in ("ip", "address", "host")):
        answer = _list_entities(entities, "IP Address", "No IP addresses were extracted.")
    elif any(term in normalized_question for term in ("url", "link", "website", "domain")):
        answer = _list_entities(entities, "URL", "No URLs were extracted.")
    elif any(term in normalized_question for term in ("phone", "telephone", "mobile")):
        answer = _list_entities(entities, "Phone Number", "No phone numbers were extracted.")
    elif any(term in normalized_question for term in ("wallet", "crypto", "bitcoin", "ethereum")):
        answer = _list_entities(entities, "Crypto Wallet", "No crypto wallet addresses were extracted.")
    elif any(term in normalized_question for term in ("hash", "checksum", "md5", "sha")):
        answer = _list_entities(entities, "Hash (MD5/SHA)", "No file hashes were extracted.")
    elif any(term in normalized_question for term in ("name", "person", "people", "who")):
        answer = _list_entities(entities, "Name", "No names were extracted.")
    elif any(term in normalized_question for term in ("location", "place", "where")):
        answer = _list_entities(entities, "Location", "No locations were extracted.")
    elif any(term in normalized_question for term in ("date", "timestamp")):
        dates = _timeline_lines(files)
        answer = "\n".join(f"- {event}" for event in dates) if dates else "No evidence timestamps were found."
    elif any(term in normalized_question for term in ("summary", "overview", "what happened")):
        answer = "\n\n".join(dict.fromkeys(summary_parts)) or "No case summary is available."
    elif "alert" in normalized_question or "cross-case" in normalized_question:
        alert_lines = []
        for item in alerts:
            entity_type = item.get("entity_type") or item.get("entityType")
            entity_value = item.get("entity_value") or item.get("entityValue")
            case_name = item.get("previous_case_name") or item.get("previousCaseName")
            if entity_value:
                description = f"[{entity_type}] {entity_value}" if entity_type else str(entity_value)
                if case_name:
                    description += f" also found in case {case_name}"
                alert_lines.append(f"- {description}")
        answer = "\n".join(alert_lines) if alert_lines else "No cross-case alerts were recorded in the supplied evidence context."
    elif "high confidence" in normalized_question:
        high_confidence = [
            item for item in entities
            if item.get("confidence", "").casefold() == "high"
        ]
        answer = (
            "\n".join(f"- [{item['type']}] {item['value']}" for item in high_confidence)
            if high_confidence else "No high-confidence entities were supplied."
        )
    elif any(term in normalized_question for term in ("how many", "count", "total", "entities")):
        counts: Dict[str, int] = {}
        for entity in entities:
            counts[entity["type"]] = counts.get(entity["type"], 0) + 1
        answer = "\n".join(f"- {kind}: {count}" for kind, count in sorted(counts.items()))
        if not answer:
            answer = "No entities were extracted."
    else:
        answer = "Data not found in current case files."

    return answer


def _list_entities(entities: List[Dict[str, str]], kind: str, empty_message: str) -> str:
    values = [item["value"] for item in entities if item["type"] == kind]
    return "\n".join(f"- {value}" for value in values) if values else empty_message

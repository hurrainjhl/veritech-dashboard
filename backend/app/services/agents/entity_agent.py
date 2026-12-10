"""Local-LLM extraction of entities explicitly present in parser output."""

import json
import logging
from typing import Any, Dict, List

from .base_agent import BaseAgent

logger = logging.getLogger(__name__)


class EntityAgent(BaseAgent):
    """Extracts people, locations, contact details, and identifiers."""

    def __init__(self):
        super().__init__(name="EntityAgent", max_tokens=768)

    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input data")

            source_file = parsed_data.get("source_file")
            if not isinstance(source_file, str):
                metadata = parsed_data.get("metadata")
                source_file = metadata.get("file_name") if isinstance(metadata, dict) else None
            source_file = source_file or "unknown"

            text_content = self._extract_text(parsed_data, file_category)
            if not text_content:
                return self._create_response({
                    "entities": {},
                    "entity_records": [],
                    "source_file": source_file,
                    "total_entities": 0,
                }, 0.5, "No text content to analyze")

            model_data = self._generate_json(
                task=(
                    "Extract only explicit people, email addresses, IPv4 addresses, phone "
                    "numbers, cryptocurrency wallet addresses, URLs, and place names."
                ),
                parsed_data=parsed_data,
                file_category=file_category,
                output_shape=(
                    '{"emails":["verbatim value"],"ips":["verbatim value"],'
                    '"phones":["verbatim value"],"crypto_wallets":["verbatim value"],'
                    '"urls":["verbatim value"],"people":["verbatim name"],'
                    '"locations":["verbatim place name"]}'
                ),
            )

            def grounded_values(key: str, limit: int) -> List[str]:
                values = self._string_list(model_data.get(key, []))
                return list(dict.fromkeys(
                    value for value in values
                    if self._quote_is_supported(value, text_content)
                ))[:limit]

            emails = grounded_values("emails", 50)
            ips = grounded_values("ips", 50)
            phones = grounded_values("phones", 20)
            wallet_addresses = grounded_values("crypto_wallets", 20)
            urls = grounded_values("urls", 30)
            people = grounded_values("people", 30)
            locations = grounded_values("locations", 30)
            crypto_wallets = [
                {
                    "type": "ethereum" if address.lower().startswith("0x") else "bitcoin",
                    "address": address,
                    "source_file": source_file,
                }
                for address in wallet_addresses
            ]
            entities = {
                "emails": emails,
                "ips": ips,
                "phones": phones,
                "crypto_wallets": crypto_wallets,
                "urls": urls,
                "people": people,
                "locations": locations,
            }

            entity_records = []
            entity_groups = (
                ("person", "Person", people),
                ("account", "Email", emails),
                ("device", "IP Address", ips),
                ("account", "Phone", phones),
                ("account", "Crypto Wallet", [item["address"] for item in crypto_wallets]),
                ("account", "URL", urls),
                ("location", "Location", locations),
            )
            for entity_type, category, values in entity_groups:
                for value in values:
                    entity_records.append({
                        "name": value,
                        "type": entity_type,
                        "role": "neutral",
                        "source_file": source_file,
                        "attributes": {"category": category, "source_file": source_file},
                    })

            total = sum(len(values) for values in entities.values())
            findings = {
                "entities": entities,
                "entity_records": entity_records,
                "source_file": source_file,
                "total_entities": total,
                "text_analyzed_length": len(text_content),
            }
            logger.info("[%s] Extracted %s entities from %s", self.name, total, source_file)
            return self._create_response(findings, confidence=0.5)
        except Exception as error:
            logger.error("[%s] Local LLM analysis failed: %s", self.name, error)
            return self._create_response(None, 0.0, str(error))

    def _extract_text(self, parsed_data: Dict[str, Any], category: str) -> str:
        if category in ("text", "office"):
            lines = parsed_data.get("lines")
            if isinstance(lines, list) and lines:
                return "\n".join(str(line) for line in lines)
            content = parsed_data.get("content")
            if isinstance(content, (dict, list)):
                return json.dumps(content, ensure_ascii=False, default=str)
            if content:
                return str(content)
        elif category == "email":
            parts = []
            if parsed_data.get("subject"):
                parts.append(str(parsed_data["subject"]))
            sender = parsed_data.get("sender")
            if isinstance(sender, dict) and sender.get("email"):
                parts.append(str(sender["email"]))
            body = parsed_data.get("body")
            if isinstance(body, dict) and body.get("plain"):
                parts.append(str(body["plain"]))
            return " ".join(parts)
        elif category == "image":
            parts = []
            for field in ("camera", "exif"):
                metadata = parsed_data.get(field)
                if isinstance(metadata, dict):
                    parts.extend(
                        f"{key}: {value}"
                        for key, value in metadata.items()
                        if isinstance(value, (str, int, float)) and key != "GPSInfo"
                    )
            gps = parsed_data.get("gps")
            if isinstance(gps, dict) and gps.get("location_string"):
                parts.append(f"GPS: {gps['location_string']}")
            return "\n".join(parts)
        return ""

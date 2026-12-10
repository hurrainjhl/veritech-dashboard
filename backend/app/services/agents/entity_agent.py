"""
Entity Agent
Extracts entities: People, Places, Devices, Emails, IPs, Phone Numbers
Uses NLP (regex + spaCy when available)
"""

import re
import logging
from typing import Dict, Any, List, Set
from .base_agent import BaseAgent

logger = logging.getLogger(__name__)


class EntityAgent(BaseAgent):
    """
    Extracts entities from forensic evidence.
    
    Entity Types:
    - People (names)
    - Emails
    - IP Addresses
    - Phone Numbers
    - Crypto Wallets
    - Device IDs
    """
    
    def __init__(self):
        super().__init__(name="EntityAgent", max_tokens=512)
        
        # Regex patterns for entity extraction
        self.patterns = {
            "email": r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b',
            "ipv4": r'\b(?:\d{1,3}\.){3}\d{1,3}\b',
            "phone": r'\b(?:\+?1[-.]?)?\(?([0-9]{3})\)?[-.]?([0-9]{3})[-.]?([0-9]{4})\b',
            "crypto_btc": r'\b[13][a-km-zA-HJ-NP-Z1-9]{25,34}\b',
            "crypto_eth": r'\b0x[a-fA-F0-9]{40}\b',
            "url": r'https?://(?:[-\w.]|(?:%[\da-fA-F]{2}))+[^\s]*',
        }
    
    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        """
        Extract entities from parsed data.
        
        Args:
            parsed_data: Parsed data from Module 1
            file_category: File category
            
        Returns:
            {
                "entities": {
                    "emails": [...],
                    "ips": [...],
                    "phones": [...],
                    "crypto_wallets": [...],
                    "urls": [...],
                    "people": [...]
                },
                "total_entities": int
            }
        """
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input data")

            source_file = (
                parsed_data.get("source_file")
                or parsed_data.get("metadata", {}).get("file_name")
                or "unknown"
            )

            # Extract text content
            text_content = self._extract_text(parsed_data, file_category)

            if not text_content:
                return self._create_response({
                    "entities": {},
                    "entity_records": [],
                    "source_file": source_file,
                    "total_entities": 0
                }, 0.5, "No text content to analyze")

            # Extract entities
            emails = self._extract_emails(text_content)
            ips = self._extract_ips(text_content)
            phones = self._extract_phones(text_content)
            crypto_wallets = self._extract_crypto_wallets(text_content, source_file=source_file)
            urls = self._extract_urls(text_content)
            people = self._extract_people(text_content)

            entities = {
                "emails": emails,
                "ips": ips,
                "phones": phones,
                "crypto_wallets": crypto_wallets,
                "urls": urls,
                "people": people,
            }

            entity_records: List[Dict[str, Any]] = []
            for person in people:
                entity_records.append({
                    "name": person,
                    "type": "person",
                    "role": "neutral",
                    "source_file": source_file,
                    "attributes": {"category": "Person", "source_file": source_file},
                })
            for email_addr in emails:
                entity_records.append({
                    "name": email_addr,
                    "type": "account",
                    "role": "neutral",
                    "source_file": source_file,
                    "attributes": {"category": "Email", "source_file": source_file},
                })
            for ip_addr in ips:
                entity_records.append({
                    "name": ip_addr,
                    "type": "device",
                    "role": "neutral",
                    "source_file": source_file,
                    "attributes": {"category": "IP Address", "source_file": source_file},
                })
            for phone in phones:
                entity_records.append({
                    "name": phone,
                    "type": "account",
                    "role": "neutral",
                    "source_file": source_file,
                    "attributes": {"category": "Phone", "source_file": source_file},
                })
            for wallet in crypto_wallets:
                entity_records.append({
                    "name": wallet.get("address", ""),
                    "type": "account",
                    "role": "neutral",
                    "source_file": source_file,
                    "attributes": {
                        "category": "Crypto Wallet",
                        "chain": wallet.get("type", "unknown"),
                        "source_file": source_file,
                    },
                })
            for url in urls:
                entity_records.append({
                    "name": url,
                    "type": "account",
                    "role": "neutral",
                    "source_file": source_file,
                    "attributes": {"category": "URL", "source_file": source_file},
                })

            total = sum(len(v) for v in entities.values())

            logger.info(f"[{self.name}] Extracted {total} entities from {source_file}")

            return self._create_response({
                "entities": entities,
                "entity_records": entity_records,
                "source_file": source_file,
                "total_entities": total,
                "text_analyzed_length": len(text_content),
            }, confidence=0.9)

        except Exception as e:
            logger.error(f"[{self.name}] Error: {e}")
            return self._create_response(None, 0.0, str(e))

    def _extract_text(self, parsed_data: Dict[str, Any], category: str) -> str:
        """Extract text content from parsed data."""
        try:
            if category in ("text", "office"):
                if isinstance(parsed_data.get("lines"), list) and parsed_data["lines"]:
                    return "\n".join(str(x) for x in parsed_data["lines"])
                content = parsed_data.get("content")
                if isinstance(content, (dict, list)):
                    import json
                    return json.dumps(content, ensure_ascii=False)
                elif content:
                    return str(content)

            elif category == "email":
                parts = []
                if parsed_data.get("subject"):
                    parts.append(parsed_data["subject"])
                if parsed_data.get("sender", {}).get("email"):
                    parts.append(parsed_data["sender"]["email"])
                if parsed_data.get("body", {}).get("plain"):
                    parts.append(parsed_data["body"]["plain"])
                return " ".join(parts)

            elif category == "image":
                parts = []
                exif = parsed_data.get("exif") or {}
                camera = parsed_data.get("camera") or {}
                gps = parsed_data.get("gps") or {}
                if camera:
                    parts.append(" ".join(str(v) for v in camera.values() if v))
                if gps and gps.get("location_string"):
                    parts.append(f"GPS: {gps['location_string']}")
                if exif:
                    for k, v in exif.items():
                        if k != "GPSInfo" and isinstance(v, (str, int, float)):
                            parts.append(f"{k}: {v}")
                return "\n".join(p for p in parts if p)

            return ""
        except Exception as e:
            logger.warning(f"[{self.name}] Text extraction error: {e}")
            return ""
    
    def _extract_emails(self, text: str) -> List[str]:
        """Extract email addresses."""
        matches = re.findall(self.patterns['email'], text)
        return list(set(matches))[:50]  # Limit to 50 unique emails
    
    def _extract_ips(self, text: str) -> List[str]:
        """Extract and validate IPv4 addresses."""
        matches = re.findall(self.patterns['ipv4'], text)
        valid_ips = []
        
        for ip in set(matches):
            parts = ip.split('.')
            try:
                if all(0 <= int(p) <= 255 for p in parts):
                    valid_ips.append(ip)
            except ValueError:
                continue
        
        return valid_ips[:50]  # Limit to 50
    
    def _extract_phones(self, text: str) -> List[str]:
        """Extract phone numbers."""
        matches = re.findall(self.patterns['phone'], text)
        phones = ['-'.join(match) for match in matches]
        return list(set(phones))[:20]  # Limit to 20
    
    def _extract_crypto_wallets(self, text: str, source_file: str = "unknown") -> List[Dict[str, str]]:
        """Extract cryptocurrency wallet addresses."""
        wallets = []
        
        # Bitcoin addresses
        btc_matches = re.findall(self.patterns['crypto_btc'], text)
        for addr in set(btc_matches):
            wallets.append({"type": "bitcoin", "address": addr, "source_file": source_file})
        
        # Ethereum addresses
        eth_matches = re.findall(self.patterns['crypto_eth'], text)
        for addr in set(eth_matches):
            wallets.append({"type": "ethereum", "address": addr, "source_file": source_file})
        
        return wallets[:20]  # Limit to 20
    
    def _extract_urls(self, text: str) -> List[str]:
        """Extract URLs."""
        matches = re.findall(self.patterns['url'], text)
        return list(set(matches))[:30]  # Limit to 30
    
    def _extract_people(self, text: str) -> List[str]:
        """
        Extract people names (basic implementation).
        Enhanced version would use spaCy NER.
        """
        # Basic pattern: Capitalized words (potential names)
        # This is a placeholder - proper NER would be better
        name_pattern = r'\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b'
        potential_names = re.findall(name_pattern, text)
        
        # Filter out common false positives
        stopwords = {'The', 'This', 'That', 'From', 'Date', 'Subject', 'File', 'User'}
        names = [name for name in set(potential_names) if not any(sw in name for sw in stopwords)]
        
        return names[:30]  # Limit to 30

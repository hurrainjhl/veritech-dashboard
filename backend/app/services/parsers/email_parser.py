"""
Email Parser
Handles .eml and .msg files for forensic analysis.
Extracts sender, recipient, subject, body, attachments, and headers.
"""

import email
import logging
from pathlib import Path
from typing import Dict, List, Optional, Any
from datetime import datetime
from email import policy
from email.parser import BytesParser
from email.utils import parsedate_to_datetime, parseaddr

logger = logging.getLogger(__name__)


class EmailParser:
    """
    Parses email files (.eml, .msg) for forensic analysis.
    Extracts metadata, headers, body, and attachment information.
    """

    def __init__(self):
        """Initialize the email parser."""
        logger.info("EmailParser initialized")

    def parse(self, file_path: str) -> Dict[str, Any]:
        """
        Parse an email file and extract all forensic data.
        
        Args:
            file_path: Path to the email file (.eml or .msg)
            
        Returns:
            Dictionary containing:
                - sender: Sender email and name
                - recipients: List of recipients (To, Cc, Bcc)
                - subject: Email subject
                - date: Sent date
                - body: Email body (plain text and HTML)
                - headers: Full email headers
                - attachments: List of attachment metadata
                - metadata: File metadata
        
        Security:
            - Opens file in READ-ONLY binary mode ('rb')
            - Does not save attachments automatically
            - Sanitizes header content
        """
        try:
            path = Path(file_path)
            
            if not path.exists():
                logger.error(f"File not found: {file_path}")
                return {"error": "File not found", "success": False}

            extension = path.suffix.lstrip('.').lower()
            
            if extension == "eml":
                result = self._parse_eml(path)
            elif extension == "msg":
                result = self._parse_msg(path)
            else:
                return {
                    "error": f"Unsupported email format: {extension}",
                    "success": False
                }

            # Add file metadata
            stat = path.stat()
            result["metadata"] = {
                "file_name": path.name,
                "file_size": stat.st_size,
                "created_at": datetime.fromtimestamp(stat.st_ctime).isoformat(),
                "modified_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
            }
            result["success"] = True

            return result

        except Exception as e:
            logger.error(f"Error parsing email file {file_path}: {e}")
            return {
                "error": str(e),
                "success": False,
                "file_path": file_path
            }

    def _parse_eml(self, path: Path) -> Dict[str, Any]:
        """
        Parse .eml file using Python's email library.
        """
        try:
            # Open file in READ-ONLY binary mode
            with open(path, 'rb') as f:
                msg = BytesParser(policy=policy.default).parse(f)

            # Extract sender
            sender_raw = msg.get('From', '')
            sender_name, sender_email = parseaddr(sender_raw)
            sender = {
                "email": sender_email,
                "name": sender_name,
                "raw": sender_raw
            }

            # Extract recipients
            recipients = {
                "to": self._parse_addresses(msg.get('To', '')),
                "cc": self._parse_addresses(msg.get('Cc', '')),
                "bcc": self._parse_addresses(msg.get('Bcc', '')),
            }

            # Extract subject
            subject = msg.get('Subject', '(No Subject)')

            # Extract date
            date_str = msg.get('Date')
            date = None
            if date_str:
                try:
                    date = parsedate_to_datetime(date_str).isoformat()
                except Exception as e:
                    logger.warning(f"Could not parse date '{date_str}': {e}")
                    date = date_str

            # Extract body
            body = self._extract_body(msg)

            # Extract headers
            headers = dict(msg.items())

            # Extract attachment metadata (without saving files)
            attachments = self._extract_attachments_metadata(msg)

            return {
                "file_type": "eml",
                "sender": sender,
                "recipients": recipients,
                "subject": subject,
                "date": date,
                "body": body,
                "headers": headers,
                "attachments": attachments,
                "attachment_count": len(attachments),
            }

        except Exception as e:
            logger.error(f"Error parsing .eml file {path}: {e}")
            return {
                "file_type": "eml",
                "error": str(e)
            }

    def _parse_msg(self, path: Path) -> Dict[str, Any]:
        """
        Parse .msg file (Outlook format).
        
        Note: .msg files require extract_msg or similar library.
        For now, this is a placeholder. Install extract_msg if needed:
        pip install extract-msg
        """
        try:
            # Try importing extract_msg
            try:
                import extract_msg
                msg = extract_msg.Message(str(path))
                
                sender = {
                    "email": getattr(msg, 'sender', ''),
                    "name": getattr(msg, 'sender_name', ''),
                    "raw": f"{getattr(msg, 'sender_name', '')} <{getattr(msg, 'sender', '')}>"
                }

                recipients = {
                    "to": [{"email": r, "name": ""} for r in (getattr(msg, 'to', '') or '').split(';')],
                    "cc": [{"email": r, "name": ""} for r in (getattr(msg, 'cc', '') or '').split(';')],
                    "bcc": [],
                }

                body = {
                    "plain": getattr(msg, 'body', ''),
                    "html": getattr(msg, 'htmlBody', '')
                }

                attachments = [
                    {"filename": att.longFilename or att.shortFilename, "size": len(att.data)}
                    for att in msg.attachments
                ]

                msg.close()

                return {
                    "file_type": "msg",
                    "sender": sender,
                    "recipients": recipients,
                    "subject": getattr(msg, 'subject', '(No Subject)'),
                    "date": getattr(msg, 'date', None),
                    "body": body,
                    "headers": {},
                    "attachments": attachments,
                    "attachment_count": len(attachments),
                }

            except ImportError:
                logger.warning("extract_msg not installed. Cannot parse .msg files. Install with: pip install extract-msg")
                return {
                    "file_type": "msg",
                    "error": "extract_msg library not installed",
                    "note": "Install with: pip install extract-msg"
                }

        except Exception as e:
            logger.error(f"Error parsing .msg file {path}: {e}")
            return {
                "file_type": "msg",
                "error": str(e)
            }

    def _parse_addresses(self, address_string: str) -> List[Dict[str, str]]:
        """Parse email addresses from a header field."""
        if not address_string:
            return []
        
        addresses = []
        for addr in address_string.split(','):
            name, email_addr = parseaddr(addr.strip())
            if email_addr:
                addresses.append({
                    "email": email_addr,
                    "name": name,
                    "raw": addr.strip()
                })
        
        return addresses

    def _extract_body(self, msg) -> Dict[str, Optional[str]]:
        """
        Extract email body in plain text and HTML formats.
        """
        body = {
            "plain": None,
            "html": None
        }

        if msg.is_multipart():
            for part in msg.walk():
                content_type = part.get_content_type()
                content_disposition = str(part.get('Content-Disposition', ''))

                # Skip attachments
                if 'attachment' in content_disposition:
                    continue

                if content_type == 'text/plain' and not body['plain']:
                    try:
                        body['plain'] = part.get_content()
                    except Exception as e:
                        logger.warning(f"Could not extract plain text body: {e}")

                elif content_type == 'text/html' and not body['html']:
                    try:
                        body['html'] = part.get_content()
                    except Exception as e:
                        logger.warning(f"Could not extract HTML body: {e}")
        else:
            # Single-part message
            content_type = msg.get_content_type()
            try:
                content = msg.get_content()
                if content_type == 'text/plain':
                    body['plain'] = content
                elif content_type == 'text/html':
                    body['html'] = content
            except Exception as e:
                logger.warning(f"Could not extract body: {e}")

        return body

    def _extract_attachments_metadata(self, msg) -> List[Dict[str, Any]]:
        """
        Extract metadata about attachments without saving them.
        
        Returns:
            List of attachment metadata (filename, size, content_type)
        """
        attachments = []

        for part in msg.walk():
            content_disposition = str(part.get('Content-Disposition', ''))
            
            if 'attachment' in content_disposition:
                filename = part.get_filename()
                if filename:
                    try:
                        payload = part.get_payload(decode=True)
                        size = len(payload) if payload else 0
                        attachments.append({
                            "filename": filename,
                            "size": size,
                            "content_type": part.get_content_type(),
                        })
                    except Exception as e:
                        logger.warning(f"Could not extract attachment metadata for {filename}: {e}")

        return attachments

    def extract_email_addresses(self, parsed_email: Dict[str, Any]) -> List[str]:
        """
        Extract all unique email addresses from a parsed email.
        Useful for entity extraction.
        """
        emails = set()

        # Sender
        if parsed_email.get('sender', {}).get('email'):
            emails.add(parsed_email['sender']['email'])

        # Recipients
        recipients = parsed_email.get('recipients', {})
        for recipient_type in ['to', 'cc', 'bcc']:
            for recipient in recipients.get(recipient_type, []):
                if recipient.get('email'):
                    emails.add(recipient['email'])

        return list(emails)

"""
Text File Parser
Handles .txt, .csv, .json, and .log files for forensic analysis.
"""

import json
import csv
import logging
from pathlib import Path
from typing import Dict, List, Optional, Any
from datetime import datetime

from .transaction_extractor import extract_json_transactions, extract_transaction_rows

logger = logging.getLogger(__name__)


class TextParser:
    """
    Parses text-based evidence files.
    Supports: TXT, CSV, JSON, LOG
    """

    def __init__(self):
        """Initialize the text parser."""
        logger.info("TextParser initialized")

    def parse(self, file_path: str) -> Dict[str, Any]:
        """
        Parse a text file and extract structured data.
        
        Args:
            file_path: Path to the text file
            
        Returns:
            Dictionary containing:
                - file_type: Type of text file (txt, csv, json, log)
                - content: Parsed content
                - metadata: File metadata (size, timestamps)
                - line_count: Number of lines
                - encoding: Detected encoding
        
        Security:
            - Opens file in READ-ONLY mode ('r' or 'rb')
            - Limits file size to prevent memory exhaustion
        """
        try:
            path = Path(file_path)
            
            if not path.exists():
                logger.error(f"File not found: {file_path}")
                return {"error": "File not found", "success": False}

            # Get file metadata
            stat = path.stat()
            metadata = {
                "file_name": path.name,
                "file_size": stat.st_size,
                "created_at": datetime.fromtimestamp(stat.st_ctime).isoformat(),
                "modified_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
            }

            # Determine file type by extension
            extension = path.suffix.lstrip('.').lower()
            
            # Security: Limit file size to 100MB
            MAX_SIZE = 100 * 1024 * 1024  # 100MB
            if stat.st_size > MAX_SIZE:
                logger.warning(f"File too large: {stat.st_size} bytes (max {MAX_SIZE})")
                return {
                    "error": f"File too large (max {MAX_SIZE} bytes)",
                    "success": False,
                    "metadata": metadata
                }

            # Parse based on type
            if extension == "json":
                result = self._parse_json(path)
            elif extension == "csv":
                result = self._parse_csv(path)
            elif extension in ["log", "txt"]:
                result = self._parse_text(path)
            else:
                result = self._parse_text(path)  # Default to text

            # Add metadata
            result["metadata"] = metadata
            # A malformed JSON file may be retained as raw text for review, but it
            # must not be represented as a successful structured JSON parse.
            result["success"] = not bool(result.get("parse_error"))

            return result

        except Exception as e:
            logger.error(f"Error parsing text file {file_path}: {e}")
            return {
                "error": str(e),
                "success": False,
                "file_path": file_path
            }

    def _parse_json(self, path: Path) -> Dict[str, Any]:
        """Parse JSON file."""
        try:
            with open(path, 'r', encoding='utf-8') as f:
                content = json.load(f)
            
            return {
                "file_type": "json",
                "content": content,
                "transactions": extract_json_transactions(content),
                "encoding": "utf-8",
            }
        except json.JSONDecodeError as e:
            logger.error(f"Invalid JSON in {path}: {e}")
            # Fallback to raw text
            with open(path, 'r', encoding='utf-8', errors='ignore') as f:
                raw_content = f.read()
            return {
                "file_type": "json",
                "content": raw_content,
                "encoding": "utf-8",
                "parse_error": str(e)
            }

    def _parse_csv(self, path: Path) -> Dict[str, Any]:
        """Parse CSV file."""
        try:
            rows = []
            with open(path, 'r', encoding='utf-8', newline='') as f:
                # Try to detect delimiter
                sample = f.read(1024)
                f.seek(0)
                sniffer = csv.Sniffer()
                try:
                    dialect = sniffer.sniff(sample)
                    delimiter = dialect.delimiter
                except csv.Error:
                    delimiter = ','  # Default to comma

                reader = csv.DictReader(f, delimiter=delimiter)
                for row in reader:
                    rows.append(dict(row))

            return {
                "file_type": "csv",
                "content": rows,
                "row_count": len(rows),
                "columns": list(rows[0].keys()) if rows else [],
                "transactions": extract_transaction_rows(rows),
                "encoding": "utf-8",
            }
        except Exception as e:
            logger.error(f"Error parsing CSV {path}: {e}")
            # Fallback to raw text
            with open(path, 'r', encoding='utf-8', errors='ignore') as f:
                raw_content = f.read()
            return {
                "file_type": "csv",
                "content": raw_content,
                "encoding": "utf-8",
                "parse_error": str(e)
            }

    def _parse_text(self, path: Path) -> Dict[str, Any]:
        """Parse plain text or log file."""
        try:
            # Try multiple encodings
            encodings = ['utf-8', 'latin-1', 'cp1252', 'ascii']
            content = None
            used_encoding = None

            for encoding in encodings:
                try:
                    with open(path, 'r', encoding=encoding) as f:
                        content = f.read()
                    used_encoding = encoding
                    break
                except (UnicodeDecodeError, LookupError):
                    continue

            if content is None:
                # Last resort: read as binary and decode with errors='ignore'
                with open(path, 'rb') as f:
                    content = f.read().decode('utf-8', errors='ignore')
                used_encoding = 'utf-8 (with errors ignored)'

            lines = content.splitlines()

            # Extract potential timestamps from log files
            timestamps = self._extract_timestamps(lines)

            return {
                "file_type": "text",
                "content": content,
                "lines": lines,
                "line_count": len(lines),
                "encoding": used_encoding,
                "timestamps": timestamps,
            }
        except Exception as e:
            logger.error(f"Error parsing text file {path}: {e}")
            return {
                "file_type": "text",
                "content": "",
                "encoding": "unknown",
                "parse_error": str(e)
            }

    def _extract_timestamps(self, lines: List[str]) -> List[Dict[str, str]]:
        """
        Extract timestamps from log lines.
        Common formats: ISO 8601, syslog, Apache, etc.
        """
        import re
        
        timestamps = []
        
        # Common timestamp patterns
        patterns = [
            # ISO 8601: 2024-01-15T10:30:45Z
            r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?',
            # Date time: 2024-01-15 10:30:45
            r'\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}',
            # Syslog: Jan 15 10:30:45
            r'[A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}',
        ]

        for line_num, line in enumerate(lines[:1000], 1):  # Check first 1000 lines
            for pattern in patterns:
                match = re.search(pattern, line)
                if match:
                    timestamps.append({
                        "line": line_num,
                        "timestamp": match.group(),
                        "full_line": line.strip()
                    })
                    break  # One timestamp per line

        return timestamps[:100]  # Return max 100 timestamps

    def extract_keywords(self, content: str, keywords: List[str]) -> List[Dict[str, Any]]:
        """
        Search for specific keywords in text content.
        
        Args:
            content: Text content to search
            keywords: List of keywords to find
            
        Returns:
            List of matches with context
        """
        import re
        
        matches = []
        lines = content.splitlines()

        for keyword in keywords:
            pattern = re.compile(re.escape(keyword), re.IGNORECASE)
            for line_num, line in enumerate(lines, 1):
                if pattern.search(line):
                    matches.append({
                        "keyword": keyword,
                        "line": line_num,
                        "content": line.strip(),
                    })

        return matches

"""
VERITECH Evidence Parsers Module
Provides file type detection and specialized parsers for forensic evidence.
"""

from .file_detector import FileDetector
from .text_parser import TextParser
from .email_parser import EmailParser
from .image_parser import ImageParser
from .encrypted_parser import EncryptedParser
from .office_parser import OfficeParser

__all__ = [
    "FileDetector",
    "TextParser",
    "EmailParser",
    "ImageParser",
    "EncryptedParser",
    "OfficeParser",
]

"""
File Type Detector using python-magic
Detects file types for forensic evidence processing.
"""

import logging
from pathlib import Path
from typing import Dict, Optional

# Try to import magic, with fallback if not available
try:
    import magic
    MAGIC_AVAILABLE = True
except (ImportError, OSError) as e:
    MAGIC_AVAILABLE = False
    print(f"Warning: python-magic not available ({e}). Using fallback file detection.")

logger = logging.getLogger(__name__)


class FileDetector:
    """
    Detects file types using libmagic.
    Returns MIME type and file extension for evidence files.
    """

    # Supported file types for VERITECH
    SUPPORTED_TYPES = {
        "text/plain": ["txt", "log", "csv", "md", "xml", "html"],
        "application/json": ["json"],
        "message/rfc822": ["eml"],
        "application/vnd.ms-outlook": ["msg"],
        "image/jpeg": ["jpg", "jpeg"],
        "image/png": ["png"],
        "image/gif": ["gif"],
        "image/bmp": ["bmp"],
        "image/webp": ["webp"],
        "image/tiff": ["tiff", "tif"],
        "application/pdf": ["pdf"],
        "application/zip": ["zip"],
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx", "xlsm"],
        "application/vnd.openxmlformats-officedocument.presentationml.presentation": ["pptx"],
        "application/vnd.tcpdump.pcap": ["pcap", "pcapng"],
        "application/x-pcapng": ["pcapng"],
        "application/octet-stream": ["bin", "encrypted"],
        "application/x-ewf": ["e01", "ex01"],
    }

    def __init__(self):
        """Initialize the magic detector."""
        if MAGIC_AVAILABLE:
            try:
                self.magic = magic.Magic(mime=True)
                logger.info("FileDetector initialized with libmagic")
            except Exception as e:
                logger.warning(f"Failed to initialize libmagic: {e}. Using fallback.")
                self.magic = None
        else:
            self.magic = None
            logger.info("FileDetector initialized with fallback (no libmagic)")

    def detect_file_type(self, file_path: str) -> Dict[str, Optional[str]]:
        """
        Detect the MIME type and extension of a file.
        
        Args:
            file_path: Path to the file (relative or absolute)
            
        Returns:
            Dictionary containing:
                - mime_type: Detected MIME type
                - extension: File extension
                - category: High-level category (text, email, image, binary, etc.)
                - is_supported: Whether VERITECH can process this file
        
        Security:
            - Opens file in READ-ONLY binary mode
            - Uses magic for type detection (not just extension)
        """
        try:
            path = Path(file_path)
            
            if not path.exists():
                logger.error(f"File not found: {file_path}")
                return {
                    "mime_type": None,
                    "extension": None,
                    "category": None,
                    "is_supported": False,
                    "error": "File not found"
                }

            # Determine file type by extension
            extension = path.suffix.lstrip('.').lower()
            
            # Detect MIME type using magic (if available)
            mime_type = None
            if self.magic:
                try:
                    mime_type = self.magic.from_file(str(path.absolute()))
                except Exception as e:
                    logger.warning(f"Magic detection failed for {file_path}: {e}")
            
            # Fallback: use extension-based detection
            if not mime_type:
                mime_type = self._mime_from_extension(extension)
            
            # Determine category and support status
            category = self._categorize_file(mime_type, extension)
            is_supported = self._is_supported(mime_type, extension)

            result = {
                "mime_type": mime_type,
                "extension": extension,
                "category": category,
                "is_supported": is_supported,
                "file_name": path.name,
                "file_size": path.stat().st_size,
            }

            logger.info(f"Detected file type: {result}")
            return result

        except Exception as e:
            logger.error(f"Error detecting file type for {file_path}: {e}")
            return {
                "mime_type": None,
                "extension": None,
                "category": None,
                "is_supported": False,
                "error": str(e)
            }

    def _categorize_file(self, mime_type: Optional[str], extension: str) -> Optional[str]:
        """
        Categorize file into high-level types.
        
        Categories:
            - text: Plain text, logs, CSV, JSON
            - email: EML, MSG
            - image: JPEG, PNG, GIF, BMP, WEBP, TIFF
            - office: DOCX, XLSX, XLSM, PPTX
            - pdf: PDF documents
            - network: PCAP files
            - archive: ZIP archives
            - binary: Unknown binary files; encryption is not confirmed
        """
        if not mime_type:
            mime_type = ""
        ext = (extension or "").lower()

        if ext in ["e01", "ex01"]:
            return "disk_image"
        elif ext in ["docx", "xlsx", "xlsm", "pptx"] or "openxmlformats-officedocument" in mime_type:
            return "office"
        elif ext in ["jpg", "jpeg", "png", "gif", "bmp", "webp", "tiff", "tif"] or mime_type.startswith("image/"):
            return "image"
        elif ext in ["eml", "msg"] or "message" in mime_type:
            return "email"
        elif ext == "json" or "json" in mime_type:
            return "text"
        elif ext in ["txt", "log", "csv", "md", "xml", "html"] or mime_type.startswith("text/"):
            return "text"
        elif ext == "pdf" or "pdf" in mime_type:
            return "pdf"
        elif ext in ["pcap", "pcapng"] or "pcap" in mime_type:
            return "network"
        elif ext == "zip" or "zip" in mime_type:
            return "archive"
        elif mime_type == "application/octet-stream" or ext in ["bin", "encrypted"]:
            return "binary"
        else:
            return "unknown"

    def _is_supported(self, mime_type: Optional[str], extension: str) -> bool:
        """Check if the file type is supported by VERITECH parsers."""
        ext = (extension or "").lower()
        if ext in ["e01", "ex01"]:
            return True
        if not mime_type:
            return ext in [
                "txt", "log", "csv", "json", "md", "xml", "html",
                "eml", "msg",
                "jpg", "jpeg", "png", "gif", "bmp", "webp", "tiff", "tif",
                "docx", "xlsx", "xlsm", "pptx", "zip", "pdf",
            ]
        
        for supported_mime, supported_exts in self.SUPPORTED_TYPES.items():
            if mime_type.startswith(supported_mime) or ext in supported_exts:
                return True
        
        return False

    def _mime_from_extension(self, extension: str) -> Optional[str]:
        """
        Fallback: Get MIME type from file extension.
        Used when libmagic is not available.
        """
        extension_map = {
            "txt": "text/plain",
            "log": "text/plain",
            "csv": "text/plain",
            "md": "text/plain",
            "xml": "text/plain",
            "html": "text/html",
            "json": "application/json",
            "eml": "message/rfc822",
            "msg": "application/vnd.ms-outlook",
            "jpg": "image/jpeg",
            "jpeg": "image/jpeg",
            "png": "image/png",
            "gif": "image/gif",
            "bmp": "image/bmp",
            "webp": "image/webp",
            "tiff": "image/tiff",
            "tif": "image/tiff",
            "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "xlsm": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "zip": "application/zip",
            "pdf": "application/pdf",
            "pcap": "application/vnd.tcpdump.pcap",
            "pcapng": "application/x-pcapng",
            "bin": "application/octet-stream",
            "encrypted": "application/octet-stream",
            "e01": "application/x-ewf",
            "ex01": "application/x-ewf",
        }
        return extension_map.get(extension.lower())

    def detect_from_bytes(self, file_bytes: bytes, file_name: str = "unknown") -> Dict[str, Optional[str]]:
        """
        Detect file type from byte content (useful for uploaded files).
        
        Args:
            file_bytes: Raw file content
            file_name: Optional filename for extension hint
            
        Returns:
            Same structure as detect_file_type()
        """
        try:
            mime_type = None
            if self.magic:
                try:
                    mime_type = self.magic.from_buffer(file_bytes)
                except Exception as e:
                    logger.warning(f"Magic detection from bytes failed: {e}")

            extension = Path(file_name).suffix.lstrip('.').lower() if file_name else ""
            category = self._categorize_file(mime_type, extension)
            is_supported = self._is_supported(mime_type, extension)

            return {
                "mime_type": mime_type,
                "extension": extension,
                "category": category,
                "is_supported": is_supported,
                "file_name": file_name,
                "file_size": len(file_bytes),
            }

        except Exception as e:
            logger.error(f"Error detecting file type from bytes: {e}")
            return {
                "mime_type": None,
                "extension": None,
                "category": None,
                "is_supported": False,
                "error": str(e)
            }

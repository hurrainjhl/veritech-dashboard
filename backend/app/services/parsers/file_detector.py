"""
Content-aware file identification for VERITECH evidence ingestion.

Detection is deliberately separate from parsing. A recognized format may still be
unsupported by the current parser set, and high entropy is never treated as proof
of encryption.
"""

import importlib.util
import json
import logging
import mimetypes
import zipfile
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

try:
    import magic
    MAGIC_AVAILABLE = True
except (ImportError, OSError) as exc:
    MAGIC_AVAILABLE = False
    logging.getLogger(__name__).warning(
        "python-magic/libmagic unavailable; signature and text heuristics will be used: %s",
        exc,
    )

logger = logging.getLogger(__name__)


class FileDetector:
    """Identify evidence formats using signatures and bounded content inspection."""

    SAMPLE_SIZE = 64 * 1024

    # These formats have an existing parser/processing route in the current backend.
    PARSER_SUPPORTED_CATEGORIES = {
        "text", "email", "image", "office", "archive", "disk_image", "binary"
    }

    EXTENSION_FORMATS = {
        "txt": {"text/plain"}, "log": {"text/plain"}, "csv": {"text/csv", "text/plain"},
        "md": {"text/markdown", "text/plain"}, "xml": {"application/xml", "text/xml", "text/plain"},
        "html": {"text/html", "text/plain"}, "json": {"application/json", "text/plain"},
        "eml": {"message/rfc822"}, "msg": {"application/vnd.ms-outlook", "application/x-ole-storage"},
        "jpg": {"image/jpeg"}, "jpeg": {"image/jpeg"}, "png": {"image/png"},
        "gif": {"image/gif"}, "bmp": {"image/bmp"}, "webp": {"image/webp"},
        "tif": {"image/tiff"}, "tiff": {"image/tiff"},
        "docx": {"application/vnd.openxmlformats-officedocument.wordprocessingml.document"},
        "xlsx": {"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"},
        "xlsm": {"application/vnd.ms-excel.sheet.macroenabled.12"},
        "pptx": {"application/vnd.openxmlformats-officedocument.presentationml.presentation"},
        "zip": {"application/zip"}, "pdf": {"application/pdf"},
        "pcap": {"application/vnd.tcpdump.pcap"}, "pcapng": {"application/x-pcapng"},
        "e01": {"application/x-ewf"}, "ex01": {"application/x-ewf"},
        "bin": {"application/octet-stream"}, "encrypted": {"application/octet-stream"},
    }

    SIGNATURES = (
        (b"\x89PNG\r\n\x1a\n", "image/png", "png", "image"),
        (b"\xff\xd8\xff", "image/jpeg", "jpeg", "image"),
        (b"GIF87a", "image/gif", "gif", "image"),
        (b"GIF89a", "image/gif", "gif", "image"),
        (b"BM", "image/bmp", "bmp", "image"),
        (b"II*\x00", "image/tiff", "tiff", "image"),
        (b"MM\x00*", "image/tiff", "tiff", "image"),
        (b"%PDF-", "application/pdf", "pdf", "pdf"),
        (b"\xd4\xc3\xb2\xa1", "application/vnd.tcpdump.pcap", "pcap", "network"),
        (b"\xa1\xb2\xc3\xd4", "application/vnd.tcpdump.pcap", "pcap", "network"),
        (b"\x4d\x3c\xb2\xa1", "application/vnd.tcpdump.pcap", "pcap", "network"),
        (b"\xa1\xb2\x3c\x4d", "application/vnd.tcpdump.pcap", "pcap", "network"),
        (b"\x0a\x0d\x0d\x0a", "application/x-pcapng", "pcapng", "network"),
        (b"EVF\x09\x0d\x0a\xff\x00", "application/x-ewf", "e01", "disk_image"),
        (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", "application/x-ole-storage", "ole", "container"),
    )

    def __init__(self, check_runtime_dependencies: bool = False):
        # API upload validation can run on a different host from the Celery worker.
        # Runtime dependency checks therefore belong to the worker's parser pass.
        self.check_runtime_dependencies = check_runtime_dependencies
        self.magic = None
        if MAGIC_AVAILABLE:
            try:
                self.magic = magic.Magic(mime=True)
            except Exception as exc:
                logger.warning("Could not initialize libmagic; continuing with signatures: %s", exc)

    def detect_file_type(self, file_path: str) -> Dict[str, Any]:
        """Identify a file from a bounded content sample and optional libmagic result."""
        path = Path(file_path)
        if not path.exists() or not path.is_file():
            return self._error_result(path, "File not found or not a regular file")
        try:
            size = path.stat().st_size
            with path.open("rb") as stream:
                sample = stream.read(self.SAMPLE_SIZE)
            magic_mime = self._magic_from_buffer(sample)
            zip_format = self._identify_zip_container(path) if sample.startswith(b"PK") else None
            return self._identify(sample, path.name, size, magic_mime, zip_format)
        except OSError as exc:
            logger.exception("Unable to inspect evidence file %s", path)
            return self._error_result(path, str(exc))

    def detect_from_bytes(self, file_bytes: bytes, file_name: str = "unknown") -> Dict[str, Any]:
        """Identify in-memory bytes using the same rules as path-based detection."""
        if not isinstance(file_bytes, (bytes, bytearray)):
            return self._error_result(Path(file_name), "Input must be bytes")
        sample = bytes(file_bytes[: self.SAMPLE_SIZE])
        magic_mime = self._magic_from_buffer(sample)
        zip_format = self._identify_zip_bytes(bytes(file_bytes)) if sample.startswith(b"PK") else None
        return self._identify(sample, file_name, len(file_bytes), magic_mime, zip_format)

    def _identify(
        self,
        sample: bytes,
        file_name: str,
        file_size: int,
        magic_mime: Optional[str],
        zip_format: Optional[Tuple[str, str, str]],
    ) -> Dict[str, Any]:
        extension = Path(file_name).suffix.lstrip(".").lower() if file_name else ""
        if file_size == 0:
            return self._result(
                file_name, file_size, extension, None, None, "unknown", False,
                "corrupt", "empty_file", "Evidence file is empty",
            )

        signature = self._signature_from_bytes(sample)
        if zip_format:
            signature = zip_format
        if signature is None and self._is_truncated_signature(sample):
            return self._result(
                file_name, file_size, extension, magic_mime, None, "unknown", False,
                "corrupt", "truncated_signature",
                "A recognized format signature is present but the sample is too short to validate its required header.",
            )
        if signature is None and sample.startswith(b"PK"):
            return self._result(
                file_name, file_size, extension, magic_mime, None, "unknown", False,
                "corrupt", "invalid_zip_container",
                "File begins with a ZIP container signature but its central directory/package could not be read.",
            )
        if signature is None:
            signature = self._identify_text(sample)

        if signature is None:
            # A known-format extension with incompatible bytes is a mismatch, not a
            # reason to trust the filename. Generic .bin names remain unknown.
            if extension in self.EXTENSION_FORMATS and extension not in ("bin", "encrypted"):
                return self._result(
                    file_name, file_size, extension, magic_mime, None, "unknown", False,
                    "type_mismatch", "extension_without_matching_content",
                    f"Filename extension .{extension} claims a known format, but the content did not validate as that format.",
                )
            return self._result(
                file_name, file_size, extension, magic_mime, None, "unknown", False,
                "unknown", "no_validated_signature",
                "Content format could not be identified; encryption is not inferred.",
            )

        detected_mime, detected_format, category = signature
        if category == "container" and extension == "msg":
            detected_mime, detected_format, category = "application/vnd.ms-outlook", "msg", "email"
        extension_matches = self._extension_matches(extension, detected_mime, detected_format, category)
        mime_matches = self._mime_compatible(magic_mime, detected_mime, category)

        missing_e01_dependencies = (
            self._missing_e01_dependencies()
            if detected_format in ("e01", "ex01") and self.check_runtime_dependencies
            else []
        )
        if extension and not extension_matches:
            status = "type_mismatch"
            detail = f"Filename extension .{extension} conflicts with detected {detected_format} content."
        elif magic_mime and not mime_matches:
            status = "type_mismatch"
            detail = f"libmagic MIME {magic_mime} conflicts with content signature {detected_mime}."
        elif missing_e01_dependencies:
            missing = ", ".join(missing_e01_dependencies)
            status = "unsupported"
            detail = (
                "E01/EWF content was identified, but this worker runtime is missing "
                f"required forensic dependencies: {missing}. Configure the E01-capable "
                "Linux worker before scheduling disk-image extraction."
            )
        elif detected_format in ("e01", "ex01"):
            status = "identified"
            detail = (
                "E01/EWF signature identified; the assigned processing worker must verify "
                "native extraction dependencies before parsing."
            )
        elif category not in self.PARSER_SUPPORTED_CATEGORIES:
            status = "unsupported"
            detail = f"Format {detected_format} is identified but no compatible parser is currently registered."
        else:
            status = "identified"
            detail = "Content identification completed; parser support is available for this category."

        parser_supported = status == "identified"
        return {
            "mime_type": detected_mime,
            "magic_mime_type": magic_mime,
            "extension": extension,
            "detected_format": detected_format,
            "signature": detected_format if detected_format not in ("text", "email") else "content_heuristic",
            "category": category,
            "is_supported": parser_supported,
            "parser_supported": parser_supported,
            "validation_status": status,
            "identification_basis": "signature" if detected_format not in ("text", "email") else "bounded_text_heuristic",
            "extension_matches": extension_matches if extension else None,
            "mime_matches_signature": mime_matches if magic_mime else None,
            "validation_details": detail,
            "file_name": file_name,
            "file_size": file_size,
        }

    @staticmethod
    def _missing_e01_dependencies() -> list:
        """Return missing native EWF/filesystem bindings for this worker runtime."""
        missing = []
        for module_name in ("pyewf", "pytsk3"):
            try:
                if importlib.util.find_spec(module_name) is None:
                    missing.append(module_name)
            except (ImportError, ValueError):
                missing.append(module_name)
        return missing

    @classmethod
    def _is_truncated_signature(cls, data: bytes) -> bool:
        if not data:
            return False

        # A short prefix of a known magic value is evidence of a truncated
        # instance of that format. Require four bytes to avoid treating
        # incidental one- or two-byte content as a format signature.
        if len(data) >= 4 and any(
            signature.startswith(data)
            for signature, _mime, _fmt, _category in cls.SIGNATURES
        ):
            return True

        return (
            (data.startswith(b"\x89PNG\r\n\x1a\n") and len(data) < 24)
            or (data.startswith(b"\xff\xd8\xff") and len(data) < 4)
            or (data.startswith(b"\x0a\x0d\x0d\x0a") and len(data) < 12)
            or (data.startswith(b"BM") and len(data) < 26)
            or (
                data.startswith((
                    b"\xd4\xc3\xb2\xa1", b"\xa1\xb2\xc3\xd4",
                    b"\x4d\x3c\xb2\xa1", b"\xa1\xb2\x3c\x4d",
                ))
                and len(data) < 24
            )
        )

    def _signature_from_bytes(self, data: bytes) -> Optional[Tuple[str, str, str]]:
        for signature, mime, fmt, category in self.SIGNATURES:
            if data.startswith(signature):
                # BMP's two-byte marker is too weak by itself; validate the DIB header.
                if fmt == "bmp":
                    if len(data) < 26:
                        return None
                    dib_header_size = int.from_bytes(data[14:18], "little")
                    if dib_header_size not in (12, 40, 52, 56, 108, 124):
                        return None
                # A bare/truncated magic prefix is not sufficient for these formats.
                if fmt == "png" and len(data) < 24:
                    return None
                if fmt == "jpeg" and len(data) < 4:
                    return None
                if fmt == "pcap" and len(data) < 24:
                    return None
                if fmt == "pcapng" and len(data) < 12:
                    return None
                return mime, fmt, category
        if data.startswith(b"RIFF") and len(data) >= 12 and data[8:12] == b"WEBP":
            return "image/webp", "webp", "image"
        return None

    def _identify_zip_container(self, path: Path) -> Optional[Tuple[str, str, str]]:
        try:
            with zipfile.ZipFile(path, "r") as archive:
                names = set(archive.namelist())
                if "[Content_Types].xml" in names:
                    if any(name.startswith("word/") for name in names):
                        return "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx", "office"
                    if any(name.startswith("xl/") for name in names):
                        return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx", "office"
                    if any(name.startswith("ppt/") for name in names):
                        return "application/vnd.openxmlformats-officedocument.presentationml.presentation", "pptx", "office"
                return "application/zip", "zip", "archive"
        except (zipfile.BadZipFile, OSError, ValueError):
            return None

    def _identify_zip_bytes(self, data: bytes) -> Optional[Tuple[str, str, str]]:
        try:
            import io
            with zipfile.ZipFile(io.BytesIO(data), "r") as archive:
                names = set(archive.namelist())
                if "[Content_Types].xml" in names:
                    if any(name.startswith("word/") for name in names):
                        return "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx", "office"
                    if any(name.startswith("xl/") for name in names):
                        return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx", "office"
                    if any(name.startswith("ppt/") for name in names):
                        return "application/vnd.openxmlformats-officedocument.presentationml.presentation", "pptx", "office"
                return "application/zip", "zip", "archive"
        except (zipfile.BadZipFile, OSError, ValueError):
            return None

    def _identify_text(self, sample: bytes) -> Optional[Tuple[str, str, str]]:
        if not sample or b"\x00" in sample:
            return None
        try:
            if sample.startswith((b"\xff\xfe", b"\xfe\xff")):
                decoded = sample.decode("utf-16", errors="strict")
            else:
                decoded = sample.decode("utf-8-sig", errors="strict")
        except UnicodeDecodeError:
            return None
        if not decoded.strip():
            return None
        printable = sum(ch.isprintable() or ch in "\r\n\t\f" for ch in decoded) / max(1, len(decoded))
        if printable < 0.85:
            return None
        if self._looks_like_email(decoded):
            return "message/rfc822", "eml", "email"
        return "text/plain", "text", "text"

    @staticmethod
    def _looks_like_email(decoded: str) -> bool:
        """Require a plausible RFC 5322 header block, not isolated words like Date:."""
        lines = decoded.splitlines()
        if not lines:
            return False

        # RFC-style headers must begin at the start of the document and terminate
        # with a blank line before the message body. A date field in ordinary
        # notes, logs or reports is not sufficient evidence of an email.
        header_lines = []
        found_separator = False
        for line in lines[:50]:
            if not line.strip():
                found_separator = True
                break
            if line.startswith((" ", "\\t")) and header_lines:
                continue  # folded continuation of the preceding header
            if ":" not in line:
                return False
            name, value = line.split(":", 1)
            if not name or not name.replace("-", "").isalnum() or not value.strip():
                return False
            header_lines.append(name.strip().lower())

        if not found_separator:
            return False

        unique_headers = set(header_lines)
        anchor_headers = {"from", "sender", "subject", "return-path", "received"}
        return len(unique_headers) >= 2 and bool(unique_headers & anchor_headers)

    def _extension_matches(self, extension: str, mime: str, fmt: str, category: str) -> bool:
        if not extension:
            return True
        expected = self.EXTENSION_FORMATS.get(extension)
        if extension == "xlsm" and category == "office" and fmt == "xlsx":
            return True
        if expected:
            # A text heuristic must not override a known binary/container extension.
            # Text extensions already declare their accepted MIME types explicitly.
            return mime in expected
        # Do not treat an unrecognized extension as a mismatch; the content may still be identified.
        return True

    @staticmethod
    def _mime_compatible(magic_mime: Optional[str], signature_mime: str, category: str) -> bool:
        if not magic_mime or magic_mime in ("application/octet-stream", "application/x-empty"):
            return True
        if magic_mime == signature_mime:
            return True
        if category == "text" and (
            magic_mime.startswith("text/")
            or magic_mime in ("application/json", "application/xml", "text/xml")
        ):
            return True
        if category == "email" and (
            magic_mime.startswith("text/")
            or magic_mime in ("application/x-ole-storage", "application/vnd.ms-outlook")
        ):
            return True
        if category == "office" and (
            "openxmlformats-officedocument" in magic_mime
            or magic_mime in ("application/zip", "application/x-zip-compressed")
        ):
            return True
        if category == "archive" and magic_mime in ("application/zip", "application/x-zip-compressed"):
            return True
        return False

    def _magic_from_buffer(self, sample: bytes) -> Optional[str]:
        if not self.magic or not sample:
            return None
        try:
            return self.magic.from_buffer(sample)
        except Exception as exc:
            logger.debug("libmagic buffer detection failed: %s", exc)
            return None

    @staticmethod
    def _error_result(path: Path, error: str) -> Dict[str, Any]:
        return {
            "mime_type": None, "magic_mime_type": None, "extension": path.suffix.lstrip(".").lower(),
            "detected_format": None, "signature": None, "category": "unknown",
            "is_supported": False, "parser_supported": False, "validation_status": "failed",
            "identification_basis": None, "extension_matches": None,
            "mime_matches_signature": None, "validation_details": error,
            "file_name": path.name, "file_size": None, "error": error,
        }

    @staticmethod
    def _result(
        file_name: str, file_size: int, extension: str, mime: Optional[str],
        fmt: Optional[str], category: str, supported: bool, status: str,
        basis: str, details: str,
    ) -> Dict[str, Any]:
        return {
            "mime_type": mime, "magic_mime_type": None, "extension": extension,
            "detected_format": fmt, "signature": None, "category": category,
            "is_supported": supported, "parser_supported": supported,
            "validation_status": status, "identification_basis": basis,
            "extension_matches": None, "mime_matches_signature": None,
            "validation_details": details, "file_name": file_name, "file_size": file_size,
        }

    # Backwards-compatible helpers retained for older call sites.
    def _categorize_file(self, mime_type: Optional[str], extension: str) -> Optional[str]:
        if mime_type and mime_type.startswith("image/"):
            return "image"
        if mime_type == "application/pdf":
            return "pdf"
        if mime_type in ("application/zip", "application/x-zip-compressed"):
            return "archive"
        if mime_type and mime_type.startswith("text/"):
            return "text"
        return "unknown"

    def _is_supported(self, mime_type: Optional[str], extension: str) -> bool:
        # Legacy helper now deliberately avoids extension-only support claims.
        return False

    def _mime_from_extension(self, extension: str) -> Optional[str]:
        return mimetypes.types_map.get("." + extension.lower())

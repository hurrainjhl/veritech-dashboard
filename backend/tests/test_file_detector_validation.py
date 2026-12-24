"""Content-identification regression tests for the evidence detector."""

import tempfile
import unittest
import zipfile
from pathlib import Path

from app.services.parsers.file_detector import FileDetector


class FileDetectorValidationTests(unittest.TestCase):
    def setUp(self):
        self.detector = FileDetector()
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def write(self, name, data):
        path = self.root / name
        path.write_bytes(data)
        return path

    def test_png_is_identified_from_signature(self):
        # PNG signature + minimal IHDR-shaped prefix for bounded identification.
        data = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\x0dIHDR" + b"\x00" * 12
        result = self.detector.detect_file_type(str(self.write("image.png", data)))
        self.assertEqual(result["detected_format"], "png")
        self.assertEqual(result["category"], "image")
        self.assertEqual(result["validation_status"], "identified")

    def test_misleading_extension_is_type_mismatch(self):
        data = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\x0dIHDR" + b"\x00" * 12
        result = self.detector.detect_file_type(str(self.write("renamed.pdf", data)))
        self.assertEqual(result["validation_status"], "type_mismatch")
        self.assertFalse(result["parser_supported"])

    def test_known_extension_without_matching_content_is_mismatch(self):
        result = self.detector.detect_from_bytes(b"this is not a PDF", "evidence.pdf")
        self.assertEqual(result["validation_status"], "type_mismatch")
        self.assertFalse(result["is_supported"])

    def test_text_content_cannot_override_binary_or_container_extensions(self):
        fixtures = (
            ("evidence.pdf", b"plain text content"),
            ("image.png", b"plain text content"),
            ("archive.zip", b"plain text content"),
        )
        for filename, data in fixtures:
            with self.subTest(filename=filename):
                result = self.detector.detect_from_bytes(data, filename)
                self.assertEqual(result["validation_status"], "type_mismatch")
                self.assertFalse(result["is_supported"])

    def test_pdf_is_identified_but_unsupported_without_pdf_parser(self):
        result = self.detector.detect_from_bytes(b"%PDF-1.7\n%fixture", "document.pdf")
        self.assertEqual(result["detected_format"], "pdf")
        self.assertEqual(result["validation_status"], "unsupported")
        self.assertFalse(result["is_supported"])

    def test_zip_archive_is_supported(self):
        path = self.root / "bundle.zip"
        with zipfile.ZipFile(path, "w") as archive:
            archive.writestr("notes.txt", "forensic fixture")
        result = self.detector.detect_file_type(str(path))
        self.assertEqual(result["detected_format"], "zip")
        self.assertEqual(result["validation_status"], "identified")
        self.assertTrue(result["parser_supported"])

    def test_malformed_zip_container_is_corrupt(self):
        result = self.detector.detect_from_bytes(b"PK\x03\x04truncated", "broken.zip")
        self.assertEqual(result["validation_status"], "corrupt")
        self.assertFalse(result["is_supported"])

    def test_json_extension_and_content_are_compatible(self):
        result = self.detector.detect_from_bytes(b'{"event": "login"}', "events.json")
        self.assertEqual(result["category"], "text")
        self.assertEqual(result["validation_status"], "identified")

    def test_truncated_png_signature_is_corrupt(self):
        result = self.detector.detect_from_bytes(b"\x89PNG\r\n\x1a\n", "short.png")
        self.assertEqual(result["validation_status"], "corrupt")
        self.assertFalse(result["is_supported"])

    def test_partial_png_signature_is_corrupt(self):
        # Four bytes of PNG magic identify a truncated prefix, not a valid PNG.
        result = self.detector.detect_from_bytes(b"\x89PNG", "truncated.png")
        self.assertEqual(result["validation_status"], "corrupt")
        self.assertEqual(result["identification_basis"], "truncated_signature")
        self.assertFalse(result["is_supported"])

    def test_empty_file_is_corrupt(self):
        result = self.detector.detect_file_type(str(self.write("empty.txt", b"")))
        self.assertEqual(result["validation_status"], "corrupt")
        self.assertFalse(result["is_supported"])

    def test_text_is_identified_from_content(self):
        result = self.detector.detect_from_bytes(b"2026-12-25 login succeeded\n", "events.log")
        self.assertEqual(result["category"], "text")
        self.assertEqual(result["validation_status"], "identified")

    def test_unknown_binary_is_not_called_encrypted(self):
        result = self.detector.detect_from_bytes(bytes(range(256)) * 4, "unknown.bin")
        self.assertEqual(result["validation_status"], "unknown")
        self.assertEqual(result["category"], "unknown")
        self.assertFalse(result["is_supported"])

    def test_missing_file_is_failed(self):
        result = self.detector.detect_file_type(str(self.root / "missing.txt"))
        self.assertEqual(result["validation_status"], "failed")
        self.assertFalse(result["is_supported"])


if __name__ == "__main__":
    unittest.main()

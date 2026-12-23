"""Read-only E01/EWF disk image inspection and bounded filesystem extraction.

Optional runtime dependencies:
  - pyewf (libewf Python bindings)
  - pytsk3 (The Sleuth Kit Python bindings)

The source image is opened read-only. Extraction is bounded to avoid unexpectedly
materializing hundreds of gigabytes on the analysis host.
"""
from __future__ import annotations

import hashlib
import logging
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

DEFAULT_MAX_FILES = int(os.getenv("VERITECH_E01_MAX_FILES", "5000"))
DEFAULT_MAX_EXTRACTED_BYTES = int(os.getenv("VERITECH_E01_MAX_EXTRACTED_BYTES", str(2 * 1024 * 1024 * 1024)))
READ_CHUNK_SIZE = 1024 * 1024


class E01DependencyError(RuntimeError):
    """Raised when optional EWF or filesystem libraries are unavailable."""


class _EwfImageInfo:
    """Adapter exposing a libewf handle as a Sleuth Kit image object."""

    def __new__(cls, handle, pytsk3):
        class EwfImgInfo(pytsk3.Img_Info):
            def __init__(self, ewf_handle):
                self._ewf_handle = ewf_handle
                super().__init__(url="", type=pytsk3.TSK_IMG_TYPE_EXTERNAL)

            def read(self, offset, size):
                self._ewf_handle.seek(offset)
                return self._ewf_handle.read(size)

            def get_size(self):
                return self._ewf_handle.get_media_size()

        return EwfImgInfo(handle)


class E01DiskImageParser:
    """Extract allocated filesystem files from E01 images using bounded streaming."""

    def __init__(
        self,
        max_files: int = DEFAULT_MAX_FILES,
        max_extracted_bytes: int = DEFAULT_MAX_EXTRACTED_BYTES,
        include_deleted: bool = False,
    ):
        self.max_files = max_files
        self.max_extracted_bytes = max_extracted_bytes
        self.include_deleted = include_deleted

    @staticmethod
    def is_e01(path: str) -> bool:
        return Path(path).suffix.lower() in {".e01", ".ex01"}

    def extract(self, image_path: str, output_dir: str) -> Dict[str, Any]:
        path = Path(image_path)
        if not path.is_file():
            raise FileNotFoundError(f"E01 evidence image not found: {image_path}")
        if not self.is_e01(str(path)):
            raise ValueError("E01DiskImageParser only accepts .E01/.Ex01 images")

        try:
            import pyewf
        except ImportError as exc:
            raise E01DependencyError(
                "E01 support is unavailable: install the libewf Python bindings (pyewf). "
                "The original image has been preserved; no fallback binary parsing was attempted."
            ) from exc
        try:
            import pytsk3
        except ImportError as exc:
            raise E01DependencyError(
                "Filesystem extraction is unavailable: install The Sleuth Kit Python bindings (pytsk3)."
            ) from exc

        os.makedirs(output_dir, exist_ok=True)
        segments = pyewf.glob(str(path))
        if not segments:
            raise ValueError("No EWF segments found for this E01 image")

        handle = pyewf.handle()
        extracted_files: List[Dict[str, Any]] = []
        partitions: List[Dict[str, Any]] = []
        errors: List[str] = []
        total_bytes = 0
        truncated = False

        try:
            handle.open(segments)
            image_size = int(handle.get_media_size())
            image_info = _EwfImageInfo(handle, pytsk3)

            try:
                volume = pytsk3.Volume_Info(image_info)
                sector_size = int(getattr(volume.info, "block_size", 512) or 512)
                partition_items = list(volume)
                for partition in partition_items:
                    desc = partition.desc.decode("utf-8", "replace") if isinstance(partition.desc, bytes) else str(partition.desc)
                    item = {
                        "address": int(partition.addr),
                        "start_sector": int(partition.start),
                        "length_sectors": int(partition.len),
                        "description": desc,
                    }
                    partitions.append(item)
            except Exception as exc:
                logger.info("No readable partition table in %s: %s", path.name, exc)
                sector_size = 512
                partition_items = []

            targets = [
                p for p in partition_items
                if int(getattr(p, "len", 0)) > 0
                and "unallocated" not in str(getattr(p, "desc", "")).lower()
            ]
            if not targets:
                targets = [None]  # Try a filesystem directly at byte offset zero.

            def safe_output_path(relative_path: str) -> str:
                normalized = relative_path.replace("\\", "/").lstrip("/")
                parts = [part for part in normalized.split("/") if part not in ("", ".", "..")]
                if not parts:
                    parts = ["unnamed"]
                candidate = os.path.abspath(os.path.join(output_dir, *parts))
                root = os.path.abspath(output_dir)
                if os.path.commonpath([candidate, root]) != root:
                    raise ValueError("Filesystem entry escaped extraction directory")
                return candidate

            def walk_directory(fs, directory, prefix: str, partition_label: str):
                nonlocal total_bytes, truncated
                for entry in directory:
                    if len(extracted_files) >= self.max_files or total_bytes >= self.max_extracted_bytes:
                        truncated = True
                        return
                    try:
                        name_raw = entry.info.name.name
                        name = name_raw.decode("utf-8", "replace") if isinstance(name_raw, bytes) else str(name_raw)
                        if name in ("", ".", ".."):
                            continue
                        meta = entry.info.meta
                        if meta is None:
                            continue
                        if not self.include_deleted and not (meta.flags & pytsk3.TSK_FS_META_FLAG_ALLOC):
                            continue
                        entry_path = f"{prefix}/{name}" if prefix else name

                        if meta.type == pytsk3.TSK_FS_META_TYPE_DIR:
                            try:
                                child = fs.open_dir(inode=meta.addr)
                                walk_directory(fs, child, entry_path, partition_label)
                            except Exception as exc:
                                errors.append(f"{partition_label}:{entry_path}: {exc}")
                            continue

                        if meta.type != pytsk3.TSK_FS_META_TYPE_REG:
                            continue

                        file_size = int(meta.size or 0)
                        if file_size < 0:
                            continue
                        remaining = self.max_extracted_bytes - total_bytes
                        if remaining <= 0:
                            truncated = True
                            return
                        bytes_to_copy = min(file_size, remaining)
                        destination = safe_output_path(os.path.join(partition_label, entry_path))
                        os.makedirs(os.path.dirname(destination), exist_ok=True)
                        file_obj = fs.open(inode=meta.addr)
                        written = 0
                        file_hash = hashlib.sha256()
                        with open(destination, "xb") as output:
                            while written < bytes_to_copy:
                                chunk_size = min(READ_CHUNK_SIZE, bytes_to_copy - written)
                                chunk = file_obj.read_random(written, chunk_size)
                                if not chunk:
                                    break
                                output.write(chunk)
                                file_hash.update(chunk)
                                written += len(chunk)
                        total_bytes += written
                        try:
                            os.chmod(destination, 0o444)
                        except OSError:
                            logger.warning("Could not mark extracted derivative read-only: %s", destination)
                        extracted_files.append({
                            "path": os.path.relpath(destination, output_dir).replace("\\", "/"),
                            "original_path": entry_path,
                            "partition": partition_label,
                            "inode": int(meta.addr),
                            "size_bytes": file_size,
                            "extracted_bytes": written,
                            "sha256": file_hash.hexdigest(),
                            "complete": written == file_size,
                            "mtime": int(meta.mtime) if meta.mtime else None,
                            "ctime": int(meta.ctime) if meta.ctime else None,
                            "atime": int(meta.atime) if meta.atime else None,
                        })
                        if written < file_size:
                            truncated = True
                    except Exception as exc:
                        errors.append(f"{prefix}: {exc}")

            for index, partition in enumerate(targets):
                if len(extracted_files) >= self.max_files or total_bytes >= self.max_extracted_bytes:
                    truncated = True
                    break
                if partition is None:
                    offset = 0
                    label = "volume_0"
                else:
                    offset = int(partition.start) * sector_size
                    label = f"partition_{int(partition.addr)}"
                try:
                    fs = pytsk3.FS_Info(image_info, offset=offset)
                    root = fs.open_dir(path="/")
                    walk_directory(fs, root, "", label)
                except Exception as exc:
                    errors.append(f"{label}: filesystem could not be opened: {exc}")

            return {
                "format": "E01/EWF",
                "image_name": path.name,
                "image_size_bytes": image_size,
                "segment_count": len(segments),
                "partitions": partitions,
                "files_discovered_and_extracted": len(extracted_files),
                "total_extracted_bytes": total_bytes,
                "max_files": self.max_files,
                "max_extracted_bytes": self.max_extracted_bytes,
                "truncated_by_safety_limit": truncated,
                "include_deleted": self.include_deleted,
                "extracted_files": extracted_files,
                "errors": errors[:200],
                "status": "partial" if truncated or errors else ("completed" if extracted_files else "no_files_extracted"),
                "notes": [
                    "Original E01 evidence was opened read-only.",
                    "Only allocated regular files were extracted by default.",
                    "Extraction is bounded; this is not a complete forensic recovery of deleted data or unallocated space.",
                    "Validate partition/filesystem support and extraction results before evidentiary conclusions.",
                ],
            }
        finally:
            try:
                handle.close()
            except Exception:
                logger.exception("Could not close EWF handle")

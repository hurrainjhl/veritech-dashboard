import os
import stat
import hashlib
import uuid
import platform
import aiofiles
from typing import Tuple
from fastapi import UploadFile, HTTPException
from app.core.config import settings

MAX_EVIDENCE_UPLOAD_BYTES = 50 * 1024 * 1024 * 1024
UPLOAD_CHUNK_BYTES = 1024 * 1024


class FileSecurityService:
    """
    Forensic File Security & Chain of Custody Service.
    Saves evidence files with SHA-256 verification and enforces read-only (chmod 444) permissions.
    """

    @staticmethod
    async def save_evidence_file(file: UploadFile, case_id: str) -> Tuple[str, str, int, str]:
        """
        Saves an uploaded evidence file, computes its SHA-256 hash in chunks,
        enforces read-only permissions, and returns (saved_path, unique_filename, size_bytes, sha256_hash).
        """
        case_dir = os.path.join(settings.EVIDENCE_STORAGE_DIR, str(case_id))
        os.makedirs(case_dir, exist_ok=True)

        # Sanitize uploaded filename with os.path.basename to prevent path traversal
        raw_name = file.filename or "unknown_evidence.bin"
        original_name = os.path.basename(raw_name) or "unknown_evidence.bin"
        unique_name = f"{uuid.uuid4().hex[:12]}_{original_name}"
        destination_path = os.path.abspath(os.path.join(case_dir, unique_name))

        sha256 = hashlib.sha256()
        total_size = 0

        # Stream write and compute hash simultaneously
        async with aiofiles.open(destination_path, "wb") as out_file:
            try:
                while chunk := await file.read(UPLOAD_CHUNK_BYTES):
                    total_size += len(chunk)
                    if total_size > MAX_EVIDENCE_UPLOAD_BYTES:
                        raise HTTPException(
                            status_code=413,
                            detail="Evidence upload exceeds VERITECH's 50 GB per-file limit.",
                        )
                    await out_file.write(chunk)
                    sha256.update(chunk)
            except Exception:
                # Never leave a partial upload registered as evidence.
                try:
                    os.chmod(destination_path, 0o600)
                    os.remove(destination_path)
                except OSError:
                    pass
                raise

        computed_hash = sha256.hexdigest()

        # Enforce Read-Only Permission (chmod 444 / S_IREAD) for chain of custody integrity
        FileSecurityService.set_read_only(destination_path)

        return destination_path, unique_name, total_size, computed_hash

    @staticmethod
    def set_read_only(path: str) -> bool:
        """
        Applies read-only permissions cross-platform and returns whether chmod succeeded.
        On POSIX: chmod 444 (r--r--r--).
        On Windows: clears write attributes and marks file readonly.
        """
        try:
            if platform.system() == "Windows":
                # Clear write bits and set read-only flag
                os.chmod(path, stat.S_IREAD)
            else:
                # POSIX read-only for owner, group, and others (444)
                os.chmod(path, 0o444)
            return True
        except Exception as e:
            # Log permission warning without breaking execution; callers must persist False.
            print(f"[WARN] Could not set read-only permission on {path}: {e}")
            return False

    @staticmethod
    def verify_file_integrity(file_path: str, expected_hash: str) -> bool:
        """
        Verifies that a stored evidence file has not been tampered with
        by recomputing and matching the SHA-256 hash.
        """
        if not os.path.exists(file_path):
            return False

        sha256 = hashlib.sha256()
        with open(file_path, "rb") as f:
            while chunk := f.read(1024 * 1024):
                sha256.update(chunk)

        return sha256.hexdigest().lower() == expected_hash.lower()


file_service = FileSecurityService()

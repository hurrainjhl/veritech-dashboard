"""Tests for independent per-file outcomes in batch evidence ingestion."""

import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException

from app.api.routes.cases import upload_evidence_batch


class BatchEvidenceUploadTests(unittest.IsolatedAsyncioTestCase):
    async def test_batch_continues_after_an_individual_file_failure(self):
        db = SimpleNamespace(rollback=AsyncMock())
        user = SimpleNamespace(id="user-1")
        uploaded = SimpleNamespace(
            file_id="evidence-1",
            sha256_hash="a" * 64,
            file_size_bytes=12,
            task_id="task-1",
            message="Evidence secured and queued.",
        )
        files = [
            SimpleNamespace(filename="first.txt"),
            SimpleNamespace(filename="bad.pdf"),
            SimpleNamespace(filename="stored-but-not-queued.txt"),
            SimpleNamespace(filename="last.txt"),
        ]

        with (
            patch("app.api.routes.cases.require_owned_case", new=AsyncMock()) as owned,
            patch(
                "app.api.routes.cases.upload_evidence",
                new=AsyncMock(side_effect=[
                    uploaded,
                    HTTPException(status_code=415, detail="Unsupported test fixture"),
                    HTTPException(
                        status_code=503,
                        detail="Evidence was stored, but the analysis task could not be queued.",
                    ),
                    uploaded,
                ]),
            ) as upload,
        ):
            result = await upload_evidence_batch(
                "case-1", files, True, db, user
            )

        owned.assert_awaited_once_with(db, "case-1", user)
        self.assertEqual(upload.await_count, 3)
        self.assertEqual(db.rollback.await_count, 2)
        self.assertEqual(result["total_files"], 4)
        self.assertEqual(result["uploaded_files"], 3)
        self.assertEqual(result["failed_files"], 1)
        self.assertEqual(
            [item["status"] for item in result["results"]],
            ["uploaded", "failed", "stored_analysis_failed", "uploaded"],
        )
        self.assertEqual(result["results"][1]["filename"], "bad.pdf")
        self.assertEqual(result["results"][1]["http_status"], 415)
        self.assertTrue(result["results"][2]["stored"])

    async def test_batch_rejects_more_than_one_hundred_files(self):
        db = SimpleNamespace(rollback=AsyncMock())
        user = SimpleNamespace(id="user-1")
        files = [SimpleNamespace(filename=f"file-{index}.txt") for index in range(101)]

        with patch("app.api.routes.cases.require_owned_case", new=AsyncMock()) as owned:
            with self.assertRaises(HTTPException) as raised:
                await upload_evidence_batch("case-1", files, True, db, user)

        self.assertEqual(raised.exception.status_code, 422)
        owned.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()

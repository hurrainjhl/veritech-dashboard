"""Manual case analysis must dispatch the same pipeline as evidence uploads."""

import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from app.api.routes.cases import trigger_case_analysis


class ManualAnalysisDispatchTests(unittest.IsolatedAsyncioTestCase):
    def make_db(self, target):
        snapshots = []

        async def commit():
            snapshots.append((target.analysis_status, target.task_id))

        scalar_result = SimpleNamespace(all=lambda: [target])
        execute_result = SimpleNamespace(scalars=lambda: scalar_result)
        db = SimpleNamespace(
            execute=AsyncMock(return_value=execute_result),
            commit=AsyncMock(side_effect=commit),
        )
        return db, snapshots

    async def test_manual_analysis_dispatches_canonical_pipeline_after_state_commit(self):
        target = SimpleNamespace(
            id="evidence-1",
            file_path="/evidence/case/evidence.txt",
            sha256_hash="a" * 64,
            file_category="text",
            validation_status="identified",
            original_filename="evidence.txt",
            analysis_status="parsed",
            task_id="old-task",
        )
        db, snapshots = self.make_db(target)
        task = SimpleNamespace(id="new-task")

        with (
            patch("app.api.routes.cases.require_owned_case", new=AsyncMock()),
            patch("app.api.routes.cases.process_evidence.delay", return_value=task) as dispatch,
        ):
            response = await trigger_case_analysis("case-1", None, db, SimpleNamespace(id="user-1"))

        self.assertEqual(snapshots[0], ("analyzing", None))
        self.assertEqual(snapshots[1], ("analyzing", "new-task"))
        dispatch.assert_called_once_with(
            case_id="case-1",
            evidence_id="evidence-1",
            file_path="/evidence/case/evidence.txt",
            sha256_hash="a" * 64,
            file_category="text",
            is_supported=True,
        )
        self.assertEqual(response.task_id, "new-task")
        self.assertEqual(db.commit.await_count, 2)

    async def test_manual_analysis_queue_failure_marks_evidence_failed(self):
        target = SimpleNamespace(
            id="evidence-2",
            file_path="/evidence/case/evidence.txt",
            sha256_hash="b" * 64,
            file_category="text",
            original_filename="evidence.txt",
            analysis_status="parsed",
            task_id="old-task",
        )
        db, snapshots = self.make_db(target)

        with (
            patch("app.api.routes.cases.require_owned_case", new=AsyncMock()),
            patch(
                "app.api.routes.cases.process_evidence.delay",
                side_effect=RuntimeError("Redis unavailable"),
            ),
        ):
            from fastapi import HTTPException
            with self.assertRaises(HTTPException) as raised:
                await trigger_case_analysis("case-1", None, db, SimpleNamespace(id="user-1"))

        self.assertEqual(raised.exception.status_code, 503)
        self.assertEqual(target.analysis_status, "failed")
        self.assertEqual(db.commit.await_count, 2)


if __name__ == "__main__":
    unittest.main()

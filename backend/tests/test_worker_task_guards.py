"""Regression tests for stale Celery evidence messages and case-safe status updates."""

import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from app.models.sql_models import EvidenceFile
from app.services.file_service import file_service
from app.worker.tasks import (
    _get_task_evidence,
    _resolve_evidence_path,
    _update_agent_status_sync,
)
from app.core.config import settings


class _Query:
    def __init__(self, result):
        self.result = result

    def filter(self, *args, **kwargs):
        return self

    def first(self):
        return self.result


class _FakeDB:
    def __init__(self, evidence=None, case=None):
        self.evidence = evidence
        self.case = case
        self.added = []
        self.commits = 0
        self.rollbacks = 0

    def query(self, model):
        return _Query(self.evidence if model is EvidenceFile else self.case)

    def add(self, value):
        self.added.append(value)

    def commit(self):
        self.commits += 1

    def rollback(self):
        self.rollbacks += 1


class WorkerTaskGuardTests(unittest.TestCase):
    def test_stale_message_without_evidence_is_ignored(self):
        db = _FakeDB()
        evidence, reason = _get_task_evidence(db, "missing-case", "missing-evidence")
        self.assertIsNone(evidence)
        self.assertIn("stale task ignored", reason)

    def test_task_case_must_match_persisted_evidence(self):
        evidence_row = SimpleNamespace(id="evidence-1", case_id="case-A")
        db = _FakeDB(evidence=evidence_row, case=SimpleNamespace(id="case-A"))
        evidence, reason = _get_task_evidence(db, "case-B", "evidence-1")
        self.assertIsNone(evidence)
        self.assertIn("does not match", reason)

    def test_task_requires_existing_case(self):
        evidence_row = SimpleNamespace(id="evidence-1", case_id="case-A")
        db = _FakeDB(evidence=evidence_row, case=None)
        evidence, reason = _get_task_evidence(db, "case-A", "evidence-1")
        self.assertIsNone(evidence)
        self.assertIn("case that no longer exists", reason)

    def test_valid_task_uses_persisted_evidence_record(self):
        evidence_row = SimpleNamespace(id="evidence-1", case_id="case-A")
        db = _FakeDB(evidence=evidence_row, case=SimpleNamespace(id="case-A"))
        evidence, reason = _get_task_evidence(db, "case-A", "evidence-1")
        self.assertIs(evidence, evidence_row)
        self.assertIsNone(reason)

    def test_missing_case_does_not_create_orphan_agent_status(self):
        db = _FakeDB(case=None)
        updated = _update_agent_status_sync(db, "missing-case", "Entity Extraction", "failed", "stale")
        self.assertFalse(updated)
        self.assertEqual(db.added, [])
        self.assertEqual(db.commits, 0)

    def test_path_resolution_uses_case_scoped_storage_fallback(self):
        case_id = "case-123"
        stored_name = "stored_evidence.E01"
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            expected = root / case_id / stored_name
            expected.parent.mkdir(parents=True)
            expected.write_bytes(b"fixture")
            evidence = SimpleNamespace(
                id="evidence-123",
                case_id=case_id,
                filename=stored_name,
                file_path=r"Z:\\old-worker-path\\missing.E01",
            )
            with patch.object(settings, "EVIDENCE_STORAGE_DIR", str(root)):
                resolved = _resolve_evidence_path(evidence)
            self.assertEqual(Path(resolved), expected)


if __name__ == "__main__":
    unittest.main()

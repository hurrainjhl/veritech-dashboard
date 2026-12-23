"""Case-scoped analyst-reviewed examples for retrieval-based active learning.

Feedback is persisted as individual JSON records to avoid concurrent updates
overwriting one another. Reviewed labels guide later inference; model weights
are not silently modified.
"""
import json
import logging
import os
import tempfile
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List

from app.core.config import settings

logger = logging.getLogger(__name__)


class ActiveLearningService:
    MAX_EXAMPLES = 30
    ALLOWED_ACTIONS = {"confirm", "correct"}

    def _feedback_dir(self, case_id: str) -> str:
        safe_case_id = "".join(ch for ch in str(case_id) if ch.isalnum() or ch in "-_")
        if not safe_case_id or safe_case_id != str(case_id):
            raise ValueError("Invalid case identifier for feedback storage")
        return os.path.join(settings.EVIDENCE_STORAGE_DIR, "active_learning", safe_case_id)

    def record_feedback(
        self,
        case_id: str,
        author: str,
        entity_type: str,
        entity_name: str,
        correct_name: str | None,
        action: str,
    ) -> Dict[str, Any]:
        if action not in self.ALLOWED_ACTIONS:
            raise ValueError("Feedback action must be confirm or correct")
        if not isinstance(entity_type, str) or not entity_type.strip():
            raise ValueError("Entity type is required")
        if not isinstance(entity_name, str) or not entity_name.strip():
            raise ValueError("Entity name is required")
        if action == "correct" and (not isinstance(correct_name, str) or not correct_name.strip()):
            raise ValueError("A corrected name is required for correction feedback")

        record = {
            "feedback_id": str(uuid.uuid4()),
            "case_id": case_id,
            "author": str(author)[:100],
            "entity_type": entity_type.strip()[:80],
            "entity_name": entity_name.strip()[:255],
            "correct_name": correct_name.strip()[:255] if isinstance(correct_name, str) and correct_name.strip() else None,
            "action": action,
            "reviewed": True,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        directory = self._feedback_dir(case_id)
        os.makedirs(directory, exist_ok=True)
        destination = os.path.join(directory, record["feedback_id"] + ".json")
        fd, temporary = tempfile.mkstemp(prefix=".feedback_", suffix=".tmp", dir=directory)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as output:
                json.dump(record, output, ensure_ascii=False)
                output.flush()
                os.fsync(output.fileno())
            os.replace(temporary, destination)
        except Exception:
            try:
                os.remove(temporary)
            except OSError:
                pass
            raise
        return record

    def get_examples(self, case_id: str, limit: int = 25) -> List[Dict[str, str]]:
        directory = self._feedback_dir(case_id)
        records: List[Dict[str, Any]] = []
        try:
            if os.path.isdir(directory):
                for filename in sorted(os.listdir(directory)):
                    if not filename.endswith(".json"):
                        continue
                    try:
                        with open(os.path.join(directory, filename), "r", encoding="utf-8") as source:
                            item = json.load(source)
                        if isinstance(item, dict) and item.get("reviewed") is True:
                            records.append(item)
                    except (OSError, json.JSONDecodeError):
                        logger.warning("Ignoring malformed active-learning record %s", filename)
        except OSError:
            logger.exception("Could not list active-learning feedback for case %s", case_id)

        # Read records written by the previous feedback endpoint during migration.
        legacy_path = os.path.join(settings.EVIDENCE_STORAGE_DIR, "parsed", f"{case_id}_feedback.json")
        try:
            with open(legacy_path, "r", encoding="utf-8") as source:
                legacy = json.load(source)
            if isinstance(legacy, list):
                records.extend(item for item in legacy if isinstance(item, dict))
        except FileNotFoundError:
            pass
        except (OSError, json.JSONDecodeError):
            logger.warning("Could not read legacy feedback file for case %s", case_id)

        examples: List[Dict[str, str]] = []
        for item in records[-max(1, min(int(limit), self.MAX_EXAMPLES)):]:
            action = item.get("action")
            entity_type = item.get("entity_type")
            entity_name = item.get("entity_name")
            correct_name = item.get("correct_name")
            if action not in self.ALLOWED_ACTIONS:
                continue
            if not all(isinstance(value, str) and value.strip() for value in (entity_type, entity_name)):
                continue
            example = {
                "action": action,
                "entity_type": entity_type[:80],
                "entity_name": entity_name[:255],
            }
            if action == "correct":
                if not isinstance(correct_name, str) or not correct_name.strip():
                    continue
                example["correct_name"] = correct_name[:255]
            examples.append(example)
        return examples[-self.MAX_EXAMPLES:]

    def get_case_examples(self, case_id: str) -> List[Dict[str, str]]:
        """Backward-compatible alias."""
        return self.get_examples(case_id)


active_learning_service = ActiveLearningService()

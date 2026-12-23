"""Case-scoped, analyst-reviewed examples used to guide future local inference.

This is a retrieval-based active-learning loop. It does not silently mutate model
weights; it feeds reviewed labels back into subsequent inference prompts.
"""
import json
import logging
import os
from typing import Any, Dict, List

from app.core.config import settings

logger = logging.getLogger(__name__)


class ActiveLearningService:
    MAX_EXAMPLES = 30

    def get_case_examples(self, case_id: str) -> List[Dict[str, str]]:
        feedback_path = os.path.join(
            settings.EVIDENCE_STORAGE_DIR, "parsed", f"{case_id}_feedback.json"
        )
        try:
            with open(feedback_path, "r", encoding="utf-8") as feedback_file:
                records = json.load(feedback_file)
        except FileNotFoundError:
            return []
        except (OSError, json.JSONDecodeError):
            logger.exception("Could not load active-learning feedback for case %s", case_id)
            return []

        if not isinstance(records, list):
            logger.warning("Ignoring malformed active-learning feedback for case %s", case_id)
            return []

        examples: List[Dict[str, str]] = []
        for item in records[-self.MAX_EXAMPLES:]:
            if not isinstance(item, dict):
                continue
            action = item.get("action")
            entity_type = item.get("entity_type")
            entity_name = item.get("entity_name")
            correct_name = item.get("correct_name")
            if action not in {"confirm", "correct"}:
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
        return examples


active_learning_service = ActiveLearningService()

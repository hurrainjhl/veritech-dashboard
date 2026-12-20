"""Lazy loading and validation for local scikit-learn model artifacts."""

import hashlib
import logging
import os
from pathlib import Path
from typing import Any, Dict, Optional

import numpy as np

from app.core.config import settings

logger = logging.getLogger(__name__)


class ModelArtifactError(RuntimeError):
    """Raised when a local ML artifact cannot be loaded or used safely."""


class MLModelService:
    """Loads Random Forest artifacts without making assumptions about unknown features."""

    def __init__(self) -> None:
        self._models: Dict[str, Any] = {}
        self._load_attempted: Dict[str, bool] = {}

    @staticmethod
    def _path(name: str) -> Path:
        return Path(settings.LOCAL_ML_MODELS_DIR) / name

    def _load(self, name: str) -> Any:
        if name in self._models:
            return self._models[name]
        if self._load_attempted.get(name):
            raise ModelArtifactError(f"Local ML model '{name}' is unavailable.")

        self._load_attempted[name] = True
        path = self._path(name)
        if not path.is_file():
            raise ModelArtifactError(f"Local ML model not found: {path}")

        try:
            import joblib
            model = joblib.load(path)
        except Exception as error:
            raise ModelArtifactError(f"Unable to load local ML model '{name}'.") from error

        if not hasattr(model, "predict_proba") or not hasattr(model, "n_features_in_"):
            raise ModelArtifactError(f"Invalid classifier artifact: {name}")
        self._models[name] = model
        logger.info("[ML] Loaded %s: %s features", name, model.n_features_in_)
        return model

    def metadata(self, name: str) -> Dict[str, Any]:
        path = self._path(name)
        result: Dict[str, Any] = {
            "name": name,
            "path": str(path),
            "exists": path.is_file(),
            "sha256": None,
            "n_features": None,
            "classes": None,
            "usable": False,
        }
        if not path.is_file():
            return result

        result["sha256"] = hashlib.sha256(path.read_bytes()).hexdigest()
        try:
            model = self._load(name)
            result["n_features"] = int(model.n_features_in_)
            result["classes"] = [str(value) for value in model.classes_.tolist()]
            result["usable"] = True
        except ModelArtifactError as error:
            result["error"] = str(error)
        return result

    def predict(
        self,
        name: str,
        feature_vector: Any,
        expected_features: int,
        schema_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        model = self._load(name)
        if int(model.n_features_in_) != expected_features:
            raise ModelArtifactError(
                f"Model '{name}' requires {model.n_features_in_} features; "
                f"expected {expected_features}."
            )

        vector = np.asarray(feature_vector, dtype=np.float64).reshape(1, -1)
        if vector.shape[1] != expected_features:
            raise ModelArtifactError(
                f"Feature vector for '{name}' has {vector.shape[1]} values; "
                f"expected {expected_features}."
            )
        if not np.isfinite(vector).all():
            raise ModelArtifactError(f"Feature vector for '{name}' contains non-finite values.")

        prediction = model.predict(vector)[0]
        probabilities = model.predict_proba(vector)[0]
        classes = [str(value) for value in model.classes_.tolist()]
        scores = {
            label: round(float(score), 6)
            for label, score in zip(classes, probabilities)
        }
        return {
            "prediction": str(prediction),
            "class_scores": scores,
            "maximum_class_score": round(float(max(probabilities)), 6),
            "score_semantics": (
                "Uncalibrated Random Forest mean-tree class score; not a probability "
                "of encryption or a calibrated confidence."
            ),
            "model": name,
            "feature_schema": schema_name,
        }


ml_model_service = MLModelService()

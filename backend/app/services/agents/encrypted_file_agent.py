"""Encrypted File Agent - Uses BFD analysis from Module 1"""
import logging
import math
from typing import Dict, Any
import numpy as np
from .base_agent import BaseAgent
from app.services.ml_model_service import ml_model_service

logger = logging.getLogger(__name__)

class EncryptedFileAgent(BaseAgent):
    def __init__(self):
        super().__init__(name="EncryptedFileAgent")
        self._ml = ml_model_service
    
    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        """Analyze encrypted files using BFD data."""
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input")
            
            if file_category not in {"binary", "encrypted"}:
                return self._create_response({
                    "applicable": False,
                    "message": "Only applicable to unknown binary files."
                }, 0.5)

            random_forest = self._run_random_forest(parsed_data)
            evidence_text = self._serialize_evidence(parsed_data)
            quote = str(parsed_data.get("entropy", ""))
            llm_assessment = ""
            llm_error = None
            if not self._quote_is_supported(quote, evidence_text):
                quote = "entropy"

            try:
                model_data = self._generate_json(
                    task=(
                        "Interpret the supplied entropy and file-type statistics only. "
                        "Explain that high entropy is not proof of encryption and do not "
                        "claim to decrypt or identify a file format without parser evidence."
                    ),
                    parsed_data=parsed_data,
                    file_category=file_category,
                    output_shape=(
                        '{"assessment":"evidence-bounded assessment",'
                        '"evidence_quote":"verbatim parser excerpt"}'
                    ),
                )
                llm_quote = model_data.get("evidence_quote")
                if self._quote_is_supported(llm_quote, evidence_text):
                    quote = llm_quote
                    llm_assessment = str(model_data.get("assessment", ""))
            except Exception as error:
                llm_error = str(error)

            findings = {
                "entropy": float(parsed_data.get('entropy', 0.0) or 0.0),
                "is_encrypted": None,
                "encryption_status": "unconfirmed",
                "encryption_indicators": parsed_data.get("encryption_indicators", {}),
                "predicted_type": parsed_data.get('predicted_type', {}),
                "ml_file_classification": random_forest,
                "is_random": bool(parsed_data.get('statistics', {}).get('is_random', False)),
                "llm_assessment": llm_assessment,
                "llm_assessment_is_confirmation": False,
                "evidence_quote": quote,
                "random_forest": random_forest,
                "llm_error": llm_error,
            }
            
            return self._create_response(findings, confidence=None)
        except Exception as e:
            return self._create_response(None, 0.0, str(e))

    def _random_forest_status(self) -> Dict[str, Any]:
        """Report the artifact and existing parser-derived 257-column schema."""
        metadata = self._ml.metadata("encrypted_file_rf.pkl")
        metadata["prediction_status"] = (
            "available"
            if metadata["exists"] and not metadata.get("error")
            else "unavailable"
        )
        metadata["required_feature_schema"] = (
            "256 byte-frequency values ordered 0-255 followed by Shannon entropy"
        )
        return metadata

    def _run_random_forest(self, parsed_data: Dict[str, Any]) -> Dict[str, Any]:
        status = self._random_forest_status()
        byte_frequency = parsed_data.get("byte_frequency")
        entropy = parsed_data.get("entropy")
        if not isinstance(byte_frequency, dict) or isinstance(entropy, bool) or not isinstance(entropy, (int, float)):
            status["prediction_status"] = "unavailable"
            status["error"] = "Parser did not provide byte_frequency and entropy."
            return status

        try:
            parsed_frequency: Dict[int, float] = {}
            for key, value in byte_frequency.items():
                byte_value = int(key)
                if byte_value < 0 or byte_value > 255 or byte_value in parsed_frequency:
                    raise ValueError("byte_frequency must use unique byte keys from 0 to 255.")
                if isinstance(value, bool) or not isinstance(value, (int, float)):
                    raise ValueError("byte_frequency values must be numeric.")
                frequency = float(value)
                if not math.isfinite(frequency) or not 0 <= frequency <= 1:
                    raise ValueError("byte_frequency values must be finite and between 0 and 1.")
                parsed_frequency[byte_value] = frequency

            if not math.isclose(sum(parsed_frequency.values()), 1.0, rel_tol=0.0, abs_tol=1e-6):
                raise ValueError("byte_frequency values must sum to 1.")
            entropy_value = float(entropy)
            if not math.isfinite(entropy_value) or not 0 <= entropy_value <= 8:
                raise ValueError("entropy must be finite and between 0 and 8 bits.")

            vector = [parsed_frequency.get(value, 0.0) for value in range(256)]
            vector.append(entropy_value)
            prediction = self._ml.predict(
                "encrypted_file_rf.pkl",
                np.asarray(vector, dtype=np.float64),
                expected_features=257,
                schema_name="byte_frequency_0_255_then_entropy",
            )
            status.update(prediction)
            status["prediction_status"] = "available"
            return status
        except Exception as error:
            status["prediction_status"] = "failed"
            status["error"] = str(error)
            return status

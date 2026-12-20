"""
Encrypted File Parser
Handles encrypted or unknown binary files using Byte Frequency Distribution (BFD).
Predicts file type without decrypting by analyzing byte patterns.
"""

import logging
import numpy as np
from pathlib import Path
from typing import Dict, Any, List, Optional
from collections import Counter

logger = logging.getLogger(__name__)


class EncryptedParser:
    """
    Analyzes encrypted or unknown binary files using Byte Frequency Distribution.
    Can predict file type without decryption by comparing byte patterns.
    """

    # Known byte frequency signatures for common file types
    # These are typical entropy and frequency patterns
    FILE_SIGNATURES = {
        "encrypted_strong": {
            "entropy_range": (7.9, 8.0),  # Very high entropy
            "description": "Strongly encrypted file (AES, TwoFish, etc.)"
        },
        "compressed": {
            "entropy_range": (7.5, 7.9),  # High entropy
            "description": "Compressed file (ZIP, GZIP, etc.)"
        },
        "text": {
            "entropy_range": (3.0, 5.5),  # Low-medium entropy
            "description": "Text-based file"
        },
        "binary": {
            "entropy_range": (5.5, 7.5),  # Medium-high entropy
            "description": "Binary executable or data file"
        },
        "image": {
            "entropy_range": (6.0, 7.8),  # Variable entropy
            "description": "Image file (JPEG, PNG, etc.)"
        }
    }

    def __init__(self):
        """Initialize the encrypted file parser."""
        logger.info("EncryptedParser initialized")

    def parse(self, file_path: str, sample_size: int = 1024 * 1024) -> Dict[str, Any]:
        """
        Analyze an encrypted or unknown file using Byte Frequency Distribution.
        
        Args:
            file_path: Path to the file
            sample_size: Number of bytes to analyze (default 1MB)
            
        Returns:
            Dictionary containing:
                - entropy: Shannon entropy (0-8 bits)
                - byte_frequency: Frequency distribution of bytes
                - predicted_type: Predicted file type based on BFD
                - is_encrypted: Likely encrypted if entropy > 7.9
                - statistics: Various statistical measures
        
        Security:
            - Opens file in READ-ONLY binary mode ('rb')
            - Only reads a sample, not the entire file
        """
        try:
            path = Path(file_path)
            
            if not path.exists():
                logger.error(f"File not found: {file_path}")
                return {"error": "File not found", "success": False}

            # Read file in READ-ONLY binary mode
            with open(path, 'rb') as f:
                # Read sample
                data = f.read(sample_size)

            if not data:
                return {"error": "Empty file", "success": False}

            # Calculate Byte Frequency Distribution
            bfd = self._calculate_bfd(data)

            # Calculate Shannon entropy
            entropy = self._calculate_entropy(data)

            # Predict file type
            predicted_type = self._predict_file_type(entropy, bfd)

            # Detect encryption
            is_encrypted = entropy > 7.9

            # Statistical analysis
            statistics = self._calculate_statistics(data, bfd)

            # File metadata
            stat = path.stat()

            result = {
                "file_type": "encrypted" if is_encrypted else "binary",
                "entropy": round(entropy, 4),
                "byte_frequency": bfd,
                "predicted_type": predicted_type,
                "is_encrypted": is_encrypted,
                "statistics": statistics,
                "metadata": {
                    "file_name": path.name,
                    "file_size": stat.st_size,
                    "sample_size": len(data),
                    "created_at": stat.st_ctime,
                    "modified_at": stat.st_mtime,
                },
                "success": True
            }

            return result

        except Exception as e:
            logger.error(f"Error parsing encrypted file {file_path}: {e}")
            return {
                "error": str(e),
                "success": False,
                "file_path": file_path
            }

    def _calculate_bfd(self, data: bytes) -> Dict[int, float]:
        """
        Calculate Byte Frequency Distribution.
        
        Returns:
            Dictionary mapping byte value (0-255) to frequency (0.0-1.0)
        """
        total = len(data)
        counter = Counter(data)
        
        # Convert to frequencies (normalize)
        bfd = {byte: count / total for byte, count in counter.items()}
        
        return bfd

    def _calculate_entropy(self, data: bytes) -> float:
        """
        Calculate Shannon entropy of the data.
        
        Entropy ranges from 0 (all same byte) to 8 (perfectly random).
        High entropy (> 7.9) typically indicates encryption or compression.
        
        Formula: H = -Σ(p(x) * log2(p(x)))
        """
        if not data:
            return 0.0

        # Count byte frequencies
        counter = Counter(data)
        total = len(data)

        # Calculate entropy
        entropy = 0.0
        for count in counter.values():
            probability = count / total
            if probability > 0:
                entropy -= probability * np.log2(probability)

        return entropy

    def _predict_file_type(self, entropy: float, bfd: Dict[int, float]) -> Dict[str, Any]:
        """
        Predict file type based on entropy and byte frequency distribution.
        """
        # Match entropy to known signatures
        for file_type, signature in self.FILE_SIGNATURES.items():
            entropy_min, entropy_max = signature["entropy_range"]
            if entropy_min <= entropy <= entropy_max:
                return {
                    "type": file_type,
                    "confidence": "medium",
                    "description": signature["description"],
                    "entropy": entropy
                }

        # No match
        return {
            "type": "unknown",
            "confidence": "low",
            "description": "Unknown file type",
            "entropy": entropy
        }

    def _calculate_statistics(self, data: bytes, bfd: Dict[int, float]) -> Dict[str, Any]:
        """
        Calculate additional statistical measures.
        """
        byte_array = np.frombuffer(data, dtype=np.uint8)

        statistics = {
            "mean": float(np.mean(byte_array)),
            "std_dev": float(np.std(byte_array)),
            "min": int(np.min(byte_array)),
            "max": int(np.max(byte_array)),
            "median": float(np.median(byte_array)),
            "unique_bytes": len(bfd),
            "most_common_byte": max(bfd, key=bfd.get) if bfd else None,
            "least_common_byte": min(bfd, key=bfd.get) if bfd else None,
        }

        # Chi-square test for randomness
        # Compare to uniform distribution
        expected_freq = len(data) / 256
        chi_square = sum(
            ((count - expected_freq) ** 2) / expected_freq
            for count in Counter(data).values()
        )
        statistics["chi_square"] = float(chi_square)
        statistics["is_random"] = bool(chi_square < 300)  # Threshold for randomness

        return statistics

    def compare_bfd(self, file_path1: str, file_path2: str) -> Dict[str, Any]:
        """
        Compare Byte Frequency Distributions of two files.
        Useful for detecting encrypted versions of known files.
        
        Returns:
            Similarity score and analysis
        """
        try:
            result1 = self.parse(file_path1)
            result2 = self.parse(file_path2)

            if not result1["success"] or not result2["success"]:
                return {"error": "Failed to parse one or both files", "success": False}

            bfd1 = result1["byte_frequency"]
            bfd2 = result2["byte_frequency"]

            # Calculate similarity using cosine similarity
            similarity = self._cosine_similarity(bfd1, bfd2)

            # Compare entropies
            entropy_diff = abs(result1["entropy"] - result2["entropy"])

            return {
                "similarity": similarity,
                "entropy_difference": entropy_diff,
                "file1": {
                    "entropy": result1["entropy"],
                    "predicted_type": result1["predicted_type"],
                },
                "file2": {
                    "entropy": result2["entropy"],
                    "predicted_type": result2["predicted_type"],
                },
                "analysis": self._analyze_similarity(similarity, entropy_diff),
                "success": True
            }

        except Exception as e:
            logger.error(f"Error comparing BFDs: {e}")
            return {"error": str(e), "success": False}

    def _cosine_similarity(self, bfd1: Dict[int, float], bfd2: Dict[int, float]) -> float:
        """
        Calculate cosine similarity between two BFDs.
        Returns value between 0 (completely different) and 1 (identical).
        """
        # Get all byte values
        all_bytes = set(bfd1.keys()) | set(bfd2.keys())

        # Create vectors
        vec1 = [bfd1.get(byte, 0.0) for byte in all_bytes]
        vec2 = [bfd2.get(byte, 0.0) for byte in all_bytes]

        # Calculate cosine similarity
        dot_product = np.dot(vec1, vec2)
        magnitude1 = np.linalg.norm(vec1)
        magnitude2 = np.linalg.norm(vec2)

        if magnitude1 == 0 or magnitude2 == 0:
            return 0.0

        similarity = dot_product / (magnitude1 * magnitude2)
        return float(similarity)

    def _analyze_similarity(self, similarity: float, entropy_diff: float) -> str:
        """
        Provide human-readable analysis of file similarity.
        """
        if similarity > 0.95 and entropy_diff < 0.5:
            return "Files are very similar (possibly same file or slight variations)"
        elif similarity > 0.7 and entropy_diff < 1.0:
            return "Files are similar (possibly related or same type)"
        elif entropy_diff > 2.0:
            return "Files are very different (likely different types or one is encrypted)"
        else:
            return "Files have moderate differences"

    def detect_encryption_algorithm(self, file_path: str) -> Dict[str, Any]:
        """
        Attempt to detect the encryption algorithm used.
        
        Note: This is heuristic-based and not guaranteed to be accurate.
        """
        try:
            result = self.parse(file_path)
            
            if not result["success"]:
                return result

            entropy = result["entropy"]
            statistics = result["statistics"]

            # Heuristics for common encryption algorithms
            if entropy > 7.99 and statistics["is_random"]:
                algorithm_guess = "AES or other strong symmetric encryption"
                confidence = "high"
            elif 7.9 < entropy < 7.99:
                algorithm_guess = "Moderate encryption or strong compression"
                confidence = "medium"
            elif entropy < 7.0:
                algorithm_guess = "Not encrypted (or weak encryption)"
                confidence = "high"
            else:
                algorithm_guess = "Unknown"
                confidence = "low"

            return {
                "algorithm_guess": algorithm_guess,
                "confidence": confidence,
                "entropy": entropy,
                "is_encrypted": result["is_encrypted"],
                "success": True
            }

        except Exception as e:
            logger.error(f"Error detecting encryption algorithm: {e}")
            return {"error": str(e), "success": False}

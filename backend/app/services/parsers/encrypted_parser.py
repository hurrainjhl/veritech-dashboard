"""Analyze unknown binary evidence using byte frequencies and entropy only."""

import logging
import numpy as np
from pathlib import Path
from typing import Dict, Any
from collections import Counter

logger = logging.getLogger(__name__)


class EncryptedParser:
    def __init__(self):
        logger.info("Unknown binary parser initialized")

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
                - entropy_profile: Entropy band, not a file-type prediction
                - encryption_status: Unconfirmed without cryptographic evidence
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

            entropy_profile = self._describe_entropy(entropy)

            # Statistical analysis
            statistics = self._calculate_statistics(data, bfd)
            encryption_indicators = {
                "high_entropy": entropy >= 7.9,
                "byte_distribution_looks_random": statistics["is_random"],
                "interpretation": (
                    "Statistical indicators only; compression and other high-entropy "
                    "data can produce similar measurements."
                ),
            }

            # File metadata
            stat = path.stat()

            result = {
                "file_type": "unknown_binary",
                "entropy": round(entropy, 4),
                "byte_frequency": bfd,
                "entropy_profile": entropy_profile,
                "predicted_type": {
                    "type": "unknown",
                    "description": "Entropy does not identify a file format.",
                    "confidence": None,
                },
                "encryption_indicators": encryption_indicators,
                "encryption_status": "unconfirmed",
                "confirmed_encrypted": None,
                "is_encrypted": None,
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
        High entropy is consistent with encryption, compression, and other data.
        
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

    @staticmethod
    def _describe_entropy(entropy: float) -> Dict[str, Any]:
        """Describe measured entropy without inferring file type or encryption."""
        if entropy >= 7.9:
            band = "very_high"
        elif entropy >= 7.5:
            band = "high"
        elif entropy >= 5.5:
            band = "moderate"
        elif entropy >= 3.0:
            band = "low_to_moderate"
        else:
            band = "low"
        return {"band": band, "entropy": entropy}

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

        # Compare all 256 byte counts to the uniform-distribution expectation.
        expected_freq = len(data) / 256
        byte_counts = Counter(data)
        chi_square = sum(
            ((byte_counts.get(byte_value, 0) - expected_freq) ** 2) / expected_freq
            for byte_value in range(256)
        )
        statistics["chi_square"] = float(chi_square)
        statistics["is_random"] = bool(chi_square < 300)
        statistics["randomness_interpretation"] = (
            "Heuristic chi-square threshold only; not evidence that data is encrypted."
        )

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
            return "Files have substantially different byte-frequency profiles."
        else:
            return "Files have moderate differences"

    def detect_encryption_algorithm(self, file_path: str) -> Dict[str, Any]:
        """Return statistics without claiming that an algorithm was identified."""
        try:
            result = self.parse(file_path)
            
            if not result["success"]:
                return result

            return {
                "algorithm_guess": None,
                "status": "not_inferable_from_entropy",
                "entropy": result["entropy"],
                "encryption_indicators": result["encryption_indicators"],
                "encryption_status": "unconfirmed",
                "confirmed_encrypted": None,
                "success": True
            }

        except Exception as e:
            logger.error(f"Error detecting encryption algorithm: {e}")
            return {"error": str(e), "success": False}

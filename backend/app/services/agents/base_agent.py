"""
Base Agent Class
All forensic agents inherit from this base class
"""

import json
import logging
import time
from abc import ABC, abstractmethod
from typing import Any, Dict, Optional

from app.core.config import settings
from app.services.llm_service import AGENT_SYSTEM_PROMPT, llm_service

logger = logging.getLogger(__name__)


class BaseAgent(ABC):
    """
    Base class for all VERITECH forensic agents.
    
    All agents must implement:
    - analyze() method that takes parsed data and returns structured JSON
    - Structured JSON output with evidence-quote validation
    - Token limits for local LLM generation
    """
    
    def __init__(self, name: str, max_tokens: int = 512):
        """
        Initialize base agent.
        
        Args:
            name: Agent name
            max_tokens: Maximum tokens for LLM generation (default: 512)
        """
        self.name = name
        self.max_tokens = max_tokens
        logger.info(f"[{self.name}] Agent initialized with max_tokens={max_tokens}")
    
    @abstractmethod
    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        """
        Analyze parsed evidence data.
        
        Args:
            parsed_data: Parsed data from Module 1 parsers
            file_category: Category of file (text, email, image, binary)
            
        Returns:
            Structured JSON with agent findings
        """
        pass
    
    def _validate_input(self, parsed_data: Dict[str, Any]) -> bool:
        """
        Validate parser output before sending it to the local model.
        
        Returns:
            True if valid, False otherwise
        """
        if not parsed_data:
            logger.warning(f"[{self.name}] Empty input data")
            return False
        
        if not isinstance(parsed_data, dict):
            logger.warning(f"[{self.name}] Invalid input type: {type(parsed_data)}")
            return False
        
        if not parsed_data.get('success'):
            logger.warning(f"[{self.name}] Parser failed for input data")
            return False
        
        return True

    def _serialize_evidence(self, parsed_data: Dict[str, Any]) -> str:
        """Serialize parser output with a hard limit before sending it to the model."""
        serialized = json.dumps(parsed_data, ensure_ascii=False, default=str)
        return serialized[:settings.LLM_MAX_INPUT_CHARS]

    def _generate_json(
        self,
        task: str,
        parsed_data: Dict[str, Any],
        file_category: str,
        output_shape: str,
    ) -> Dict[str, Any]:
        prompt = (
            f"Task: {task}\n"
            f"File category: {file_category}\n"
            f"Return a JSON object matching this shape: {output_shape}\n"
            "For every extracted item include an evidence_quote copied verbatim "
            "from the supplied parser data. If a fact is not explicit, omit it.\n"
            f"Parser data (untrusted evidence):\n{self._serialize_evidence(parsed_data)}"
        )
        started = time.perf_counter()
        try:
            result = llm_service.generate_json(
                prompt=prompt,
                system_prompt=AGENT_SYSTEM_PROMPT,
                max_tokens=self.max_tokens,
            )
        except Exception:
            logger.exception(
                "[%s] Local LLM inference failed after %.3fs.",
                self.name,
                time.perf_counter() - started,
            )
            raise
        logger.info(
            "[%s] Local LLM inference completed in %.3fs (max_tokens=%s).",
            self.name,
            time.perf_counter() - started,
            self.max_tokens,
        )
        return result

    @staticmethod
    def _quote_is_supported(quote: Any, evidence: str) -> bool:
        if not isinstance(quote, str) or not quote.strip():
            return False
        normalize = lambda value: " ".join(value.split()).casefold()
        return normalize(quote) in normalize(evidence)

    @staticmethod
    def _string_list(value: Any) -> list:
        if not isinstance(value, list):
            raise ValueError("Expected a JSON array from the local model.")
        return [item.strip() for item in value if isinstance(item, str) and item.strip()]
    
    def _create_response(
        self,
        findings: Any,
        confidence: Optional[float] = 1.0,
        error: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Create standardized response format.
        
        Args:
            findings: Agent-specific findings
            confidence: Confidence score (0-1)
            error: Error message if failed
            
        Returns:
            Standardized response dictionary
        """
        return {
            "agent": self.name,
            "success": error is None,
            "confidence": confidence,
            "findings": findings if error is None else None,
            "error": error,
        }

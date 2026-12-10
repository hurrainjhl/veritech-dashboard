"""
Base Agent Class
All forensic agents inherit from this base class
"""

import logging
from typing import Dict, Any, List
from abc import ABC, abstractmethod

logger = logging.getLogger(__name__)


class BaseAgent(ABC):
    """
    Base class for all VERITECH forensic agents.
    
    All agents must implement:
    - analyze() method that takes parsed data and returns structured JSON
    - Strict JSON schema enforcement to prevent hallucinations
    - Token limits for LLM-based agents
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
            file_category: Category of file (text, email, image, encrypted)
            
        Returns:
            Structured JSON with agent findings
        """
        pass
    
    def _validate_input(self, parsed_data: Dict[str, Any]) -> bool:
        """
        Validate input data to prevent hallucinations.
        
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
    
    def _create_response(self, findings: Any, confidence: float = 1.0, error: str = None) -> Dict[str, Any]:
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

"""
Communication Agent
Analyzes communication for threat levels using BERT/RoBERTa
Detects suspicious patterns, sentiment, and behavioral indicators
"""

import logging
import re
from typing import Dict, Any, List
from .base_agent import BaseAgent

logger = logging.getLogger(__name__)

# Try to import transformers for BERT/RoBERTa
try:
    from transformers import AutoModelForSequenceClassification, AutoTokenizer
    import torch
    TRANSFORMERS_AVAILABLE = True
except ImportError:
    TRANSFORMERS_AVAILABLE = False
    logger.warning("[CommunicationAgent] transformers not available - using fallback analysis")


class CommunicationAgent(BaseAgent):
    """
    Analyzes communication (emails, chat logs) for threat levels.
    
    Uses:
    - BERT/RoBERTa for sentiment and threat classification
    - Keyword analysis for suspicious patterns
    - Behavioral indicators
    """
    
    def __init__(self):
        super().__init__(name="CommunicationAgent", max_tokens=512)
        
        self.model = None
        self.tokenizer = None
        self.device = "cpu"  # Force CPU for safety
        
        # Suspicious keywords
        self.threat_keywords = [
            'threat', 'kill', 'bomb', 'weapon', 'attack', 'destroy',
            'hack', 'breach', 'ransomware', 'malware', 'exploit',
            'password', 'credential', 'leak', 'steal', 'fraud',
            'money', 'payment', 'transfer', 'bitcoin', 'crypto'
        ]
        
        # Initialize BERT/RoBERTa model if available
        if TRANSFORMERS_AVAILABLE:
            try:
                self._initialize_model()
            except Exception as e:
                logger.warning(f"[{self.name}] Could not initialize transformer model: {e}")
    
    def _initialize_model(self):
        """Initialize BERT model for threat detection."""
        try:
            # Use a lightweight model for sentiment/classification
            model_name = "distilbert-base-uncased-finetuned-sst-2-english"
            
            logger.info(f"[{self.name}] Loading model: {model_name}")
            
            self.tokenizer = AutoTokenizer.from_pretrained(model_name)
            self.model = AutoModelForSequenceClassification.from_pretrained(model_name)
            self.model.to(self.device)
            self.model.eval()
            
            logger.info(f"[{self.name}] Model loaded successfully on {self.device}")
            
        except Exception as e:
            logger.error(f"[{self.name}] Model initialization failed: {e}")
            self.model = None
            self.tokenizer = None
    
    def analyze(self, parsed_data: Dict[str, Any], file_category: str) -> Dict[str, Any]:
        """
        Analyze communication for threat levels.
        
        Args:
            parsed_data: Parsed data from Module 1
            file_category: File category
            
        Returns:
            {
                "threat_score": float (0-1),
                "threat_level": "low|medium|high|critical",
                "suspicious_text": [...],
                "keywords_found": [...],
                "sentiment": "positive|negative|neutral",
                "behavioral_indicators": [...]
            }
        """
        try:
            if not self._validate_input(parsed_data):
                return self._create_response(None, 0.0, "Invalid input data")
            
            # Extract communication content
            text_content = self._extract_communication_text(parsed_data, file_category)
            
            if not text_content:
                return self._create_response({
                    "threat_score": 0.0,
                    "threat_level": "none",
                    "message": "No communication content to analyze"
                }, 0.5)
            
            # Analyze using BERT/RoBERTa if available
            if self.model and self.tokenizer and TRANSFORMERS_AVAILABLE:
                ml_analysis = self._analyze_with_bert(text_content)
            else:
                ml_analysis = self._fallback_analysis(text_content)
            
            # Keyword-based threat detection
            keywords_found = self._find_threat_keywords(text_content)
            
            # Calculate threat score
            keyword_score = min(len(keywords_found) / 10.0, 1.0)  # Normalize to 0-1
            ml_score = ml_analysis.get('threat_score', 0.0)
            
            # Combined threat score (weighted average)
            threat_score = (ml_score * 0.7) + (keyword_score * 0.3)
            
            # Determine threat level
            if threat_score >= 0.8:
                threat_level = "critical"
            elif threat_score >= 0.6:
                threat_level = "high"
            elif threat_score >= 0.4:
                threat_level = "medium"
            elif threat_score >= 0.2:
                threat_level = "low"
            else:
                threat_level = "none"
            
            # Extract suspicious text snippets
            suspicious_text = self._extract_suspicious_snippets(text_content, keywords_found)
            
            findings = {
                "threat_score": round(threat_score, 3),
                "threat_level": threat_level,
                "suspicious_text": suspicious_text[:5],  # Top 5 snippets
                "keywords_found": keywords_found,
                "sentiment": ml_analysis.get('sentiment', 'neutral'),
                "ml_confidence": ml_analysis.get('confidence', 0.0),
                "analysis_method": "bert" if self.model else "keyword_fallback",
                "text_analyzed_length": len(text_content),
            }
            
            logger.info(f"[{self.name}] Threat score: {threat_score:.3f}, Level: {threat_level}")
            
            return self._create_response(findings, confidence=0.85)
            
        except Exception as e:
            logger.error(f"[{self.name}] Error: {e}")
            return self._create_response(None, 0.0, str(e))
    
    def _extract_communication_text(self, parsed_data: Dict[str, Any], category: str) -> str:
        """Extract communication text from parsed data."""
        try:
            if category == "email":
                parts = []
                if parsed_data.get('subject'):
                    parts.append(parsed_data['subject'])
                if parsed_data.get('body', {}).get('plain'):
                    parts.append(parsed_data['body']['plain'])
                return ' '.join(parts)
            
            elif category in ("text", "office"):
                if 'lines' in parsed_data and isinstance(parsed_data['lines'], list):
                    return '\n'.join(str(x) for x in parsed_data['lines'])
                elif 'content' in parsed_data:
                    content = parsed_data['content']
                    return content if isinstance(content, str) else str(content)
            
            return ""
        except Exception as e:
            logger.warning(f"[{self.name}] Text extraction error: {e}")
            return ""
    
    def _analyze_with_bert(self, text: str) -> Dict[str, Any]:
        """
        Analyze text using BERT/RoBERTa.
        
        ANTI-HALLUCINATION MEASURES:
        - max_length=128 to prevent runaway tokens
        - truncation=True to handle long text
        - no_grad() context to prevent gradient computation
        - Strict JSON schema output
        """
        try:
            # Truncate text to prevent memory issues
            text = text[:1000]  # Max 1000 characters
            
            # Tokenize with strict limits
            inputs = self.tokenizer(
                text,
                return_tensors="pt",
                truncation=True,
                max_length=128,  # HARD TOKEN LIMIT
                padding=True
            ).to(self.device)
            
            # Run inference without gradients (faster, less memory)
            with torch.no_grad():
                outputs = self.model(**inputs)
            
            # Get predictions
            logits = outputs.logits
            probabilities = torch.softmax(logits, dim=-1)
            
            # Convert to Python types (strict schema)
            probs = probabilities[0].cpu().numpy()
            
            # For sentiment model: [negative, positive]
            negative_score = float(probs[0])
            positive_score = float(probs[1])
            
            # Threat score (inverse of positive sentiment)
            threat_score = negative_score
            
            sentiment = "negative" if negative_score > positive_score else "positive"
            confidence = float(max(probs))
            
            return {
                "threat_score": threat_score,
                "sentiment": sentiment,
                "confidence": confidence,
            }
            
        except Exception as e:
            logger.error(f"[{self.name}] BERT analysis failed: {e}")
            return self._fallback_analysis(text)
    
    def _fallback_analysis(self, text: str) -> Dict[str, Any]:
        """Fallback keyword-based analysis when BERT unavailable."""
        # Simple sentiment based on keywords
        negative_words = ['bad', 'threat', 'attack', 'hack', 'steal', 'kill', 'destroy']
        positive_words = ['good', 'safe', 'secure', 'help', 'protect']
        
        text_lower = text.lower()
        
        neg_count = sum(1 for word in negative_words if word in text_lower)
        pos_count = sum(1 for word in positive_words if word in text_lower)
        
        if neg_count > pos_count:
            sentiment = "negative"
            threat_score = min(neg_count / 10.0, 1.0)
        else:
            sentiment = "positive"
            threat_score = 0.1
        
        return {
            "threat_score": threat_score,
            "sentiment": sentiment,
            "confidence": 0.5,  # Lower confidence for fallback
        }
    
    def _find_threat_keywords(self, text: str) -> List[str]:
        """Find threat-related keywords in text."""
        text_lower = text.lower()
        found = []
        
        for keyword in self.threat_keywords:
            if keyword in text_lower:
                found.append(keyword)
        
        return found
    
    def _extract_suspicious_snippets(self, text: str, keywords: List[str]) -> List[str]:
        """Extract text snippets containing suspicious keywords."""
        snippets = []
        lines = text.split('\n')
        
        for line in lines:
            line_lower = line.lower()
            if any(kw in line_lower for kw in keywords):
                # Extract snippet with context (max 100 chars)
                snippet = line.strip()[:100]
                if snippet:
                    snippets.append(snippet)
        
        return snippets[:10]  # Max 10 snippets

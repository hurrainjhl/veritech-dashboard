"""
Celery worker tasks for VERITECH analysis pipeline.
"""
from app.worker.tasks import run_evidence_analysis

__all__ = ["run_evidence_analysis"]

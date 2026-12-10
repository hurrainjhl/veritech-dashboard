from celery import Celery
from app.core.config import settings

celery_app = Celery(
    "veritech_worker",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
    include=["app.worker.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_time_limit=3600,  # 1 hour maximum for heavy AI inference
    result_expires=86400,  # Keep results for 24 hours
    worker_prefetch_multiplier=1,  # Ensure fair task distribution for heavy inference
)

if __name__ == "__main__":
    celery_app.start()

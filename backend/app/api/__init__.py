"""
API route definitions and endpoints.
"""
from fastapi import APIRouter
from app.api.routes import (
    auth_router,
    cases_router,
    data_router,
    chat_router,
    alerts_router,
    tasks_router,
)

api_router = APIRouter()
api_router.include_router(auth_router)
api_router.include_router(cases_router)
api_router.include_router(data_router)
api_router.include_router(chat_router)
api_router.include_router(alerts_router)
api_router.include_router(tasks_router)

__all__ = ["api_router"]

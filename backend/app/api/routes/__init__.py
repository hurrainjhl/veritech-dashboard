"""
API router modules.
"""
from app.api.routes.auth import router as auth_router
from app.api.routes.cases import router as cases_router
from app.api.routes.data import router as data_router
from app.api.routes.chat import router as chat_router
from app.api.routes.alerts import router as alerts_router
from app.api.routes.tasks import router as tasks_router

__all__ = [
    "auth_router",
    "cases_router",
    "data_router",
    "chat_router",
    "alerts_router",
    "tasks_router",
]

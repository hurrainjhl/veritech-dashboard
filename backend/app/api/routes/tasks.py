from fastapi import APIRouter, HTTPException
from celery.result import AsyncResult
from app.core.celery_app import celery_app
from app.models.schemas import TaskStatusResponse

router = APIRouter(prefix="/tasks", tags=["Async Task Status"])


@router.get("/{task_id}/status", response_model=TaskStatusResponse)
async def get_task_status(task_id: str):
    """
    Checks the real-time execution status and progress of an asynchronous Celery task.
    Returns: PENDING, STARTED, PROGRESS, SUCCESS, or FAILURE along with percentage and step details.
    """
    async_result = AsyncResult(task_id, app=celery_app)

    try:
        state = async_result.state
        async_info = async_result.info
        async_result_value = async_result.result
    except Exception as error:
        return TaskStatusResponse(
            task_id=task_id,
            status="FAILURE",
            progress=100,
            step="Task result could not be decoded",
            result=None,
            error=f"{type(error).__name__}: {error}",
        )
    response = {
        "task_id": task_id,
        "status": state,
        "progress": 0,
        "step": None,
        "result": None,
        "error": None,
    }

    if state == "PENDING":
        response["progress"] = 0
        response["step"] = "Task is queued and waiting for an available worker"
    elif state == "PROGRESS":
        info = async_info or {}
        response["progress"] = info.get("progress", 50)
        response["step"] = info.get("step", "Processing evidence pipeline")
    elif state == "SUCCESS":
        response["progress"] = 100
        response["step"] = "Analysis completed successfully"
        response["result"] = async_result_value if isinstance(async_result_value, dict) else {"output": str(async_result_value)}
    elif state == "FAILURE":
        response["progress"] = 100
        response["step"] = "Task failed during execution"
        response["error"] = str(async_result_value)
    else:
        response["step"] = f"Task state: {state}"

    return TaskStatusResponse(**response)

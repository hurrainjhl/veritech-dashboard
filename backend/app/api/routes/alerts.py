from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.database import get_db
from app.models.sql_models import Case, CrossCaseAlert, User
from app.models.schemas import AlertResponse
from app.services.neo4j_service import neo4j_service
from app.api.deps import get_current_user

router = APIRouter(prefix="/alerts", tags=["Cross-Case Intelligence & Alerts"])


@router.get("", response_model=List[AlertResponse])
async def get_cross_case_alerts(
    include_dismissed: bool = False,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns automated cross-case intelligence alerts (e.g. identical phone number,
    cryptocurrency wallet, or device IMEI identified across multiple separate investigations).
    """
    owned_result = await db.execute(
        select(Case.id).where(Case.owner_id == current_user.id)
    )
    owned_case_ids = set(owned_result.scalars().all())

    def visible_to_user(alert: CrossCaseAlert) -> bool:
        matched_ids = alert.matched_case_ids
        return (
            isinstance(matched_ids, list)
            and len(matched_ids) >= 2
            and all(isinstance(case_id, str) for case_id in matched_ids)
            and set(matched_ids).issubset(owned_case_ids)
            and (include_dismissed or not alert.is_dismissed)
        )

    result = await db.execute(
        select(CrossCaseAlert).order_by(CrossCaseAlert.created_at.desc())
    )
    alerts = [alert for alert in result.scalars().all() if visible_to_user(alert)]

    if not alerts:
        live_matches = neo4j_service.find_cross_case_matches()
        for m in live_matches:
            matched_case_ids = m.get("matched_case_ids")
            if (
                not isinstance(matched_case_ids, list)
                or len(matched_case_ids) < 2
                or not all(isinstance(case_id, str) for case_id in matched_case_ids)
                or not set(matched_case_ids).issubset(owned_case_ids)
            ):
                continue
            new_alert = CrossCaseAlert(
                alert_type=str(m["alert_type"]) if m.get("alert_type") else "Cross-Case Entity Match",
                description=str(m["description"]),
                entity_type=str(m["entity_type"]),
                entity_value=str(m["entity_value"]),
                matched_case_ids=matched_case_ids,
                severity="High",
            )
            db.add(new_alert)
        if db.new:
            await db.commit()

        refetched = await db.execute(
            select(CrossCaseAlert).order_by(CrossCaseAlert.created_at.desc())
        )
        alerts = [alert for alert in refetched.scalars().all() if visible_to_user(alert)]

    return alerts


@router.post("/{alert_id}/dismiss", response_model=AlertResponse)
async def dismiss_alert(
    alert_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Marks an alert as reviewed or dismissed by the investigator."""
    result = await db.execute(select(CrossCaseAlert).where(CrossCaseAlert.id == alert_id))
    alert = result.scalar_one_or_none()
    if not alert or not isinstance(alert.matched_case_ids, list):
        raise HTTPException(status_code=404, detail="Alert not found")
    owned_result = await db.execute(
        select(Case.id).where(Case.owner_id == current_user.id)
    )
    owned_case_ids = set(owned_result.scalars().all())
    if (
        len(alert.matched_case_ids) < 2
        or not all(isinstance(case_id, str) for case_id in alert.matched_case_ids)
        or not set(alert.matched_case_ids).issubset(owned_case_ids)
    ):
        raise HTTPException(status_code=404, detail="Alert not found")

    alert.is_dismissed = True
    await db.commit()
    await db.refresh(alert)
    return alert

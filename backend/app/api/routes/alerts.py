from collections import defaultdict
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.sql_models import Case, CrossCaseAlert, EvidenceFile, User
from app.models.schemas import AlertResponse
from app.services.neo4j_service import neo4j_service
from app.api.deps import get_current_user

router = APIRouter(prefix="/alerts", tags=["Cross-Case Intelligence & Alerts"])


def _alert_key(
    alert_type: str,
    entity_type: str,
    entity_value: str,
    matched_case_ids: List[str],
):
    return (
        alert_type,
        entity_type,
        entity_value,
        tuple(sorted(matched_case_ids)),
    )


@router.get("", response_model=List[AlertResponse])
async def get_cross_case_alerts(
    include_dismissed: bool = False,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns cross-case matches for evidence hashes and entities.

    Exact SHA-256 matches are calculated from the SQL evidence registry, so
    identical uploaded files can be matched even when their case names differ
    or entity extraction has not produced Neo4j nodes yet.
    """
    owned_result = await db.execute(
        select(Case.id).where(Case.owner_id == current_user.id)
    )
    owned_case_ids = set(owned_result.scalars().all())

    existing_result = await db.execute(
        select(CrossCaseAlert).order_by(CrossCaseAlert.created_at.desc())
    )
    existing_alerts = [
        alert
        for alert in existing_result.scalars().all()
        if isinstance(alert.matched_case_ids, list)
        and len(alert.matched_case_ids) >= 2
        and all(isinstance(case_id, str) for case_id in alert.matched_case_ids)
        and set(alert.matched_case_ids).issubset(owned_case_ids)
    ]

    known_keys = {
        _alert_key(
            alert.alert_type,
            alert.entity_type,
            alert.entity_value,
            alert.matched_case_ids,
        )
        for alert in existing_alerts
    }

    # Build exact-file matches from evidence uploaded to cases owned by this user.
    evidence_result = await db.execute(
        select(
            EvidenceFile.sha256_hash,
            EvidenceFile.case_id,
            EvidenceFile.original_filename,
        )
        .join(Case, Case.id == EvidenceFile.case_id)
        .where(Case.owner_id == current_user.id)
    )

    evidence_by_hash = defaultdict(list)
    for sha256_hash, case_id, filename in evidence_result.all():
        evidence_by_hash[str(sha256_hash).lower()].append((str(case_id), filename))

    for sha256_hash, entries in evidence_by_hash.items():
        matched_case_ids = sorted({case_id for case_id, _ in entries})
        if len(matched_case_ids) < 2:
            continue

        alert_type = "Identical Evidence File"
        entity_type = "SHA-256"
        entity_value = sha256_hash
        key = _alert_key(alert_type, entity_type, entity_value, matched_case_ids)
        if key in known_keys:
            continue

        filenames = sorted({name for _, name in entries if name})
        filename_text = ", ".join(filenames[:3]) if filenames else "the uploaded evidence"
        db.add(
            CrossCaseAlert(
                alert_type=alert_type,
                description=(
                    f"The same evidence content ({filename_text}) was uploaded "
                    f"to {len(matched_case_ids)} cases. The SHA-256 hashes match exactly."
                ),
                entity_type=entity_type,
                entity_value=entity_value,
                matched_case_ids=matched_case_ids,
                severity="High",
            )
        )
        known_keys.add(key)

    # Also retain entity-level matching from the Neo4j knowledge graph.
    for match in neo4j_service.find_cross_case_matches():
        matched_case_ids = match.get("matched_case_ids")
        if (
            not isinstance(matched_case_ids, list)
            or len(matched_case_ids) < 2
            or not all(isinstance(case_id, str) for case_id in matched_case_ids)
            or not set(matched_case_ids).issubset(owned_case_ids)
        ):
            continue

        alert_type = str(match.get("alert_type") or "Cross-Case Entity Match")
        entity_type = str(match.get("entity_type") or "Entity")
        entity_value = str(match.get("entity_value") or "")
        if not entity_value:
            continue

        key = _alert_key(alert_type, entity_type, entity_value, matched_case_ids)
        if key in known_keys:
            continue

        db.add(
            CrossCaseAlert(
                alert_type=alert_type,
                description=str(match.get("description") or (
                    f"Identical {entity_type} '{entity_value}' identified across cases."
                )),
                entity_type=entity_type,
                entity_value=entity_value,
                matched_case_ids=sorted(set(matched_case_ids)),
                severity="High",
            )
        )
        known_keys.add(key)

    if db.new:
        await db.commit()
        refreshed = await db.execute(
            select(CrossCaseAlert).order_by(CrossCaseAlert.created_at.desc())
        )
        existing_alerts = [
            alert
            for alert in refreshed.scalars().all()
            if isinstance(alert.matched_case_ids, list)
            and len(alert.matched_case_ids) >= 2
            and all(isinstance(case_id, str) for case_id in alert.matched_case_ids)
            and set(alert.matched_case_ids).issubset(owned_case_ids)
        ]

    return [
        alert for alert in existing_alerts
        if include_dismissed or not alert.is_dismissed
    ]


@router.post("/{alert_id}/dismiss", response_model=AlertResponse)
async def dismiss_alert(
    alert_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Marks an alert as reviewed or dismissed by the investigator."""
    result = await db.execute(
        select(CrossCaseAlert).where(CrossCaseAlert.id == alert_id)
    )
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

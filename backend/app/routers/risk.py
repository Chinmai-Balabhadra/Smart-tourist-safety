import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_active_user, require_csrf
from app.db.session import get_db
from app.models.risk_assessment import RiskAssessment
from app.models.user import User
from app.schemas.risk import (
    RiskAssessRequest,
    RiskAssessmentListResponse,
    RiskAssessmentPublic,
)
from app.services.risk_assessment_service import (
    perform_and_persist_risk_assessment,
    serialize_risk_assessment,
)


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/risk", tags=["Risk Assessment"])


@router.post(
    "/assess",
    response_model=RiskAssessmentPublic,
    status_code=status.HTTP_201_CREATED,
    summary="Evaluate and save a deterministic rule-based risk assessment",
)
def assess_risk(
    payload: RiskAssessRequest,
    _: None = Depends(require_csrf),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> RiskAssessmentPublic:
    try:
        return perform_and_persist_risk_assessment(db, user=current_user, payload=payload)
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Risk assessment DB error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to evaluate or store risk assessment.",
        )


@router.get(
    "/history",
    response_model=RiskAssessmentListResponse,
    summary="List authenticated tourist's own saved risk assessments",
)
def get_risk_history(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> RiskAssessmentListResponse:
    query = db.query(RiskAssessment).filter(RiskAssessment.user_id == current_user.id)
    total = query.count()
    offset = (page - 1) * page_size
    rows = (
        query.order_by(RiskAssessment.assessed_at.desc(), RiskAssessment.id.desc())
        .offset(offset)
        .limit(page_size)
        .all()
    )
    items = [serialize_risk_assessment(r, user_name=current_user.full_name) for r in rows]
    return RiskAssessmentListResponse(items=items, total=total, page=page, page_size=page_size)


@router.get(
    "/latest",
    response_model=Optional[RiskAssessmentPublic],
    summary="Get authenticated tourist's latest saved risk assessment",
)
def get_latest_risk_assessment(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> Optional[RiskAssessmentPublic]:
    row = (
        db.query(RiskAssessment)
        .filter(RiskAssessment.user_id == current_user.id)
        .order_by(RiskAssessment.assessed_at.desc(), RiskAssessment.id.desc())
        .first()
    )
    if row is None:
        return None
    return serialize_risk_assessment(row, user_name=current_user.full_name)

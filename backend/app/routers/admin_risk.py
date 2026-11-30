from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin
from app.db.session import get_db
from app.models.user import User
from app.schemas.risk import AdminRiskSummaryResponse
from app.services.risk_assessment_service import compute_admin_risk_summary


router = APIRouter(prefix="/admin/risk", tags=["Administration — Safety Overview"])


@router.get(
    "/summary",
    response_model=AdminRiskSummaryResponse,
    summary="Get database-backed risk assessment overview and sanitized service status (admin only)",
)
def get_admin_risk_summary(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminRiskSummaryResponse:
    return compute_admin_risk_summary(db)

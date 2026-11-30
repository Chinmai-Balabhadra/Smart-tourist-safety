from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import PaginatedUsersResponse, UserPublic


router = APIRouter(prefix="/admin", tags=["Administration"])


@router.get(
    "/users",
    response_model=PaginatedUsersResponse,
    summary="List registered users (administrator only)",
)
def list_users_for_admin(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PaginatedUsersResponse:
    """Return a paginated, read-only list of users without sensitive fields."""
    total = db.query(User).count()
    offset = (page - 1) * page_size
    users = (
        db.query(User)
        .order_by(User.id.asc())
        .offset(offset)
        .limit(page_size)
        .all()
    )
    return PaginatedUsersResponse(
        items=[UserPublic.model_validate(u) for u in users],
        total=total,
        page=page,
        page_size=page_size,
    )

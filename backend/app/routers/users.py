import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_active_user, require_csrf
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import UserProfileUpdateRequest, UserPublic


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=UserPublic, summary="View own user profile")
def get_own_profile(
    current_user: User = Depends(get_current_active_user),
) -> UserPublic:
    """Return the authenticated user's profile information."""
    return UserPublic.model_validate(current_user)


@router.patch("/me", response_model=UserPublic, summary="Update permitted own profile fields")
def update_own_profile(
    payload: UserProfileUpdateRequest,
    _: None = Depends(require_csrf),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> UserPublic:
    """Update the authenticated user's full name (email and role remain read-only)."""
    current_user.full_name = payload.full_name
    try:
        db.add(current_user)
        db.commit()
        db.refresh(current_user)
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Profile update DB error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update user profile.",
        )
    return UserPublic.model_validate(current_user)

"""Local CLI script for securely provisioning an administrator account."""

import getpass
from pathlib import Path
import sys

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy.exc import IntegrityError, SQLAlchemyError


BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.security import hash_password, validate_password_policy  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.models.user import User  # noqa: E402


EMAIL_ADAPTER = TypeAdapter(EmailStr)


def main() -> int:
    print("=== Local Administrator Provisioning (Academic Prototype) ===")
    full_name = input("Administrator full name: ").strip()
    if len(full_name) < 2 or len(full_name) > 150:
        print("Error: Full name must be between 2 and 150 characters.")
        return 1

    raw_email = input("Administrator email: ").strip().lower()
    try:
        email = str(EMAIL_ADAPTER.validate_python(raw_email)).lower()
    except ValidationError:
        print("Error: Invalid email address format.")
        return 1

    password = getpass.getpass("Administrator password (min 12 chars): ")
    confirm = getpass.getpass("Confirm administrator password: ")
    if password != confirm:
        print("Error: Passwords do not match.")
        return 1

    try:
        validate_password_policy(password)
    except ValueError as exc:
        print(f"Error: {exc}")
        return 1

    db = SessionLocal()
    try:
        existing = db.query(User).filter(User.email == email).first()
        if existing is not None:
            print("Error: An account with this email already exists (will not overwrite or promote).")
            return 1

        admin_user = User(
            full_name=full_name,
            email=email,
            password_hash=hash_password(password),
            role="admin",
            is_active=True,
        )
        db.add(admin_user)
        db.commit()
        db.refresh(admin_user)
        print(f"Success: Administrator account created (ID={admin_user.id}, email={admin_user.email}).")
        return 0
    except IntegrityError:
        db.rollback()
        print("Error: Duplicate email conflict.")
        return 1
    except SQLAlchemyError as exc:
        db.rollback()
        print(f"Database error: {type(exc).__name__}")
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())

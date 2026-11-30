# Module 3 — Step 3.3: Database Schema and Alembic Migration

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. ORM Model Updates

1. **`backend/app/models/user.py` (`User`)**
   - Added timezone-aware `updated_at` column (`DateTime(timezone=True)`, `server_default=func.now()`, `onupdate=func.now()`, `nullable=False`).
   - Added `auth_sessions` relationship (`AuthenticationSession`, `cascade="all, delete-orphan"`, `passive_deletes=True`).
2. **`backend/app/models/auth_session.py` (`AuthenticationSession`)**
   - Table `authentication_sessions`:
     - `id`: `String(36)` primary key (JWT `jti` UUID)
     - `user_id`: `ForeignKey("users.id", ondelete="CASCADE")`, indexed, non-null
     - `created_at`: `DateTime(timezone=True)`, `server_default=func.now()`, non-null
     - `expires_at`: `DateTime(timezone=True)`, non-null
     - `revoked_at`: `DateTime(timezone=True)`, nullable (populated upon logout)
3. **`backend/app/models/__init__.py`**
   - Exported both `User` and `AuthenticationSession`.

## 2. Migration Verification

- Revision file: `backend/alembic/versions/20261130_0002_add_auth_sessions_and_user_updated_at.py`
- `alembic current`: `0002_add_auth_sessions (head)`
- `alembic check`: `No new upgrade operations detected.`
- `test_live_alembic_schema_and_users_table_consistency`: verified exact column sets for both `users` and `authentication_sessions` on live PostgreSQL 17.12.

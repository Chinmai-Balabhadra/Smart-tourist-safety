# Module 3 — Step 3.6: Session Validation, CSRF Protection, and RBAC Dependencies

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. FastAPI Security Dependencies (`backend/app/core/dependencies.py`)

- `verify_trusted_origin(request)`: Validates `Origin` (or fallback `Referer`) against configured `CORS_ORIGINS`; rejects untrusted origins with HTTP `403`.
- `require_csrf(request)`: Enforces `verify_trusted_origin` plus constant-time `secrets.compare_digest` comparison between cookie `sts_csrf_token` and header `X-CSRF-Token`; returns HTTP `403` on mismatch/absence.
- `get_current_user(request, db)`: Extracts JWT from `HttpOnly` cookie `sts_access_token`, verifies HS256 JWT signature/claims, queries `authentication_sessions` by `jti` + `user_id`, verifies `revoked_at IS NULL` and `expires_at > now()`, and loads the `User` row. Fails closed with HTTP `401`.
- `get_current_active_user`: Enforces `user.is_active` (`403` if disabled).
- `require_admin`: Enforces `current_user.role == "admin"` (`403` otherwise).

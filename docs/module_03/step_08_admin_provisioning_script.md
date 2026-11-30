# Module 3 — Step 3.8: Secure Local Administrator Provisioning Script

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. CLI Implementation (`backend/scripts/create_admin.py`)

- Interactive terminal script (`python scripts/create_admin.py`) that collects full name, email, and masked password + confirmation via Python `getpass.getpass()`.
- Enforces email normalization/validation (`EmailStr`), password confirmation match, and `validate_password_policy` (12–128 chars).
- Rejects duplicate emails rather than silently promoting an existing tourist user.
- Hashes the administrator password with Argon2id (`hash_password`) and stores `role="admin"`, `is_active=True`.

## 2. Verification

- Compiled cleanly via `python -m py_compile scripts/create_admin.py`.
- Verified validation path with non-persistent invalid input (`create_admin_rc: 1` on malformed email) leaving `users` table count at `0`.
- Full administrator login and RBAC authorization verified in `test_admin_rbac_lists_users_without_sensitive_fields`.

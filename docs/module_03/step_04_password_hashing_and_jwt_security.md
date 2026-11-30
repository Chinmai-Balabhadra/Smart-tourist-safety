# Module 3 — Step 3.4: Password Hashing and JWT Security Utilities

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Password Security (`backend/app/core/security.py`)

- **Algorithm:** Argon2id via `pwdlib.PasswordHash((Argon2Hasher(),))`.
- **Policy (`validate_password_policy`):** Enforces 12 to 128 characters without silently truncating or stripping user password whitespace.
- **Timing Equalization:** Pre-computed `DUMMY_PASSWORD_HASH` verifies against unknown login emails so timing does not leak account existence.

## 2. JWT Generation and Decoding

- `create_access_token(user_id, jti, expires_delta=None)` signs HS256 JWTs embedding `sub`, `jti`, `iat`, `exp`, `iss`, and `aud`.
- `decode_access_token(token)` strictly validates signature, `HS256` algorithm, `iss`, `aud`, `exp`, and requires all standard claims (`sub`, `jti`, `iat`, `exp`, `iss`, `aud`).
- `generate_csrf_token()` generates URL-safe cryptographic CSRF tokens using `secrets.token_urlsafe(32)`.

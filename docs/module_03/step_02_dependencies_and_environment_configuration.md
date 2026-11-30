# Module 3 — Step 3.2: Dependencies and Environment Configuration

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Backend Dependencies Added

Installed inside `backend/.venv` and recorded in `backend/requirements.txt`:

- `pwdlib==0.4.2`
- `argon2-cffi==25.1.0`
- `argon2-cffi-bindings==26.2.0`
- `PyJWT==2.15.1`
- `email-validator==2.4.0`
- `dnspython==2.9.2`
- `cffi==2.1.1`
- `pycparser==3.12`

Integrity check verified: `pip check` reported `No broken requirements found.`

## 2. Frontend Dependencies Added

Installed inside `frontend/` via `npm.cmd`:

- `react-router-dom@7.18.7` (`0 vulnerabilities`)

## 3. Environment Variables and Settings Validation

Added authentication settings to `backend/.env.example`, generated a strong cryptographic local `JWT_SECRET_KEY` into `backend/.env` without displaying credentials, and enforced validation in `backend/app/core/config.py` (`Settings`):

| Variable | Purpose | Validation |
|---|---|---|
| `JWT_SECRET_KEY` | HS256 signing secret | Minimum 32 characters; rejects empty/known placeholder strings |
| `JWT_ALGORITHM` | JWT algorithm | Strictly restricted to `HS256` |
| `JWT_ISSUER` | Expected JWT `iss` claim | Non-empty string |
| `JWT_AUDIENCE` | Expected JWT `aud` claim | Non-empty string |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Session/JWT TTL | Bounded integer `1..1440` (default `30`) |
| `AUTH_COOKIE_NAME` | `HttpOnly` JWT cookie name | Default `sts_access_token` |
| `CSRF_COOKIE_NAME` | Double-submit CSRF cookie name | Default `sts_csrf_token` |
| `AUTH_COOKIE_SECURE` | Cookie `Secure` attribute | `false` for local HTTP (`127.0.0.1`) development |
| `AUTH_COOKIE_SAMESITE` | Cookie `SameSite` policy | Default `lax` |

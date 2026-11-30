# Module 3 — Step 3.5: Registration, Login, Rate Limiting, and Logout API

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Schemas (`backend/app/schemas/auth.py`)

- `TouristRegisterRequest`: Uses `ConfigDict(extra="forbid")` to reject privilege-escalation fields such as `role` or `is_active`; normalizes `email` lowercase and validates `full_name` and `password`.
- `LoginRequest`: Strictly accepts `email` and `password` (`extra="forbid"`).
- `UserPublic`: Safe projection excluding `password_hash`.

## 2. Endpoints (`backend/app/routers/auth.py`, prefix `/api/v1/auth`)

- `GET /csrf`: Issues a `sts_csrf_token` cookie and JSON value for SPA double-submit CSRF headers.
- `POST /register`: Checks trusted origin, checks duplicate email (`409`), hashes password with Argon2id, creates user strictly with `role="tourist"` and `is_active=True`, returns HTTP `201`.
- `POST /login`: Validates trusted origin, checks `InMemoryLoginRateLimiter` (`ip:email`), verifies Argon2id password with dummy-hash equalization, enforces `is_active` (`403` when inactive), creates UUID `jti` row in `authentication_sessions`, sets `HttpOnly` `sts_access_token` cookie and `sts_csrf_token` cookie.
- `GET /me`: Restores active user session from `HttpOnly` cookie and ensures `sts_csrf_token` cookie availability.
- `POST /logout`: Enforces CSRF + Origin, marks `AuthenticationSession.revoked_at` in PostgreSQL, deletes auth & CSRF cookies.

## 3. Rate Limiter (`backend/app/core/rate_limiter.py`)

- `InMemoryLoginRateLimiter`: Bounded LRU `OrderedDict` (max 2,000 keys) tracking a 60-second sliding window of up to 5 failed attempts per `ip:email`, returning HTTP `429` with `Retry-After` on overflow. Documented as single-worker memory only for this academic prototype.

# Module 3 — Step 3.7: Profile and Administrator User-List Endpoints

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. User Profile Endpoints (`backend/app/routers/users.py`, prefix `/api/v1/users`)

- `GET /me`: Returns `UserPublic` for the authenticated active user (`get_current_active_user`).
- `PATCH /me`: Enforces `require_csrf`, validates `UserProfileUpdateRequest` (`extra="forbid"`, permitting only `full_name`), persists the updated name, and returns `UserPublic`. Attempting to pass `role`, `email`, or `is_active` fails schema validation (`422`).

## 2. Administrator Read-Only Users Endpoint (`backend/app/routers/admin.py`, prefix `/api/v1/admin`)

- `GET /users`: Protected by `require_admin`. Accepts bounded pagination (`page >= 1`, `1 <= page_size <= 50`), orders deterministically by `User.id.asc()`, and returns `PaginatedUsersResponse` (`items`, `total`, `page`, `page_size`) strictly serialized via `UserPublic` without `password_hash`.

## 3. Router Registration & CORS (`backend/app/main.py`)

- Mounted `auth.router`, `users.router`, and `admin.router` under `/api/v1`.
- CORS configured with `allow_credentials=True` for configured local frontend origins so cross-port cookies and `X-CSRF-Token` headers function cleanly during local development.

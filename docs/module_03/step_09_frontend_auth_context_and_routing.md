# Module 3 — Step 3.9: Frontend Auth Context, CSRF API Client, and Routing

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. API Client (`frontend/src/services/api.js`)

- Uses `credentials: "include"` across API requests for `HttpOnly` JWT cookies.
- Reads the readable `sts_csrf_token` cookie (and fetches `/api/v1/auth/csrf` if absent) before sending `X-CSRF-Token` on authenticated state-changing methods (`POST`, `PUT`, `PATCH`, `DELETE`).
- Zero tokens or user credentials are stored in `localStorage` or `sessionStorage`.

## 2. Authentication Context (`frontend/src/context/AuthContext.jsx`)

- Restores authenticated user state on mount via `GET /api/v1/auth/me` (`fetchCurrentUser`).
- Exposes `user`, `authLoading`, `setUser`, `refreshUser`, and `logout` via `useAuth()`.

## 3. Navigation, Guards, and Routes (`frontend/src/App.jsx`, `frontend/src/components/`)

- Components created/updated: `Navbar.jsx`, `LoadingState.jsx`, `ErrorState.jsx`, `ProtectedRoute.jsx`, `RoleProtectedRoute.jsx`.
- Removed obsolete Module 2 `HomePage.jsx` after porting diagnostics to `/system-status` (`SystemStatusPage.jsx`).
- Configured 9 routes in `BrowserRouter`: `/`, `/register`, `/login`, `/tourist/dashboard`, `/admin/dashboard`, `/profile`, `/unauthorized`, `/system-status`, and `*`.

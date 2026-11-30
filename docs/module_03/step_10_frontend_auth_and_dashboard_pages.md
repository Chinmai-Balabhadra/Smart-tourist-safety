# Module 3 — Step 3.10: Frontend Authentication, Profile, and Dashboard Pages

**Project Title:** Smart Tourist Safety Monitoring & Incident Response System Using AI and Geo-Fencing  
**Course:** CSE473 — Large Language Models and Agentic AI  
**Status:** COMPLETED  

---

## 1. Pages Implemented (`frontend/src/pages/`)

1. `LandingPage.jsx` (`/`): Public portal landing page with Module 3 scope overview, academic prototype disclaimer, and links to Register, Login, and System Status.
2. `RegisterPage.jsx` (`/register`): Tourist registration form (`full_name`, `email`, `password`, confirm password) calling `POST /api/v1/auth/register`.
3. `LoginPage.jsx` (`/login`): Login form supporting both `tourist` and `admin` accounts, redirecting to `/tourist/dashboard` or `/admin/dashboard` based on server-returned role.
4. `TouristDashboardPage.jsx` (`/tourist/dashboard`): Role-protected (`tourist`) dashboard greeting the authenticated user with clean placeholders for Module 4+ map/geofencing/SOS/AI modules.
5. `AdminDashboardPage.jsx` (`/admin/dashboard`): Role-protected (`admin`) dashboard fetching paginated read-only user accounts (`GET /api/v1/admin/users`) with pagination controls and zero exposed secrets.
6. `ProfilePage.jsx` (`/profile`): Authenticated profile page viewing `email`, `role`, `is_active`, and `updated_at`, and updating `full_name` via `PATCH /api/v1/users/me`.
7. `UnauthorizedPage.jsx` (`/unauthorized`): HTTP 403 unauthorized view with safe return navigation.
8. `SystemStatusPage.jsx` (`/system-status`): Preserved Module 2 live diagnostics for React Frontend, FastAPI Backend, and PostgreSQL + PostGIS.
9. `NotFoundPage.jsx` (`*`): Clean 404 fallback page.

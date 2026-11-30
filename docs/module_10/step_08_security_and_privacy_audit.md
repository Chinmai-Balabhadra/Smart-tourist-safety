# Step 10.8 — Security, Privacy & Credential Hygiene Audit

## 1. Security & Privacy Controls Verified
- **Authentication & Sessions:** Argon2id password hashing (`pwdlib[argon2]`), HS256 JWT in `HttpOnly` cookie (`sts_access_token`), server-side `AuthenticationSession` tracking for immediate revocation on logout, login rate limiting.
- **CSRF & CORS:** Double-submit CSRF cookie (`sts_csrf_token`) + `X-CSRF-Token` header + trusted `Origin`/`Referer` validation (`http://127.0.0.1:5173`).
- **RBAC & Ownership:** Strict `tourist` vs `admin` separation; incident, location session, risk assessment, and notification queries enforce `user_id` / `recipient_user_id` ownership.
- **WebSockets:** Origin-validated, cookie-JWT + active DB session verified on handshake and messages; connections closed on logout.
- **Location Privacy:** Live GPS requires explicit user consent and is **never** persisted in browser `sessionStorage` or `localStorage`; only non-sensitive simulation preset IDs (`sts_sim_preset_v1`) are stored in `sessionStorage` and cleared on logout/`401`.
- **AI Safety:** Regex PII scrubbing (`_scrub_pii_for_llm`) removes email addresses before Gemini calls (limitation: arbitrary free-text names/addresses are not redacted); retrieved documents treated as untrusted text; 8 agent tools strictly read-only.

## 2. Final Credential Hygiene Audit
- Checked Git tracking and commit history: `backend/.env` is untracked and ignored by `.gitignore`; `backend/.env.example` contains placeholder values only; zero real API keys or DB passwords are committed in Git history.
- **Manual Rotation Checklist (Recommended Before Public GitHub Submission if Shared):**
  1. Rotate local PostgreSQL `smart_tourist_app` password if ever pasted into logs/chat.
  2. Rotate `GEMINI_API_KEY` and `OPENWEATHER_API_KEY` in Google AI Studio / OpenWeatherMap if needed.
  3. Regenerate `JWT_SECRET_KEY` (>= 32 random bytes) in `backend/.env` for fresh deployments.

# Step 6.9 — Risk Assessment Persistence & API Contracts

## 1. ORM Model & Alembic Migration

- Added `RiskAssessment` model (`risk_assessments` table) in [risk_assessment.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/models/risk_assessment.py), registered in [__init__.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/models/__init__.py).
- Created and applied Alembic migration `0005_add_risk_assessments` ([0005_add_risk_assessments_add_risk_assessments.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/alembic/versions/0005_add_risk_assessments_add_risk_assessments.py)) enforcing DB `CheckConstraint` guards on risk levels (`Low`, `Moderate`, `High`, `Unknown`) and `location_source` (`live_gps`, `simulation`, `manual_coordinates`, `none`).
- Verified `alembic current` -> `0005_add_risk_assessments (head)` and `alembic check` -> `No new upgrade operations detected.`.

## 2. Schemas & Endpoints

Created [risk.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/schemas/risk.py) and routers [risk.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/routers/risk.py) & [admin_risk.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/routers/admin_risk.py) mounted in [main.py](file:///C:/Users/ASUS/OneDrive/Desktop/Project-473/backend/app/main.py):

- `POST /api/v1/risk/assess`: CSRF-protected authenticated assessment trigger & persistence.
- `GET /api/v1/risk/history`: Owner-scoped paginated risk assessment history.
- `GET /api/v1/risk/latest`: Latest persisted assessment for the signed-in user.
- `GET /api/v1/admin/risk/summary`: Admin-only aggregated risk counts, recent snapshots, and boolean service health status (`openweather_configured`, `overpass_configured`, `nominatim_enabled`).

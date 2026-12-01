# Step 11.7 — Rule-Based Risk Assessment Integration

Updated `evaluate_geofence_rules` in [risk_assessment_service.py](file:///c:/Users/ASUS/OneDrive/Desktop/Project-473-v1/backend/app/services/risk_assessment_service.py):

- **Active Official Warnings:** Mapped by severity (`high` -> `GF_HIGH_ZONE` / High Risk; `moderate` -> `GF_MOD_ZONE` / Moderate Risk; `low` -> `GF_LOW_ZONE` / Low Risk) with `source_name` included in the explanation.
- **Permit-Required Areas (`permit_required`):** Mapped to informational `GF_PERMIT_REQUIRED` (`Low` physical severity) explaining entry permit applicability (`restriction_type`, `applicability`) rather than treating permit requirements as physical danger.
- **Historical Hazard Susceptibility (`is_historical=True`):** Mapped to `GF_HISTORICAL_HAZARD` (capped at `Moderate`) and explicitly labeled `"not an active emergency alert"`.
- **Data Isolation:** Historical destination assessments are never displayed as current conditions when the user switches destinations in [TouristSafetyPage.jsx](file:///c:/Users/ASUS/OneDrive/Desktop/Project-473-v1/frontend/src/pages/TouristSafetyPage.jsx).

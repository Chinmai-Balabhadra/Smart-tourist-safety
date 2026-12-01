from datetime import datetime, timezone
import json
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.models.geofence import Geofence
from app.models.location_session import LocationSession
from app.models.risk_assessment import RiskAssessment
from app.models.user import User
from app.schemas.risk import (
    AdminRiskSummaryResponse,
    ExternalServicesStatus,
    RiskAssessRequest,
    RiskAssessmentPublic,
    RiskLevel,
    TriggeredRuleItem,
)
from app.schemas.weather import WeatherCurrentResponse
from app.services.geofence_service import query_active_geofences_containing_point
from app.services.weather_service import weather_service


RULE_SET_VERSION = "v1.0-academic"
MAX_WEATHER_OBSERVATION_AGE_S = 3600


def evaluate_weather_rules(
    weather: Optional[WeatherCurrentResponse],
    *,
    now: Optional[datetime] = None,
) -> Tuple[RiskLevel, List[TriggeredRuleItem], List[str], str]:
    """Evaluate illustrative deterministic weather risk rules."""
    current_time = now or datetime.now(timezone.utc)
    if weather is None or not weather.available:
        reason = weather.detail if weather and weather.detail else "Weather observation unavailable."
        return (
            "Unknown",
            [
                TriggeredRuleItem(
                    code="WX_DATA_UNAVAILABLE",
                    source="data_availability",
                    severity="Unknown",
                    summary=reason,
                )
            ],
            ["Current weather observation"],
            "Weather data unavailable",
        )

    observed_at = weather.observed_at
    if observed_at is not None and observed_at.tzinfo is None:
        observed_at = observed_at.replace(tzinfo=timezone.utc)

    is_stale = bool(
        weather.stale
        or (
            observed_at is not None
            and (current_time - observed_at).total_seconds() > MAX_WEATHER_OBSERVATION_AGE_S
        )
    )
    if is_stale:
        return (
            "Unknown",
            [
                TriggeredRuleItem(
                    code="WX_DATA_STALE",
                    source="data_availability",
                    severity="Unknown",
                    summary="Weather observation is stale (> 1 hour old or cached after outage); cannot confirm current weather risk.",
                )
            ],
            ["Fresh weather observation"],
            "Stale cached weather (> 1h or fallback)",
        )

    high_rules: List[TriggeredRuleItem] = []
    mod_rules: List[TriggeredRuleItem] = []

    code = weather.weather_code
    cond = (weather.weather_condition or "").strip().lower()
    wind = weather.wind_speed_ms
    vis = weather.visibility_m
    temp = weather.temperature_c

    is_thunderstorm = (code is not None and 200 <= code <= 232) or ("thunderstorm" in cond)
    if is_thunderstorm:
        high_rules.append(
            TriggeredRuleItem(
                code="WX_HIGH_THUNDERSTORM",
                source="weather",
                severity="High",
                summary=f"Thunderstorm condition detected ({weather.weather_description or weather.weather_condition}).",
            )
        )

    if wind is not None:
        if wind >= 15.0:
            high_rules.append(
                TriggeredRuleItem(
                    code="WX_HIGH_WIND",
                    source="weather",
                    severity="High",
                    summary=f"High wind speed {wind:.1f} m/s (>= 15.0 m/s threshold).",
                )
            )
        elif wind >= 10.0:
            mod_rules.append(
                TriggeredRuleItem(
                    code="WX_MOD_WIND",
                    source="weather",
                    severity="Moderate",
                    summary=f"Elevated wind speed {wind:.1f} m/s (10.0–14.9 m/s threshold).",
                )
            )

    if vis is not None:
        if vis < 500:
            high_rules.append(
                TriggeredRuleItem(
                    code="WX_HIGH_VISIBILITY",
                    source="weather",
                    severity="High",
                    summary=f"Very low visibility {vis} m (< 500 m threshold).",
                )
            )
        elif vis < 2000:
            mod_rules.append(
                TriggeredRuleItem(
                    code="WX_MOD_VISIBILITY",
                    source="weather",
                    severity="Moderate",
                    summary=f"Reduced visibility {vis} m (500–1999 m threshold).",
                )
            )

    if temp is not None:
        if temp >= 42.0:
            high_rules.append(
                TriggeredRuleItem(
                    code="WX_HIGH_HEAT",
                    source="weather",
                    severity="High",
                    summary=f"Extreme heat indicator {temp:.1f} °C (>= 42.0 °C threshold).",
                )
            )
        elif temp <= 0.0:
            high_rules.append(
                TriggeredRuleItem(
                    code="WX_HIGH_FREEZE",
                    source="weather",
                    severity="High",
                    summary=f"Freezing temperature indicator {temp:.1f} °C (<= 0.0 °C threshold).",
                )
            )
        elif temp >= 35.0:
            mod_rules.append(
                TriggeredRuleItem(
                    code="WX_MOD_HEAT",
                    source="weather",
                    severity="Moderate",
                    summary=f"Elevated heat indicator {temp:.1f} °C (35.0–41.9 °C threshold).",
                )
            )
        elif temp <= 5.0:
            mod_rules.append(
                TriggeredRuleItem(
                    code="WX_MOD_COLD",
                    source="weather",
                    severity="Moderate",
                    summary=f"Cold temperature indicator {temp:.1f} °C (0.1–5.0 °C threshold).",
                )
            )

    is_precip = (
        (code is not None and (300 <= code <= 321 or 500 <= code <= 531 or 600 <= code <= 622))
        or cond in {"rain", "drizzle", "snow"}
        or (weather.rain_1h_mm is not None and weather.rain_1h_mm > 0.0)
        or (weather.snow_1h_mm is not None and weather.snow_1h_mm > 0.0)
    )
    if is_precip and not is_thunderstorm:
        mod_rules.append(
            TriggeredRuleItem(
                code="WX_MOD_PRECIPITATION",
                source="weather",
                severity="Moderate",
                summary=f"Rain/snow precipitation detected ({weather.weather_description or weather.weather_condition or 'precipitation'}).",
            )
        )

    freshness = (
        f"Observed {observed_at.isoformat()}" if observed_at is not None else "Live response (timestamp omitted)"
    )

    if high_rules:
        return "High", high_rules + mod_rules, [], freshness
    if mod_rules:
        return "Moderate", mod_rules, [], freshness

    # Verify essential fields exist before classifying weather as Low
    missing: List[str] = []
    if temp is None:
        missing.append("Temperature")
    if wind is None:
        missing.append("Wind speed")
    if code is None and not weather.weather_condition:
        missing.append("Weather condition")

    if missing:
        return (
            "Unknown",
            [
                TriggeredRuleItem(
                    code="WX_INCOMPLETE_METRICS",
                    source="data_availability",
                    severity="Unknown",
                    summary=f"Insufficient weather metrics ({', '.join(missing)}) to confirm Low weather risk.",
                )
            ],
            missing,
            freshness,
        )

    return "Low", [], [], freshness


def evaluate_geofence_rules(
    matching_geofences: Optional[List[Geofence]],
) -> Tuple[RiskLevel, List[TriggeredRuleItem], bool]:
    """Evaluate active PostGIS geofence matches into illustrative risk indicators."""
    if matching_geofences is None:
        return (
            "Unknown",
            [
                TriggeredRuleItem(
                    code="GF_COORDS_UNAVAILABLE",
                    source="data_availability",
                    severity="Unknown",
                    summary="Coordinates not available for PostGIS geofence check.",
                )
            ],
            False,
        )

    if not matching_geofences:
        return "Low", [], False

    rules: List[TriggeredRuleItem] = []
    highest: RiskLevel = "Low"
    demo_involved = any(gf.is_demo for gf in matching_geofences)

    for gf in matching_geofences:
        sev = (gf.severity or "").lower()
        prefix = "[DEMO] " if gf.is_demo else ""
        source_note = f" Source: {gf.source_name}." if gf.source_name else ""

        if gf.zone_category == "permit_required":
            rules.append(
                TriggeredRuleItem(
                    code="GF_PERMIT_REQUIRED",
                    source="geofence",
                    severity="Low",
                    is_demo=gf.is_demo,
                    summary=(
                        f"{prefix}Permit-controlled area '{gf.name}' ({gf.restriction_type or 'Permit Required'}). "
                        f"{gf.applicability or 'Check official entry permit requirements.'}{source_note}"
                    ),
                )
            )
            continue

        if gf.is_historical:
            if highest != "High":
                highest = "Moderate"
            rules.append(
                TriggeredRuleItem(
                    code="GF_HISTORICAL_HAZARD",
                    source="geofence",
                    severity="Moderate",
                    is_demo=gf.is_demo,
                    summary=(
                        f"{prefix}Historical hazard susceptibility zone '{gf.name}' "
                        f"({gf.hazard_type or gf.zone_category}) — not an active emergency alert.{source_note}"
                    ),
                )
            )
            continue

        if sev == "high":
            highest = "High"
            rules.append(
                TriggeredRuleItem(
                    code="GF_HIGH_ZONE",
                    source="geofence",
                    severity="High",
                    is_demo=gf.is_demo,
                    summary=f"{prefix}Inside high-severity safety zone '{gf.name}' ({gf.zone_category}).{source_note}",
                )
            )
        elif sev == "moderate":
            if highest != "High":
                highest = "Moderate"
            rules.append(
                TriggeredRuleItem(
                    code="GF_MOD_ZONE",
                    source="geofence",
                    severity="Moderate",
                    is_demo=gf.is_demo,
                    summary=f"{prefix}Inside moderate-severity safety zone '{gf.name}' ({gf.zone_category}).{source_note}",
                )
            )
        else:
            rules.append(
                TriggeredRuleItem(
                    code="GF_LOW_ZONE",
                    source="geofence",
                    severity="Low",
                    is_demo=gf.is_demo,
                    summary=f"{prefix}Inside advisory safety zone '{gf.name}' ({gf.zone_category}).{source_note}",
                )
            )

    return highest, rules, demo_involved


def aggregate_overall_risk(
    weather_risk: RiskLevel,
    geofence_risk: RiskLevel,
) -> RiskLevel:
    """
    Deterministic precedence policy:
    1. Any High indicator -> High (never hidden by missing second source).
    2. Otherwise, any Unknown essential source -> Unknown.
    3. Otherwise, any Moderate indicator -> Moderate.
    4. Both Low -> Low.
    """
    if "High" in (weather_risk, geofence_risk):
        return "High"
    if "Unknown" in (weather_risk, geofence_risk):
        return "Unknown"
    if "Moderate" in (weather_risk, geofence_risk):
        return "Moderate"
    return "Low"


def build_precautions(overall_risk: RiskLevel, location_source: str) -> List[str]:
    tips = [
        "Monitor official local authority advisories and current weather updates before travel.",
    ]
    if overall_risk == "High":
        tips.append("Exercise elevated caution, postpone exposed outdoor movement if unsafe, and keep emergency contacts ready.")
    elif overall_risk == "Moderate":
        tips.append("Stay alert to changing local conditions and verify weather/route status before departing.")
    elif overall_risk == "Unknown":
        tips.append("Key weather or location information is missing/stale; avoid assuming safe conditions without confirmation.")
    else:
        tips.append("No configured elevated rule indicators were triggered; maintain normal travel awareness.")

    if location_source == "simulation":
        tips.append("Reminder: Simulation mode combines real external weather (when available) with synthetic demonstration geofences.")
    return tips


def serialize_risk_assessment(
    row: RiskAssessment,
    *,
    user_name: Optional[str] = None,
) -> RiskAssessmentPublic:
    raw_rules = json.loads(row.triggered_rules_json or "[]")
    triggered_rules = [TriggeredRuleItem(**item) for item in raw_rules]
    avail = json.loads(row.data_availability_json or "{}")
    missing_info = avail.get("missing_information", [])
    freshness = avail.get("data_freshness", "Unknown")

    return RiskAssessmentPublic(
        id=row.id,
        user_id=row.user_id,
        location_session_id=row.location_session_id,
        location_source=row.location_source,
        destination_label=row.destination_label,
        overall_risk_level=row.overall_risk_level,
        weather_risk_level=row.weather_risk_level,
        geofence_risk_level=row.geofence_risk_level,
        triggered_rules=triggered_rules,
        explanation=row.explanation,
        missing_information=missing_info,
        data_availability=avail,
        data_freshness=freshness,
        weather_observed_at=row.weather_observed_at,
        is_demo=row.is_demo,
        rule_set_version=row.rule_set_version,
        assessed_at=row.assessed_at,
        general_precautions=build_precautions(row.overall_risk_level, row.location_source),
        user_name=user_name,
    )


def evaluate_risk_read_only(
    db: Session,
    *,
    latitude: Optional[float],
    longitude: Optional[float],
    location_source: str = "none",
    destination_label: Optional[str] = None,
    bypass_weather_cache: bool = False,
    weather_override: Optional[WeatherCurrentResponse] = None,
) -> Dict[str, Any]:
    """Pure read-only deterministic risk evaluation (writes zero rows to PostgreSQL)."""
    has_coords = latitude is not None and longitude is not None
    weather_resp: Optional[WeatherCurrentResponse] = None
    matching_geofences: Optional[List[Geofence]] = None
    missing_items: List[str] = []

    if has_coords:
        assert latitude is not None and longitude is not None
        weather_resp = (
            weather_override
            if weather_override is not None
            else weather_service.get_current_weather(
                latitude,
                longitude,
                bypass_cache=bypass_weather_cache,
            )
        )
        matching_geofences = query_active_geofences_containing_point(
            db,
            latitude,
            longitude,
            is_demo=(location_source == "simulation"),
        )
    else:
        missing_items.append("Coordinates not provided")

    wx_risk, wx_rules, wx_missing, wx_freshness = evaluate_weather_rules(weather_resp)
    gf_risk, gf_rules, gf_demo = evaluate_geofence_rules(matching_geofences)
    overall_risk = aggregate_overall_risk(wx_risk, gf_risk)

    all_rules = wx_rules + gf_rules
    all_missing = list(dict.fromkeys(missing_items + wx_missing))

    wx_summary = (
        f"Real weather observations ({weather_resp.location_name or 'selected coordinates'}): {wx_risk} risk."
        if weather_resp and weather_resp.available
        else f"Weather observations: {wx_risk} ({weather_resp.detail if weather_resp and weather_resp.detail else 'unavailable'})."
    )
    gf_summary = (
        f"Synthetic/demonstration geofences ({len(matching_geofences)} active match(es)): {gf_risk} risk."
        if matching_geofences is not None
        else "Geofence evaluation: Unknown (coordinates not provided)."
    )
    explanation = f"Overall illustrative risk: {overall_risk}. {wx_summary} {gf_summary}"
    if all_missing:
        explanation += f" Missing/incomplete data: {', '.join(all_missing)}."

    is_demo = bool(location_source == "simulation" or gf_demo)
    resolved_label = destination_label
    if not resolved_label and weather_resp and weather_resp.location_name:
        resolved_label = (
            f"{weather_resp.location_name}, {weather_resp.country_code}"
            if weather_resp.country_code
            else weather_resp.location_name
        )

    avail_payload = {
        "weather_available": bool(weather_resp and weather_resp.available),
        "weather_stale": bool(weather_resp and weather_resp.stale),
        "geofence_evaluated": matching_geofences is not None,
        "missing_information": all_missing,
        "data_freshness": wx_freshness,
    }
    return {
        "overall_risk_level": overall_risk,
        "weather_risk_level": wx_risk,
        "geofence_risk_level": gf_risk,
        "triggered_rules": [r.model_dump() for r in all_rules],
        "explanation": explanation,
        "data_availability": avail_payload,
        "weather_observed_at": weather_resp.observed_at if weather_resp else None,
        "is_demo": is_demo,
        "destination_label": resolved_label,
        "precautions": build_precautions(overall_risk, location_source),
        "disclaimer": (
            "Illustrative academic risk indicator only — not an official emergency warning or "
            "safety guarantee."
        ),
    }


def perform_and_persist_risk_assessment(
    db: Session,
    *,
    user: User,
    payload: RiskAssessRequest,
    weather_override: Optional[WeatherCurrentResponse] = None,
) -> RiskAssessmentPublic:
    """Evaluate weather + PostGIS geofences deterministically and persist bounded snapshot."""
    session_id = payload.location_session_id

    if session_id is not None:
        owned = (
            db.query(LocationSession.id)
            .filter(LocationSession.id == session_id, LocationSession.user_id == user.id)
            .first()
        )
        if owned is None:
            session_id = None

    evaluated = evaluate_risk_read_only(
        db,
        latitude=payload.latitude,
        longitude=payload.longitude,
        location_source=payload.location_source,
        destination_label=payload.destination_label,
        bypass_weather_cache=payload.bypass_weather_cache,
        weather_override=weather_override,
    )

    row = RiskAssessment(
        user_id=user.id,
        location_session_id=session_id,
        location_source=payload.location_source,
        destination_label=evaluated["destination_label"],
        overall_risk_level=evaluated["overall_risk_level"],
        weather_risk_level=evaluated["weather_risk_level"],
        geofence_risk_level=evaluated["geofence_risk_level"],
        triggered_rules_json=json.dumps(evaluated["triggered_rules"]),
        explanation=evaluated["explanation"],
        data_availability_json=json.dumps(evaluated["data_availability"]),
        weather_observed_at=evaluated["weather_observed_at"],
        is_demo=evaluated["is_demo"],
        rule_set_version=RULE_SET_VERSION,
    )
    db.add(row)
    db.commit()
    db.refresh(row)

    return serialize_risk_assessment(row, user_name=user.full_name)


def compute_admin_risk_summary(db: Session) -> AdminRiskSummaryResponse:
    settings = get_settings()
    level_counts = dict(
        db.query(RiskAssessment.overall_risk_level, func.count(RiskAssessment.id))
        .group_by(RiskAssessment.overall_risk_level)
        .all()
    )
    total = sum(level_counts.values())
    demo_count = (
        db.query(func.count(RiskAssessment.id))
        .filter(RiskAssessment.is_demo.is_(True))
        .scalar()
        or 0
    )
    live_gps_count = (
        db.query(func.count(RiskAssessment.id))
        .filter(RiskAssessment.location_source == "live_gps")
        .scalar()
        or 0
    )
    recent_rows = (
        db.query(RiskAssessment)
        .options(joinedload(RiskAssessment.user))
        .order_by(RiskAssessment.assessed_at.desc(), RiskAssessment.id.desc())
        .limit(10)
        .all()
    )

    return AdminRiskSummaryResponse(
        total=int(total),
        low=int(level_counts.get("Low", 0)),
        moderate=int(level_counts.get("Moderate", 0)),
        high=int(level_counts.get("High", 0)),
        unknown=int(level_counts.get("Unknown", 0)),
        demo_assessments=int(demo_count),
        live_gps_assessments=int(live_gps_count),
        recent_assessments=[
            serialize_risk_assessment(
                r, user_name=r.user.full_name if r.user else None
            )
            for r in recent_rows
        ],
        external_services=ExternalServicesStatus(
            openweather_configured=settings.is_openweather_configured,
            overpass_configured=bool(settings.overpass_api_url.strip()),
            nominatim_enabled=settings.nominatim_enabled,
        ),
    )

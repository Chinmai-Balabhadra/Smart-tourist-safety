from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from dataclasses import dataclass, field
import json
import logging
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

from google.genai import types as genai_types
from langchain_core.tools import BaseTool, tool
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.incident import Incident
from app.models.location_session import LocationSession
from app.schemas.agent import AgentLocationContextInput, ToolExecutionSummary
from app.services.facilities_service import facilities_service
from app.services.geofence_service import (
    list_geofences_public,
    query_active_geofences_containing_point,
)
from app.services.incident_service import serialize_history_entries
from app.services.rag_service import RetrievedSource, rag_service
from app.services.risk_assessment_service import evaluate_risk_read_only
from app.services.weather_service import weather_service


logger = logging.getLogger(__name__)

# Strict agent-to-tool allowlist (zero write/admin/SQL/shell tools permitted)
AGENT_TOOL_ALLOWLIST: Dict[str, Tuple[str, ...]] = {
    "safety_agent": ("get_location", "get_weather", "check_geofence", "get_risk_level"),
    "knowledge_agent": ("search_knowledge_base",),
    "incident_support_agent": (
        "get_location",
        "find_hospitals",
        "find_police_stations",
        "get_incident_status",
    ),
}


@dataclass
class ToolRuntimeContext:
    """Trusted server-side context injected into read-only tools (never controlled by LLM)."""

    user_id: int
    db: Session
    client_location: Optional[AgentLocationContextInput] = None
    deadline_mono: float = 0.0
    max_tool_calls: int = 6
    per_tool_timeout_s: float = 15.0
    tool_calls_used: int = 0
    executed_tools: List[str] = field(default_factory=list)
    tool_summaries: List[ToolExecutionSummary] = field(default_factory=list)
    collected_sources: List[RetrievedSource] = field(default_factory=list)
    collected_facilities: List[Dict[str, Any]] = field(default_factory=list)
    collected_weather: Optional[Dict[str, Any]] = None
    collected_geofences: Optional[Dict[str, Any]] = None
    collected_risk: Optional[Dict[str, Any]] = None
    tool_outcomes: Dict[str, str] = field(default_factory=dict)
    budget_exhausted: bool = False
    deadline_exceeded: bool = False
    provider_availability: Dict[str, Any] = field(default_factory=dict)
    duplicate_cache: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    resolved_location_mode: str = "none"
    resolved_destination_label: Optional[str] = None
    resolved_is_demo: bool = False
    conversation_history: List[Dict[str, str]] = field(default_factory=list)


def resolve_authorized_location(ctx: ToolRuntimeContext) -> Dict[str, Any]:
    """Resolve tourist's authorized location from DB active session or validated client context.

    Keeps precise coordinates inside trusted backend services; exposes only minimized metadata
    in LLM-facing payloads.
    """
    # 1. Prefer active LocationSession in PostgreSQL if it has coordinates
    active_sess = ctx.db.scalar(
        select(LocationSession)
        .where(LocationSession.user_id == ctx.user_id, LocationSession.is_active.is_(True))
        .order_by(desc(LocationSession.id))
        .limit(1)
    )
    if (
        active_sess is not None
        and active_sess.latest_latitude is not None
        and active_sess.latest_longitude is not None
    ):
        mode = "simulation" if active_sess.mode == "simulation" else "live_gps"
        consent = bool(active_sess.consent_given or mode == "simulation")
        if mode == "live_gps" and not consent:
            return {
                "has_location": False,
                "location_mode": "none",
                "is_demo": False,
                "consent_given": False,
                "destination_label": None,
                "detail": "Live GPS consent has not been granted.",
                "_lat": None,
                "_lon": None,
            }
        ctx.resolved_location_mode = mode
        ctx.resolved_is_demo = mode == "simulation"
        ctx.resolved_destination_label = (
            "Active Simulation Location" if mode == "simulation" else "Consented Active GPS Session"
        )
        return {
            "has_location": True,
            "location_mode": mode,
            "is_demo": mode == "simulation",
            "consent_given": consent,
            "destination_label": ctx.resolved_destination_label,
            "_lat": float(active_sess.latest_latitude),
            "_lon": float(active_sess.latest_longitude),
        }

    # 2. Fall back to explicitly supplied validated client location_context
    loc = ctx.client_location
    if loc is not None and loc.latitude is not None and loc.longitude is not None:
        if loc.location_source == "live_gps" and not loc.location_consent_given:
            return {
                "has_location": False,
                "location_mode": "none",
                "is_demo": False,
                "consent_given": False,
                "destination_label": None,
                "detail": "Explicit browser GPS consent is required before using live GPS coordinates.",
                "_lat": None,
                "_lon": None,
            }
        is_demo = bool(loc.is_demo or loc.location_source == "simulation")
        ctx.resolved_location_mode = loc.location_source
        ctx.resolved_is_demo = is_demo
        ctx.resolved_destination_label = loc.destination_label or (
            "Simulation Preset" if loc.location_source == "simulation" else "Selected Coordinates"
        )
        return {
            "has_location": True,
            "location_mode": loc.location_source,
            "is_demo": is_demo,
            "consent_given": bool(loc.location_consent_given),
            "destination_label": ctx.resolved_destination_label,
            "_lat": float(loc.latitude),
            "_lon": float(loc.longitude),
        }

    return {
        "has_location": False,
        "location_mode": "none",
        "is_demo": False,
        "consent_given": False,
        "destination_label": None,
        "detail": "No authorized location or simulation preset is currently selected.",
        "_lat": None,
        "_lon": None,
    }


def _public_location_view(loc: Dict[str, Any]) -> Dict[str, Any]:
    """Strip internal _lat/_lon so precise GPS coordinates are never sent to Gemini."""
    return {k: v for k, v in loc.items() if not k.startswith("_")}


# ---------------- Typed Tool Input Schemas ----------------


class EmptyToolInput(BaseModel):
    pass


class FacilitiesSearchInput(BaseModel):
    radius_m: int = Field(default=5000, ge=500, le=10000)
    limit: int = Field(default=5, ge=1, le=10)


class KnowledgeSearchInput(BaseModel):
    query: str = Field(..., min_length=2, max_length=400)


class IncidentStatusInput(BaseModel):
    incident_ref: Optional[str] = Field(default=None, max_length=40)


# ---------------- 8 Read-Only LangChain Tool Definitions ----------------


@tool(args_schema=EmptyToolInput)
def get_location() -> str:
    """Get the authenticated tourist's current authorized location context (mode, label, availability)."""
    return "get_location tool metadata"


@tool(args_schema=EmptyToolInput)
def get_weather() -> str:
    """Get real-time weather conditions at the tourist's current authorized location."""
    return "get_weather tool metadata"


@tool(args_schema=FacilitiesSearchInput)
def find_hospitals(radius_m: int = 5000, limit: int = 5) -> str:
    """Find nearby hospitals around the tourist's current authorized location."""
    return f"find_hospitals({radius_m}, {limit})"


@tool(args_schema=FacilitiesSearchInput)
def find_police_stations(radius_m: int = 5000, limit: int = 5) -> str:
    """Find nearby police stations around the tourist's current authorized location."""
    return f"find_police_stations({radius_m}, {limit})"


@tool(args_schema=EmptyToolInput)
def check_geofence() -> str:
    """Check active demonstration geofence zones containing the tourist's current location (read-only)."""
    return "check_geofence tool metadata"


@tool(args_schema=EmptyToolInput)
def get_risk_level() -> str:
    """Evaluate deterministic rule-based weather and geofence risk at the tourist's location (read-only)."""
    return "get_risk_level tool metadata"


@tool(args_schema=KnowledgeSearchInput)
def search_knowledge_base(query: str) -> str:
    """Search the verified Indian disaster safety, weather, and first-aid FAISS knowledge base."""
    return f"search_knowledge_base({query})"


@tool(args_schema=IncidentStatusInput)
def get_incident_status(incident_ref: Optional[str] = None) -> str:
    """Check the status and history of an incident belonging to the authenticated tourist."""
    return f"get_incident_status({incident_ref})"


LANGCHAIN_TOOLS: Dict[str, BaseTool] = {
    "get_location": get_location,
    "get_weather": get_weather,
    "find_hospitals": find_hospitals,
    "find_police_stations": find_police_stations,
    "check_geofence": check_geofence,
    "get_risk_level": get_risk_level,
    "search_knowledge_base": search_knowledge_base,
    "get_incident_status": get_incident_status,
}


def build_gemini_declarations(tool_names: Tuple[str, ...]) -> List[genai_types.FunctionDeclaration]:
    """Convert approved LangChain tool definitions into Google GenAI FunctionDeclarations."""
    decls: List[genai_types.FunctionDeclaration] = []
    for name in tool_names:
        lc_tool = LANGCHAIN_TOOLS[name]
        if name in ("find_hospitals", "find_police_stations"):
            schema = genai_types.Schema(
                type=genai_types.Type.OBJECT,
                properties={
                    "radius_m": genai_types.Schema(
                        type=genai_types.Type.INTEGER,
                        description="Search radius in metres (500 to 10000).",
                    ),
                    "limit": genai_types.Schema(
                        type=genai_types.Type.INTEGER,
                        description="Maximum results to return (1 to 10).",
                    ),
                },
            )
        elif name == "search_knowledge_base":
            schema = genai_types.Schema(
                type=genai_types.Type.OBJECT,
                properties={
                    "query": genai_types.Schema(
                        type=genai_types.Type.STRING,
                        description="Focused safety/disaster/first-aid search query.",
                    )
                },
                required=["query"],
            )
        elif name == "get_incident_status":
            schema = genai_types.Schema(
                type=genai_types.Type.OBJECT,
                properties={
                    "incident_ref": genai_types.Schema(
                        type=genai_types.Type.STRING,
                        description="Optional incident reference ID like STS-20261130-XXXXXXXX.",
                    )
                },
            )
        else:
            schema = genai_types.Schema(
                type=genai_types.Type.OBJECT,
                properties={},
            )

        decls.append(
            genai_types.FunctionDeclaration(
                name=lc_tool.name,
                description=lc_tool.description,
                parameters=schema,
            )
        )
    return decls


class ToolExecutionService:
    """Enforces allowlists, schema validation, execution limits, dedup, timeouts, and read-only safety."""

    @staticmethod
    def _exec_get_location(ctx: ToolRuntimeContext, _: BaseModel) -> Tuple[str, Dict[str, Any], str, bool]:
        loc = resolve_authorized_location(ctx)
        pub = _public_location_view(loc)
        if loc["has_location"]:
            summary = f"Resolved authorized location ({loc['location_mode']}: {loc['destination_label']})."
            return "ok", pub, summary, False
        summary = loc.get("detail") or "No authorized location available."
        return "unavailable", pub, summary, False

    @staticmethod
    def _exec_get_weather(ctx: ToolRuntimeContext, _: BaseModel) -> Tuple[str, Dict[str, Any], str, bool]:
        loc = resolve_authorized_location(ctx)
        if not loc["has_location"]:
            ctx.provider_availability["weather"] = "missing_location"
            return (
                "unavailable",
                {"available": False, "detail": loc.get("detail") or "Location required for weather lookup."},
                "Weather skipped: no authorized location available.",
                False,
            )
        wx = weather_service.get_current_weather(loc["_lat"], loc["_lon"])
        ctx.provider_availability["weather"] = wx.provider_status
        payload = {
            "available": wx.available,
            "provider_status": wx.provider_status,
            "cached": wx.cached,
            "stale": wx.stale,
            "location_name": wx.location_name or loc["destination_label"],
            "weather_condition": wx.weather_condition,
            "weather_description": wx.weather_description,
            "temperature_c": wx.temperature_c,
            "feels_like_c": wx.feels_like_c,
            "humidity_pct": wx.humidity_pct,
            "wind_speed_ms": wx.wind_speed_ms,
            "observed_at": wx.observed_at.isoformat() if wx.observed_at else None,
            "detail": wx.detail,
        }
        if wx.available:
            ctx.collected_weather = payload
            summary = (
                f"Weather tool returned {wx.weather_condition or 'conditions'} "
                f"({wx.temperature_c}°C, cached={wx.cached}, stale={wx.stale})."
            )
            return "ok", payload, summary, wx.cached
        return "unavailable", payload, f"Weather provider unavailable ({wx.provider_status}).", False

    @staticmethod
    def _exec_facilities(
        ctx: ToolRuntimeContext,
        args: FacilitiesSearchInput,
        category: str,
    ) -> Tuple[str, Dict[str, Any], str, bool]:
        loc = resolve_authorized_location(ctx)
        key_name = "hospitals" if category == "hospital" else "police_stations"
        if not loc["has_location"]:
            ctx.provider_availability[key_name] = "missing_location"
            return (
                "unavailable",
                {"available": False, "items": [], "detail": loc.get("detail") or "Location required."},
                f"{key_name.replace('_', ' ').title()} lookup skipped: no authorized location.",
                False,
            )

        remaining_s = (ctx.deadline_mono - time.monotonic()) if ctx.deadline_mono > 0 else ctx.per_tool_timeout_s
        effective_timeout = (
            max(2.0, min(ctx.per_tool_timeout_s, remaining_s - 1.5))
            if ctx.deadline_mono > 0
            else ctx.per_tool_timeout_s
        )
        res = facilities_service.search_nearby_facilities(
            latitude=loc["_lat"],
            longitude=loc["_lon"],
            radius_m=args.radius_m,
            category=category,
            limit=args.limit,
            timeout_seconds=effective_timeout,
        )
        ctx.provider_availability[key_name] = res.provider_status
        items = [
            {
                "name": it.name,
                "category": it.category,
                "distance_m": it.distance_m,
                "address": it.address,
                "phone": it.phone,
                "osm_url": it.osm_url,
                "is_demo_fallback": res.is_demo_fallback,
            }
            for it in res.items
        ]
        if res.available:
            existing_keys = {(f.get("category"), f.get("osm_url"), f.get("name")) for f in ctx.collected_facilities}
            for item in items:
                k = (item.get("category"), item.get("osm_url"), item.get("name"))
                if k not in existing_keys:
                    ctx.collected_facilities.append(item)
                    existing_keys.add(k)
        payload = {
            "available": res.available,
            "provider_status": res.provider_status,
            "cached": res.cached,
            "is_demo_fallback": res.is_demo_fallback,
            "radius_m": res.radius_m,
            "total_count": res.total_count,
            "items": items,
            "disclaimer": (
                "Listing reflects OpenStreetMap/fallback data only and does not verify "
                "real-time operational status, open hours, or bed availability."
            ),
            "detail": res.detail,
        }
        if res.available:
            summary = f"Found {res.total_count} {category} listing(s) within {res.radius_m}m (cached={res.cached})."
            return "ok", payload, summary, res.cached
        return "unavailable", payload, f"{category.title()} lookup unavailable ({res.provider_status}).", False

    @staticmethod
    def _exec_check_geofence(ctx: ToolRuntimeContext, _: BaseModel) -> Tuple[str, Dict[str, Any], str, bool]:
        loc = resolve_authorized_location(ctx)
        if not loc["has_location"]:
            ctx.provider_availability["geofence"] = "missing_location"
            return (
                "unavailable",
                {"evaluated": False, "zones": [], "detail": loc.get("detail") or "Location required."},
                "Geofence check skipped: no authorized location available.",
                False,
            )
        is_demo_mode = bool(loc.get("is_demo"))
        zones = query_active_geofences_containing_point(
            ctx.db,
            loc["_lat"],
            loc["_lon"],
            is_demo=is_demo_mode,
        )
        containing_ids = {z.id for z in zones}
        nearby_candidates = (
            list_geofences_public(
                ctx.db,
                active_only=True,
                is_demo=is_demo_mode,
                lat=loc["_lat"],
                lon=loc["_lon"],
                radius_m=50000.0,
                limit=10,
            )
            if not is_demo_mode
            else []
        )
        nearby_zones = [
            {
                "name": z.name,
                "category": z.zone_category,
                "severity": z.severity,
                "hazard_type": z.hazard_type,
                "distance_km": round((z.distance_m or 0.0) / 1000.0, 1),
                "source_name": z.source_name,
            }
            for z in nearby_candidates
            if z.id not in containing_ids and not z.contains_point
        ]
        ctx.provider_availability["geofence"] = "ok"
        zone_items = [
            {
                "name": z.name,
                "category": z.zone_category,
                "severity": z.severity,
                "hazard_type": z.hazard_type,
                "warning_message": z.description,
                "instructions": z.instructions,
                "source_name": z.source_name,
                "source_url": z.source_url,
                "source_severity": z.source_severity,
                "source_urgency": z.source_urgency,
                "effective_at": z.effective_at.isoformat() if z.effective_at else None,
                "expires_at": z.expires_at.isoformat() if z.expires_at else None,
                "restriction_type": z.restriction_type,
                "applicability": z.applicability,
                "is_derived": bool(z.is_derived),
                "is_historical": bool(z.is_historical),
                "is_demo": bool(z.is_demo),
            }
            for z in zones
        ]
        payload = {
            "evaluated": True,
            "location_mode": loc["location_mode"],
            "active_match_count": len(zone_items),
            "zones": zone_items,
            "nearby_count": len(nearby_zones),
            "nearby_zones": nearby_zones,
            "notice": (
                "All geofences are synthetic academic demonstration zones."
                if is_demo_mode
                else "Real-world safety zones are filtered spatially by PostGIS containment and 50 km proximity. Absence of active zones does not confirm the destination is safe."
            ),
        }
        ctx.collected_geofences = payload
        summary = (
            f"Geofence check returned {len(zone_items)} active demonstration zone(s)."
            if is_demo_mode
            else f"Geofence check returned {len(zone_items)} zone(s) containing this location and {len(nearby_zones)} nearby zone(s) within 50 km."
        )
        return "ok", payload, summary, False

    @staticmethod
    def _exec_get_risk_level(ctx: ToolRuntimeContext, _: BaseModel) -> Tuple[str, Dict[str, Any], str, bool]:
        loc = resolve_authorized_location(ctx)
        res = evaluate_risk_read_only(
            ctx.db,
            latitude=loc["_lat"] if loc["has_location"] else None,
            longitude=loc["_lon"] if loc["has_location"] else None,
            location_source=loc["location_mode"],
            destination_label=loc.get("destination_label"),
        )
        ctx.provider_availability["risk_engine"] = "ok"
        ctx.collected_risk = res
        summary = (
            f"Read-only deterministic risk evaluated: {res['overall_risk_level']} "
            f"(weather={res['weather_risk_level']}, geofence={res['geofence_risk_level']})."
        )
        return "ok", res, summary, False

    @staticmethod
    def _exec_search_kb(ctx: ToolRuntimeContext, args: KnowledgeSearchInput) -> Tuple[str, Dict[str, Any], str, bool]:
        retrieval = rag_service.retrieve(args.query, conversation_history=ctx.conversation_history)
        ctx.provider_availability["knowledge_base"] = "ok" if retrieval.ready else "unavailable"
        if not retrieval.ready:
            return (
                "unavailable",
                {"ready": False, "insufficient_context": True, "sources": [], "detail": retrieval.detail},
                "Knowledge base index unavailable.",
                False,
            )
        if retrieval.insufficient_context or not retrieval.sources:
            return (
                "ok",
                {"ready": True, "insufficient_context": True, "sources": [], "detail": retrieval.detail},
                "Knowledge base search found insufficient matching guidance.",
                False,
            )

        # Assign sequential unique source IDs across multi-tool turns
        existing_chunk_ids = {s.chunk_id for s in ctx.collected_sources}
        returned_sources = []
        for s in retrieval.sources:
            if s.chunk_id not in existing_chunk_ids:
                new_sid = f"S{len(ctx.collected_sources) + 1}"
                mapped = RetrievedSource(
                    source_id=new_sid,
                    chunk_id=s.chunk_id,
                    doc_id=s.doc_id,
                    title=s.title,
                    publisher=s.publisher,
                    source_url=s.source_url,
                    topic=s.topic,
                    page_number=s.page_number,
                    page_end=s.page_end,
                    section_title=s.section_title,
                    similarity_score=s.similarity_score,
                    excerpt=s.excerpt,
                )
                ctx.collected_sources.append(mapped)
                existing_chunk_ids.add(s.chunk_id)
                returned_sources.append(mapped)
            else:
                existing = next(x for x in ctx.collected_sources if x.chunk_id == s.chunk_id)
                returned_sources.append(existing)

        payload = {
            "ready": True,
            "insufficient_context": False,
            "sources": [
                {
                    "source_id": s.source_id,
                    "title": s.title,
                    "publisher": s.publisher,
                    "page_number": s.page_number,
                    "page_end": s.page_end,
                    "section_title": s.section_title,
                    "source_url": s.source_url,
                    "excerpt": s.excerpt,
                }
                for s in returned_sources
            ],
        }
        summary = f"Knowledge base returned {len(returned_sources)} relevant passage(s)."
        return "ok", payload, summary, False

    @staticmethod
    def _exec_get_incident_status(
        ctx: ToolRuntimeContext, args: IncidentStatusInput
    ) -> Tuple[str, Dict[str, Any], str, bool]:
        query = select(Incident).where(Incident.user_id == ctx.user_id)
        if args.incident_ref:
            query = query.where(Incident.incident_ref == args.incident_ref.strip())
        rows = ctx.db.scalars(query.order_by(desc(Incident.created_at)).limit(3)).all()

        if not rows:
            msg = (
                f"No incident matching '{args.incident_ref}' found for your account."
                if args.incident_ref
                else "You have no reported incidents on file."
            )
            return "ok", {"found": False, "incidents": [], "detail": msg}, msg, False

        items = []
        for inc in rows:
            history = serialize_history_entries(ctx.db, inc.id)
            items.append(
                {
                    "incident_ref": inc.incident_ref,
                    "title": inc.title,
                    "category": inc.category,
                    "status": inc.status,
                    "priority": inc.priority,
                    "created_at": inc.created_at.isoformat(),
                    "history": [
                        {
                            "to_status": h.to_status,
                            "note": h.note,
                            "created_at": h.created_at.isoformat(),
                        }
                        for h in history
                    ],
                }
            )
        summary = f"Retrieved {len(items)} authorized incident record(s) for current user."
        return "ok", {"found": True, "incidents": items}, summary, False

    def execute_tool(
        self,
        *,
        agent_name: str,
        tool_name: str,
        raw_args: Optional[Dict[str, Any]],
        ctx: ToolRuntimeContext,
    ) -> Dict[str, Any]:
        """Validate allowlist + schema + limits, execute read-only tool, and record summary."""
        allowed_for_agent = AGENT_TOOL_ALLOWLIST.get(agent_name, ())
        if tool_name not in LANGCHAIN_TOOLS or tool_name not in allowed_for_agent:
            summary = f"Blocked unauthorized tool call '{tool_name}' for {agent_name}."
            ctx.tool_summaries.append(
                ToolExecutionSummary(
                    tool_name=tool_name,
                    agent_name=agent_name,
                    status="skipped",
                    summary=summary,
                )
            )
            return {"error": summary}

        if ctx.tool_calls_used >= ctx.max_tool_calls:
            ctx.budget_exhausted = True
            ctx.tool_outcomes.setdefault(tool_name, "skipped")
            summary = f"Tool execution limit ({ctx.max_tool_calls}) reached; skipped '{tool_name}'."
            if not any(
                s.tool_name == tool_name and s.agent_name == agent_name and s.status == "skipped"
                for s in ctx.tool_summaries
            ):
                ctx.tool_summaries.append(
                    ToolExecutionSummary(
                        tool_name=tool_name,
                        agent_name=agent_name,
                        status="skipped",
                        summary=summary,
                    )
                )
            return {"error": summary}

        if ctx.deadline_mono > 0 and time.monotonic() >= ctx.deadline_mono:
            ctx.deadline_exceeded = True
            ctx.tool_outcomes.setdefault(tool_name, "skipped")
            summary = f"Request deadline exceeded before '{tool_name}'."
            if not any(
                s.tool_name == tool_name and s.agent_name == agent_name and s.status == "skipped"
                for s in ctx.tool_summaries
            ):
                ctx.tool_summaries.append(
                    ToolExecutionSummary(
                        tool_name=tool_name,
                        agent_name=agent_name,
                        status="skipped",
                        summary=summary,
                    )
                )
            return {"error": summary}

        lc_tool = LANGCHAIN_TOOLS[tool_name]
        schema_cls = lc_tool.args_schema
        try:
            validated_args = schema_cls(**(raw_args or {}))
        except ValidationError as exc:
            summary = f"Invalid arguments for '{tool_name}'."
            ctx.tool_summaries.append(
                ToolExecutionSummary(
                    tool_name=tool_name,
                    agent_name=agent_name,
                    status="error",
                    summary=summary,
                )
            )
            return {"error": f"{summary} ({exc.error_count()} validation error(s))"}

        dedup_key = f"{tool_name}:{json.dumps(validated_args.model_dump(), sort_keys=True)}"
        if dedup_key in ctx.duplicate_cache:
            cached_payload = ctx.duplicate_cache[dedup_key]
            ctx.tool_summaries.append(
                ToolExecutionSummary(
                    tool_name=tool_name,
                    agent_name=agent_name,
                    status="ok",
                    summary=f"Reused in-request result for '{tool_name}' (duplicate call prevented).",
                    cached=True,
                )
            )
            return cached_payload

        handlers: Dict[str, Callable[[], Tuple[str, Dict[str, Any], str, bool]]] = {
            "get_location": lambda: self._exec_get_location(ctx, validated_args),
            "get_weather": lambda: self._exec_get_weather(ctx, validated_args),
            "find_hospitals": lambda: self._exec_facilities(ctx, validated_args, "hospital"),
            "find_police_stations": lambda: self._exec_facilities(ctx, validated_args, "police"),
            "check_geofence": lambda: self._exec_check_geofence(ctx, validated_args),
            "get_risk_level": lambda: self._exec_get_risk_level(ctx, validated_args),
            "search_knowledge_base": lambda: self._exec_search_kb(ctx, validated_args),
            "get_incident_status": lambda: self._exec_get_incident_status(ctx, validated_args),
        }

        t0 = time.monotonic()
        ctx.tool_calls_used += 1
        ctx.executed_tools.append(tool_name)

        try:
            # Note: SQLAlchemy Session is not thread-safe across threads; run DB-backed tools inline,
            # while external HTTP tools already enforce explicit httpx timeouts.
            if tool_name in ("get_location", "check_geofence", "get_risk_level", "get_incident_status"):
                status_str, payload, summary_txt, was_cached = handlers[tool_name]()
            else:
                effective_fut_timeout = ctx.per_tool_timeout_s
                if ctx.deadline_mono > 0:
                    effective_fut_timeout = max(
                        1.0, min(ctx.per_tool_timeout_s, ctx.deadline_mono - time.monotonic())
                    )
                with ThreadPoolExecutor(max_workers=1) as pool:
                    fut = pool.submit(handlers[tool_name])
                    status_str, payload, summary_txt, was_cached = fut.result(
                        timeout=effective_fut_timeout
                    )
        except FuturesTimeoutError:
            status_str = "unavailable"
            payload = {"available": False, "error": f"Tool '{tool_name}' timed out."}
            summary_txt = f"Tool '{tool_name}' timed out."
            was_cached = False
            if tool_name == "search_knowledge_base":
                ctx.provider_availability["knowledge_base"] = "timeout"
            elif tool_name == "get_weather":
                ctx.provider_availability["weather"] = "timeout"
            elif tool_name == "find_hospitals":
                ctx.provider_availability["hospitals"] = "timeout"
            elif tool_name == "find_police_stations":
                ctx.provider_availability["police_stations"] = "timeout"
        except Exception as exc:
            logger.warning("Tool '%s' failed (%s)", tool_name, type(exc).__name__)
            status_str = "error"
            payload = {"available": False, "error": f"Tool '{tool_name}' encountered an error."}
            summary_txt = f"Tool '{tool_name}' failed ({type(exc).__name__})."
            was_cached = False

        dt_ms = int((time.monotonic() - t0) * 1000)
        ctx.tool_outcomes[tool_name] = status_str
        ctx.duplicate_cache[dedup_key] = payload
        ctx.tool_summaries.append(
            ToolExecutionSummary(
                tool_name=tool_name,
                agent_name=agent_name,
                status=status_str,  # type: ignore[arg-type]
                summary=summary_txt,
                cached=was_cached,
                duration_ms=dt_ms,
            )
        )
        return payload


tool_execution_service = ToolExecutionService()

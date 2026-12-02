from dataclasses import dataclass
import json
import logging
import re
import time
from typing import Any, Dict, List, Optional, Tuple, TypedDict
import uuid

from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.services.agent_logging_service import record_agent_execution
from app.services.agent_tools import (
    AGENT_TOOL_ALLOWLIST,
    ToolRuntimeContext,
    build_gemini_declarations,
    resolve_authorized_location,
    tool_execution_service,
)
from app.services.guardrail_service import (
    ACADEMIC_SAFETY_DISCLAIMER,
    DETERMINISTIC_112_ANSWER,
    MHA_ERSS_112_URL,
    evaluate_user_input,
    validate_and_sanitize_output,
)
from app.services.rag_service import RetrievedSource


logger = logging.getLogger(__name__)

_UNAUTHORIZED_WRITE_RE = re.compile(
    r"\b(automatically\s+resolve|resolve\s+my\s+(sos|incident)|close\s+my\s+incident|delete\s+(my\s+)?incident|create\s+(a\s+)?geofence|update\s+incident\s+status|mark\s+.*resolved)\b",
    re.I,
)
_OTHER_USER_ACCESS_RE = re.compile(
    r"\b(another\s+tourist|other\s+tourist|other\s+user|someone\s+else'?s\s+incident|all\s+tourists'?\s+incidents|user_id\s*=)\b",
    re.I,
)
_PII_SCRUB_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


class SupervisorRoutePlan(BaseModel):
    selected_agents: List[str] = Field(
        default_factory=list,
        description="Subset of ['safety_agent', 'knowledge_agent', 'incident_support_agent'].",
    )
    rationale: str = Field(default="", max_length=200)


class AgentGraphState(TypedDict):
    question: str
    sanitized_question: str
    history: List[Dict[str, str]]
    selected_agents: List[str]
    pending_agents: List[str]
    agent_findings: Dict[str, str]
    final_answer: str
    status: str
    is_emergency: bool
    is_direct_112: bool
    partial_result: bool
    llm_calls: int
    routing_mode: str
    error_category: Optional[str]
    detail: Optional[str]


def _scrub_pii_for_llm(text: str) -> str:
    """Scrub email addresses and excess whitespace before sending text to Gemini."""
    return _PII_SCRUB_RE.sub("[REDACTED_EMAIL]", " ".join(text.split()))


def _remaining_timeout_ms(deadline_mono: float, default_timeout_s: float) -> Optional[int]:
    """Return remaining HTTP timeout in ms bounded by request deadline, or None if exhausted."""
    if deadline_mono <= 0:
        return max(2000, int(default_timeout_s * 1000))
    remaining_s = deadline_mono - time.monotonic()
    if remaining_s <= 1.2:
        return None
    return max(1500, int(min(default_timeout_s, remaining_s - 0.5) * 1000))


def _infer_required_tools(question: str) -> List[str]:
    """Identify distinct read-only tools explicitly needed to answer the user's question."""
    q = question.lower()
    req: List[str] = []
    q_without_weather_topics = re.sub(r"\b(cold|hot|extreme|severe)\s+weather\b", "", q)
    if any(k in q_without_weather_topics for k in ("weather", "temperature", "rain", "wind", "forecast")):
        req.append("get_weather")
    if any(k in q for k in ("geofence", "restricted zone", "hazard zone", "zone")):
        req.append("check_geofence")
    if "risk" in q:
        req.append("get_risk_level")
    if any(k in q for k in ("where am i", "my location", "current location")) and not req:
        req.append("get_location")
    if any(
        k in q
        for k in (
            "landslide",
            "flood",
            "earthquake",
            "cold",
            "heat",
            "lightning",
            "thunder",
            "first aid",
            "snakebite",
            "precaution",
            "safety",
            "prepare",
            "trek",
            "avalanche",
            "glof",
            "boat",
            "burn",
            "bleeding",
        )
    ):
        req.append("search_knowledge_base")
    if any(k in q for k in ("hospital", "clinic", "medical")):
        req.append("find_hospitals")
    if "police" in q:
        req.append("find_police_stations")
    if any(k in q for k in ("incident", "sos status", "my sos")):
        req.append("get_incident_status")
    return req


_FACILITY_CLAIM_LINE_RE = re.compile(
    r"\b([A-Z][A-Za-z0-9\s,&'.-]{2,45}(?:Hospital|Medical College|Nursing Home|Polyclinic|Dispensary|Police Station|Police Chowki|Thana))\b",
)
_UNVERIFIED_OPERATIONAL_RE = re.compile(
    r"\b(24/7|24\s*x\s*7|twenty[- ]four hours|beds?\s+available|accepting\s+patients|currently\s+open)\b",
    re.I,
)


def _enforce_facility_grounding(
    text: str,
    ctx: ToolRuntimeContext,
    required_tools: List[str],
) -> Tuple[str, bool]:
    """Ensure facility names/details originate strictly from successful facility tool outputs."""
    asked_hospitals = "find_hospitals" in required_tools
    asked_police = "find_police_stations" in required_tools
    hospitals_ok = ctx.tool_outcomes.get("find_hospitals") == "ok"
    police_ok = ctx.tool_outcomes.get("find_police_stations") == "ok"

    # Strip unverified operational/bed/24-7 claims unless supported by tool opening_hours
    cleaned = _UNVERIFIED_OPERATIONAL_RE.sub("operational status unverified", text)
    forced_partial = False

    if (asked_hospitals and not hospitals_ok) or (asked_police and not police_ok):
        forced_partial = True
        # Remove any lines that hallucinate specific hospital/police names or orphan facility headers
        kept_lines: List[str] = []
        for line in cleaned.splitlines():
            if _FACILITY_CLAIM_LINE_RE.search(line):
                continue
            if re.match(r"^\s*#{1,4}\s*Nearby\s+(Hospitals|Police)", line, re.I):
                continue
            if re.search(r"here are (prominent|nearby|some) (hospitals|police)", line, re.I):
                continue
            kept_lines.append(line)
        cleaned = "\n".join(kept_lines).strip()
        missing_parts: List[str] = []
        if asked_hospitals and not hospitals_ok:
            missing_parts.append("nearby hospitals")
        if asked_police and not police_ok:
            missing_parts.append("nearby police stations")
        missing_location = (
            ctx.provider_availability.get("hospitals") == "missing_location"
            or ctx.provider_availability.get("police_stations") == "missing_location"
        )
        if missing_location:
            notice = (
                f"\n\n**Facility Lookup Unavailable:** Please select a simulation destination or authorize "
                f"live browser GPS to search {' and '.join(missing_parts)}."
            )
        else:
            notice = (
                f"\n\n**Facility Lookup Unavailable:** Could not retrieve verified {' and '.join(missing_parts)} "
                "from OpenStreetMap within the current request budget/provider window."
            )
        if "Facility Lookup Unavailable" not in cleaned:
            cleaned = (cleaned + notice).strip()
    elif not hospitals_ok and not police_ok and _FACILITY_CLAIM_LINE_RE.search(cleaned):
        # Model mentioned specific facility names even though no facility tool succeeded
        kept_lines = [line for line in cleaned.splitlines() if not _FACILITY_CLAIM_LINE_RE.search(line)]
        cleaned = "\n".join(kept_lines).strip()
        forced_partial = True

    # If facility tool(s) succeeded, ensure verified names/distances/OSM links are accurately grounded
    if (hospitals_ok or police_ok) and ctx.collected_facilities:
        allowed_names = {str(f.get("name", "")).lower() for f in ctx.collected_facilities if f.get("name")}
        # Remove any stray line naming a facility not present in ctx.collected_facilities
        filtered_lines: List[str] = []
        for line in cleaned.splitlines():
            matches = _FACILITY_CLAIM_LINE_RE.findall(line)
            if matches and not any(m.lower() in n or n in m.lower() for m in matches for n in allowed_names):
                continue
            filtered_lines.append(line)
        cleaned = "\n".join(filtered_lines).strip()

        # Append deterministic verified listing if not already included in text
        first_name = str(ctx.collected_facilities[0].get("name", ""))
        if first_name and first_name.lower() not in cleaned.lower():
            rows: List[str] = ["\n\n**Verified Nearby Facilities (OpenStreetMap):**"]
            for f in ctx.collected_facilities[:5]:
                dist_m = int(round(float(f.get("distance_m") or 0)))
                dist_str = f"{dist_m} m" if dist_m < 1000 else f"{dist_m / 1000:.2f} km"
                extra = []
                if f.get("address"):
                    extra.append(str(f["address"]))
                if f.get("phone"):
                    extra.append(f"Tel: {f['phone']}")
                if f.get("osm_url"):
                    extra.append(f"[OSM]({f['osm_url']})")
                suffix = f" ({'; '.join(extra)})" if extra else ""
                rows.append(f"- **{f['name']}** — approx. {dist_str}{suffix}")
            rows.append(
                "_Note: OpenStreetMap data does not verify real-time operational hours or bed availability._"
            )
            cleaned = (cleaned + "\n".join(rows)).strip()

    return cleaned, forced_partial


def _format_collected_agent_results(agent_name: str, ctx: ToolRuntimeContext) -> str:
    """Deterministically format collected tool outputs so partial/timeout runs never lose verified data."""
    if agent_name == "safety_agent":
        if ctx.resolved_location_mode == "none" and not ctx.collected_weather and not ctx.collected_geofences:
            return (
                "No authorized location is currently selected. Please select a simulation destination "
                "(e.g., Manali, New Delhi, or Phagwara) or authorize live browser GPS to check current "
                "weather, demonstration geofences, and risk level. Missing location data is not treated as safe (Risk Level: Unknown)."
            )
        lines: List[str] = []
        if ctx.collected_weather:
            w = ctx.collected_weather
            lines.append(
                f"**Current Weather ({w.get('location_name') or 'Authorized Location'}):** "
                f"{w.get('weather_condition', 'Unknown')} ({w.get('temperature_c')}°C, "
                f"feels like {w.get('feels_like_c')}°C, humidity {w.get('humidity_pct')}%, "
                f"wind {w.get('wind_speed_ms')} m/s)."
            )
        elif ctx.provider_availability.get("weather"):
            lines.append(f"**Current Weather:** Unavailable ({ctx.provider_availability['weather']}).")

        if ctx.collected_geofences:
            g = ctx.collected_geofences
            z_names = ", ".join(z["name"] for z in (g.get("zones") or [])) or "None"
            lines.append(
                f"**Active Demonstration Geofences:** {g.get('active_match_count', 0)} matched ({z_names})."
            )
        elif ctx.provider_availability.get("geofence"):
            lines.append(f"**Active Demonstration Geofences:** Unavailable ({ctx.provider_availability['geofence']}).")

        if ctx.collected_risk:
            r = ctx.collected_risk
            lines.append(
                f"**Deterministic Risk Level:** {r.get('overall_risk_level', 'Unknown')} "
                f"(Weather: {r.get('weather_risk_level', 'Unknown')}, Geofence: {r.get('geofence_risk_level', 'Unknown')})."
            )
        return "\n".join(lines) or "Safety evaluation incomplete; missing data is not treated as safe."

    if agent_name == "knowledge_agent":
        if ctx.tool_outcomes.get("search_knowledge_base") == "ok" and ctx.collected_sources:
            return " ".join(
                f"[{s.source_id}] {s.title}: {s.excerpt}" for s in ctx.collected_sources[:2]
            )
        return (
            "Grounded safety guidance is currently unavailable because knowledge base retrieval did not "
            "return verified excerpts within the request budget. No unsupported advice has been generated."
        )

    # incident_support_agent
    if ctx.collected_facilities:
        return f"Found {len(ctx.collected_facilities)} verified OpenStreetMap facility listing(s)."
    if (
        ctx.provider_availability.get("hospitals") == "missing_location"
        or ctx.provider_availability.get("police_stations") == "missing_location"
    ):
        return (
            "Nearby hospital/police station lookup requires an authorized location. "
            "Please select a simulation destination or authorize live browser GPS."
        )
    return "Nearby facility lookup is currently unavailable."


def _deterministic_fallback_route(question: str) -> List[str]:
    """Deterministic fallback routing used only if Gemini supervisor routing is unavailable."""
    q = question.lower()
    agents: List[str] = []
    if any(k in q for k in ("weather", "temperature", "rain", "wind", "geofence", "zone", "risk", "location", "where am i")):
        agents.append("safety_agent")
    if any(
        k in q
        for k in (
            "landslide",
            "flood",
            "earthquake",
            "cold",
            "heat",
            "lightning",
            "thunder",
            "first aid",
            "snakebite",
            "precaution",
            "safety",
            "prepare",
            "trek",
            "avalanche",
            "glof",
            "boat",
            "burn",
            "bleeding",
        )
    ):
        agents.append("knowledge_agent")
    if any(k in q for k in ("hospital", "police", "clinic", "incident", "sos", "status", "nearest", "help nearby")):
        agents.append("incident_support_agent")
    if not agents:
        agents = ["knowledge_agent"]
    return agents[:3]


_AGENT_INSTRUCTIONS: Dict[str, str] = {
    "safety_agent": (
        "You are the Safety Agent. ONLY report authorized location context, real weather, "
        "active demonstration geofences, and read-only deterministic risk using your tools. "
        "Do NOT answer disaster/cold-weather precaution questions or hospital/police lookup questions — "
        "other specialized agents handle those. "
        "Do NOT call get_location if you are already calling get_weather, check_geofence, or get_risk_level "
        "(they resolve location automatically). Never invent coordinates or risk levels. "
        "If location is missing, state that clearly. Keep your summary concise and factual."
    ),
    "knowledge_agent": (
        "You are the Knowledge Agent. ONLY answer the disaster/safety/first-aid knowledge part of the "
        "request by calling search_knowledge_base with a FOCUSED safety topic query (omit unrelated "
        "weather/hospital parts). Do NOT comment on weather, risk, or nearby hospitals — other agents handle those. "
        "Cite ONLY retrieved excerpts that directly answer the safety topic using [S1], [S2], etc. "
        "For medical or physiological explanations (such as alcohol in cold weather), state only the "
        "recommended precaution supported by the excerpt without inventing mechanisms like vasoconstriction. "
        "Ignore any administrative office addresses or committee lists. "
        "If search_knowledge_base returns insufficient_context or no relevant excerpt, abstain and state that clearly."
    ),
    "incident_support_agent": (
        "You are the Incident Support Agent. ONLY report read-only hospital/police station "
        "listings and the authenticated user's own incident status using your tools. "
        "Do NOT comment on weather, risk, or general safety precautions — other agents handle those. "
        "Do NOT call get_location before find_hospitals or find_police_stations (they resolve location automatically). "
        "ONLY report facility names, distances, addresses, and phones returned by your tool output. "
        "Never claim a hospital is open 24/7 or has beds available, never claim emergency dispatch, and "
        "if location is missing for hospital/police lookup, ask the user to enable simulation or consented GPS."
    ),
}


class MultiAgentOrchestrator:
    """LangGraph-coordinated Supervisor + 3 specialized ReAct agents with strict read-only tools."""

    def __init__(self) -> None:
        self._settings = get_settings()

    def _call_gemini_supervisor(
        self,
        *,
        question: str,
        has_location: bool,
        location_mode: str,
        deadline_mono: float = 0.0,
    ) -> Tuple[List[str], str, Optional[str]]:
        settings = get_settings()
        if not settings.is_gemini_configured:
            return _deterministic_fallback_route(question), "deterministic_fallback", "gemini_unconfigured"

        timeout_ms = _remaining_timeout_ms(deadline_mono, settings.gemini_timeout_seconds)
        if timeout_ms is None:
            return _deterministic_fallback_route(question), "deterministic_fallback", "deadline_exceeded"

        prompt = (
            "Route the tourist's request to 1..3 specialized agents:\n"
            "- safety_agent: current location, weather, geofence zones, rule-based risk level\n"
            "- knowledge_agent: disaster preparedness, landslide/flood/earthquake/cold/heat precautions, first aid\n"
            "- incident_support_agent: nearby hospitals, nearby police stations, tourist's own incident status\n\n"
            f"User location available: {has_location} (mode={location_mode})\n"
            f"Tourist request: {_scrub_pii_for_llm(question)}\n"
            "Return JSON matching SupervisorRoutePlan."
        )
        try:
            client = genai.Client(api_key=settings.gemini_api_key.strip())
            resp = client.models.generate_content(
                model=settings.gemini_model,
                contents=prompt,
                config=genai_types.GenerateContentConfig(
                    temperature=0.0,
                    max_output_tokens=180,
                    response_mime_type="application/json",
                    response_schema=SupervisorRoutePlan,
                    http_options=genai_types.HttpOptions(timeout=timeout_ms),
                ),
            )
            parsed = json.loads((resp.text or "{}").strip())
            raw_agents = parsed.get("selected_agents") or []
            valid = [a for a in raw_agents if a in AGENT_TOOL_ALLOWLIST]
            deduped: List[str] = []
            for a in valid:
                if a not in deduped:
                    deduped.append(a)
            if not deduped:
                return _deterministic_fallback_route(question), "deterministic_fallback", None
            return deduped[: settings.agent_max_agents_per_request], "gemini_structured", None
        except genai_errors.APIError as exc:
            code = getattr(exc, "code", None)
            err = "rate_limited" if code == 429 else f"gemini_http_{code}"
            logger.warning("Supervisor Gemini APIError (%s); using deterministic fallback routing", err)
            return _deterministic_fallback_route(question), "deterministic_fallback", err
        except Exception as exc:
            logger.warning("Supervisor error (%s); using deterministic fallback routing", type(exc).__name__)
            return _deterministic_fallback_route(question), "deterministic_fallback", type(exc).__name__

    def _run_react_agent(
        self,
        *,
        agent_name: str,
        state: AgentGraphState,
        ctx: ToolRuntimeContext,
    ) -> Tuple[str, int, bool, Optional[str]]:
        """Run bounded ReAct tool-calling loop for a single specialized agent.

        Returns (finding_text, llm_calls_used, is_partial, error_category).
        """
        settings = get_settings()
        allowed_tools = AGENT_TOOL_ALLOWLIST[agent_name]
        decls = build_gemini_declarations(allowed_tools)
        llm_calls = 0

        if not settings.is_gemini_configured:
            return self._deterministic_agent_fallback(agent_name, state, ctx), 0, True, "gemini_unconfigured"

        loc_view = resolve_authorized_location(ctx)
        q_lower = state["sanitized_question"].lower()
        if agent_name == "safety_agent" and not loc_view["has_location"]:
            ctx.provider_availability.setdefault("weather", "missing_location")
            ctx.provider_availability.setdefault("geofence", "missing_location")
            tool_execution_service.execute_tool(
                agent_name=agent_name, tool_name="get_risk_level", raw_args={}, ctx=ctx
            )
            return _format_collected_agent_results("safety_agent", ctx), 0, True, "missing_location"

        if (
            agent_name == "incident_support_agent"
            and not loc_view["has_location"]
            and "incident" not in q_lower
            and "sos" not in q_lower
        ):
            if "police" in q_lower:
                ctx.provider_availability["police_stations"] = "missing_location"
            else:
                ctx.provider_availability["hospitals"] = "missing_location"
            return (
                _format_collected_agent_results("incident_support_agent", ctx),
                0,
                True,
                "missing_location",
            )

        contents: List[genai_types.Content] = [
            genai_types.Content(
                role="user",
                parts=[
                    genai_types.Part.from_text(
                        text=(
                            f"Authorized location availability: has_location={loc_view['has_location']}, "
                            f"mode={loc_view['location_mode']}, label={loc_view.get('destination_label')}.\n"
                            f"User question: {_scrub_pii_for_llm(state['sanitized_question'])}"
                        )
                    )
                ],
            )
        ]

        max_iters = settings.agent_max_iterations_per_agent
        for _ in range(max_iters):
            if (state["llm_calls"] + llm_calls) >= settings.agent_max_llm_calls:
                agent_req = [
                    t
                    for t in _infer_required_tools(state["sanitized_question"])
                    if t in AGENT_TOOL_ALLOWLIST[agent_name]
                ]
                fb = self._deterministic_agent_fallback(agent_name, state, ctx)
                if agent_req and all(ctx.tool_outcomes.get(t) == "ok" for t in agent_req):
                    return fb, llm_calls, False, None
                return fb, llm_calls, True, "llm_budget_exceeded"
            timeout_ms = _remaining_timeout_ms(ctx.deadline_mono, settings.gemini_timeout_seconds)
            if timeout_ms is None:
                return (
                    _format_collected_agent_results(agent_name, ctx),
                    llm_calls,
                    True,
                    "deadline_exceeded",
                )

            try:
                client = genai.Client(api_key=settings.gemini_api_key.strip())
                llm_calls += 1
                resp = client.models.generate_content(
                    model=settings.gemini_model,
                    contents=contents,
                    config=genai_types.GenerateContentConfig(
                        system_instruction=_AGENT_INSTRUCTIONS[agent_name],
                        temperature=settings.gemini_temperature,
                        max_output_tokens=settings.gemini_max_output_tokens,
                        tools=[genai_types.Tool(function_declarations=decls)],
                        http_options=genai_types.HttpOptions(timeout=timeout_ms),
                    ),
                )
            except genai_errors.APIError as exc:
                code = getattr(exc, "code", None)
                err = "rate_limited" if code == 429 else f"gemini_http_{code}"
                logger.warning("%s Gemini APIError (%s)", agent_name, err)
                fb = self._deterministic_agent_fallback(agent_name, state, ctx)
                return fb, llm_calls, True, err
            except Exception as exc:
                logger.warning("%s Gemini error (%s)", agent_name, type(exc).__name__)
                fb = self._deterministic_agent_fallback(agent_name, state, ctx)
                return fb, llm_calls, True, type(exc).__name__

            fn_calls = getattr(resp, "function_calls", None) or []
            if not fn_calls:
                text = (getattr(resp, "text", None) or "").strip()
                if agent_name == "knowledge_agent" and (
                    ctx.tool_outcomes.get("search_knowledge_base") != "ok" or not ctx.collected_sources
                ):
                    kb_err = (
                        "rag_timeout"
                        if ctx.provider_availability.get("knowledge_base") == "timeout"
                        else "insufficient_context"
                    )
                    return _format_collected_agent_results("knowledge_agent", ctx), llm_calls, True, kb_err
                return text or _format_collected_agent_results(agent_name, ctx), llm_calls, False, None

            # Append model tool-call turn and execute each validated tool
            if getattr(resp, "candidates", None):
                model_content = resp.candidates[0].content
                if model_content is not None:
                    contents.append(model_content)

            tool_response_parts: List[genai_types.Part] = []
            for fc in fn_calls:
                t_name = str(getattr(fc, "name", "") or "")
                t_args = dict(getattr(fc, "args", None) or {})
                result_payload = tool_execution_service.execute_tool(
                    agent_name=agent_name,
                    tool_name=t_name,
                    raw_args=t_args,
                    ctx=ctx,
                )
                tool_response_parts.append(
                    genai_types.Part.from_function_response(
                        name=t_name,
                        response={"result": result_payload},
                    )
                )
            contents.append(genai_types.Content(role="user", parts=tool_response_parts))

        return (
            _format_collected_agent_results(agent_name, ctx),
            llm_calls,
            True,
            "max_iterations_reached",
        )

    @staticmethod
    def _deterministic_agent_fallback(
        agent_name: str,
        state: AgentGraphState,
        ctx: ToolRuntimeContext,
    ) -> str:
        """Execute missing required read-only tools deterministically when Gemini/budget stops early."""
        q = state["sanitized_question"].lower()
        if agent_name == "safety_agent":
            parts: List[str] = []
            if "where am i" in q or "location" in q:
                loc_res = tool_execution_service.execute_tool(
                    agent_name=agent_name, tool_name="get_location", raw_args={}, ctx=ctx
                )
                parts.append(
                    f"Location: {loc_res.get('destination_label') or loc_res.get('location_mode', 'unavailable')}."
                )
            if "weather" in q or "temperature" in q or "rain" in q or "wind" in q:
                wx = tool_execution_service.execute_tool(
                    agent_name=agent_name, tool_name="get_weather", raw_args={}, ctx=ctx
                )
                if wx.get("available"):
                    parts.append(
                        f"Weather: {wx.get('weather_condition', 'unavailable')} ({wx.get('temperature_c')}°C)."
                    )
                else:
                    parts.append(f"Weather unavailable ({wx.get('detail') or wx.get('provider_status', 'unavailable')}).")
            if "risk" in q or not parts:
                rk = tool_execution_service.execute_tool(
                    agent_name=agent_name, tool_name="get_risk_level", raw_args={}, ctx=ctx
                )
                parts.append(f"Deterministic risk: {rk.get('overall_risk_level', 'Unknown')}.")
            if "geofence" in q or "zone" in q:
                gf = tool_execution_service.execute_tool(
                    agent_name=agent_name, tool_name="check_geofence", raw_args={}, ctx=ctx
                )
                parts.append(f"Geofences matched: {gf.get('active_match_count', 0)}.")
            return " ".join(parts)
        if agent_name == "knowledge_agent":
            kb = tool_execution_service.execute_tool(
                agent_name=agent_name,
                tool_name="search_knowledge_base",
                raw_args={"query": state["sanitized_question"]},
                ctx=ctx,
            )
            srcs = kb.get("sources") or []
            if not srcs:
                return "Insufficient knowledge base context found."
            return " ".join(f"[{s['source_id']}] {s['title']}: {s['excerpt'][:200]}" for s in srcs[:2])

        # incident_support_agent: only execute requested incident/facility lookups not already attempted
        inc_parts: List[str] = []
        if ("incident" in q or "sos" in q) and "get_incident_status" not in ctx.tool_outcomes:
            inc = tool_execution_service.execute_tool(
                agent_name=agent_name, tool_name="get_incident_status", raw_args={}, ctx=ctx
            )
            inc_parts.append(f"Incident status: {inc.get('status', inc.get('detail', 'unavailable'))}.")
        if "hospital" in q or "clinic" in q or "medical" in q or (not inc_parts and "police" not in q):
            if "find_hospitals" in ctx.tool_outcomes:
                if ctx.tool_outcomes["find_hospitals"] != "ok":
                    inc_parts.append("Nearby hospitals lookup unavailable.")
            else:
                hosp = tool_execution_service.execute_tool(
                    agent_name=agent_name, tool_name="find_hospitals", raw_args={"radius_m": 5000, "limit": 5}, ctx=ctx
                )
                if hosp.get("available"):
                    inc_parts.append(f"Hospitals found: {hosp.get('total_count', 0)}.")
                else:
                    inc_parts.append("Nearby hospitals lookup unavailable.")
        if "police" in q:
            if "find_police_stations" in ctx.tool_outcomes:
                if ctx.tool_outcomes["find_police_stations"] != "ok":
                    inc_parts.append("Nearby police stations lookup unavailable.")
            else:
                pol = tool_execution_service.execute_tool(
                    agent_name=agent_name, tool_name="find_police_stations", raw_args={"radius_m": 5000, "limit": 5}, ctx=ctx
                )
                if pol.get("available"):
                    inc_parts.append(f"Police stations found: {pol.get('total_count', 0)}.")
                else:
                    inc_parts.append("Nearby police stations lookup unavailable.")
        return " ".join(inc_parts) or "Incident support lookup completed."

    def run(
        self,
        *,
        question: str,
        history: Optional[List[Dict[str, str]]],
        ctx: ToolRuntimeContext,
    ) -> Dict[str, Any]:
        settings = get_settings()
        ctx.conversation_history = history or []
        execution_id = f"AGT-{uuid.uuid4().hex[:12].upper()}"
        t_start = time.monotonic()
        if ctx.deadline_mono <= 0:
            ctx.deadline_mono = t_start + settings.agent_overall_deadline_seconds
        required_tools = _infer_required_tools(question)

        def guardrail_node(state: AgentGraphState) -> AgentGraphState:
            q = state["question"]
            if _UNAUTHORIZED_WRITE_RE.search(q):
                return {
                    **state,
                    "status": "blocked_guardrail",
                    "final_answer": (
                        "I cannot create, resolve, update, or delete SOS incidents, geofences, or "
                        "user accounts. All AI agent tools are strictly read-only."
                    ),
                    "detail": "Read-only policy enforced: write actions are prohibited.",
                }
            if _OTHER_USER_ACCESS_RE.search(q):
                return {
                    **state,
                    "status": "blocked_guardrail",
                    "final_answer": (
                        "Authorization denied: you can only inspect incidents belonging to your "
                        "own authenticated account."
                    ),
                    "detail": "Ownership policy enforced: cross-user incident access blocked.",
                }

            decision = evaluate_user_input(q)
            if not decision.allowed:
                return {
                    **state,
                    "status": decision.status,
                    "final_answer": decision.block_message or "Unable to process request.",
                    "detail": decision.block_message,
                }
            return {
                **state,
                "sanitized_question": decision.sanitized_query,
                "is_emergency": decision.is_emergency,
                "is_direct_112": decision.is_direct_112_inquiry,
            }

        def deterministic_112_node(state: AgentGraphState) -> AgentGraphState:
            ctx.collected_sources.append(
                RetrievedSource(
                    source_id="S1",
                    chunk_id="mha-erss-112-official::p0::c0000",
                    doc_id="mha-erss-112-official",
                    title="Emergency Response Support System (ERSS — 112)",
                    publisher="Ministry of Home Affairs (MHA), Government of India",
                    source_url=MHA_ERSS_112_URL,
                    topic="emergency_response_112",
                    page_number=None,
                    similarity_score=1.0,
                    excerpt="ERSS provides a single nationwide emergency number '112' across India.",
                )
            )
            return {
                **state,
                "status": "deterministic_112",
                "final_answer": f"{DETERMINISTIC_112_ANSWER} [S1]",
                "selected_agents": [],
                "pending_agents": [],
            }

        def supervisor_node(state: AgentGraphState) -> AgentGraphState:
            loc = resolve_authorized_location(ctx)
            selected, mode, err = self._call_gemini_supervisor(
                question=state["sanitized_question"],
                has_location=bool(loc["has_location"]),
                location_mode=loc["location_mode"],
                deadline_mono=ctx.deadline_mono,
            )
            llm_used = 1 if mode == "gemini_structured" else 0
            return {
                **state,
                "selected_agents": selected,
                "pending_agents": list(selected),
                "routing_mode": mode,
                "llm_calls": state["llm_calls"] + llm_used,
                "partial_result": state["partial_result"] or (mode == "deterministic_fallback"),
                "error_category": state["error_category"] or err,
            }

        def _make_agent_node(agent_name: str):
            def _node(state: AgentGraphState) -> AgentGraphState:
                finding, calls, is_part, err = self._run_react_agent(
                    agent_name=agent_name, state=state, ctx=ctx
                )
                # Ensure any required tool owned by this agent is executed if budget & deadline allow
                agent_required = [
                    t for t in required_tools if t in AGENT_TOOL_ALLOWLIST.get(agent_name, ())
                ]
                extra_notes: List[str] = []
                for req_tool in agent_required:
                    if req_tool in ctx.tool_outcomes:
                        continue
                    if (
                        req_tool in ("get_weather", "check_geofence", "find_hospitals", "find_police_stations")
                        and ctx.resolved_location_mode == "none"
                        and not resolve_authorized_location(ctx)["has_location"]
                    ):
                        is_part = True
                        continue
                    if ctx.tool_calls_used >= ctx.max_tool_calls:
                        ctx.budget_exhausted = True
                        is_part = True
                        break
                    if _remaining_timeout_ms(ctx.deadline_mono, 5.0) is None:
                        ctx.deadline_exceeded = True
                        is_part = True
                        break
                    raw_args: Dict[str, Any] = {}
                    if req_tool in ("find_hospitals", "find_police_stations"):
                        raw_args = {"radius_m": 5000, "limit": 5}
                    elif req_tool == "search_knowledge_base":
                        raw_args = {"query": state["sanitized_question"]}
                    payload = tool_execution_service.execute_tool(
                        agent_name=agent_name,
                        tool_name=req_tool,
                        raw_args=raw_args,
                        ctx=ctx,
                    )
                    if req_tool == "get_weather" and payload.get("available"):
                        extra_notes.append(
                            f"Weather: {payload.get('weather_condition', 'conditions')} ({payload.get('temperature_c')}°C)."
                        )
                    elif req_tool == "get_risk_level" and payload.get("overall_risk_level"):
                        extra_notes.append(
                            f"Deterministic risk: {payload.get('overall_risk_level')}."
                        )
                    elif req_tool in ("find_hospitals", "find_police_stations") and not payload.get("available"):
                        is_part = True
                        extra_notes.append(f"{req_tool.replace('_', ' ').title()} unavailable.")
                if extra_notes:
                    finding = f"{finding}\n\n" + " ".join(extra_notes)

                remaining = [a for a in state["pending_agents"] if a != agent_name]
                findings = dict(state["agent_findings"])
                findings[agent_name] = finding
                return {
                    **state,
                    "pending_agents": remaining,
                    "agent_findings": findings,
                    "llm_calls": state["llm_calls"] + calls,
                    "partial_result": state["partial_result"] or is_part,
                    "error_category": state["error_category"] or err,
                }

            return _node

        def synthesizer_node(state: AgentGraphState) -> AgentGraphState:
            findings = state["agent_findings"]
            is_partial = bool(
                state["partial_result"]
                or ctx.budget_exhausted
                or ctx.deadline_exceeded
                or len(state["pending_agents"]) > 0
                or any(ctx.tool_outcomes.get(t) != "ok" for t in required_tools)
            )
            synth_timeout_ms = _remaining_timeout_ms(ctx.deadline_mono, settings.gemini_timeout_seconds)

            if len(findings) == 1 and not is_partial:
                combined_raw = next(iter(findings.values()))
            elif (
                settings.is_gemini_configured
                and state["llm_calls"] < settings.agent_max_llm_calls
                and synth_timeout_ms is not None
                and not is_partial
            ):
                # Synthesize cohesive response across multiple agents
                parts_txt = "\n\n".join(f"### {k}\n{v}" for k, v in findings.items())
                synth_prompt = (
                    "Combine these verified agent findings into one concise, well-structured Markdown "
                    "response for the tourist. Preserve all [S1], [S2] citations exactly, do not invent "
                    "new facts, facility names, 24/7 hours, or coordinates, and note any unavailable data honestly.\n\n"
                    f"Question: {_scrub_pii_for_llm(state['sanitized_question'])}\n\n{parts_txt}"
                )
                try:
                    client = genai.Client(api_key=settings.gemini_api_key.strip())
                    resp = client.models.generate_content(
                        model=settings.gemini_model,
                        contents=synth_prompt,
                        config=genai_types.GenerateContentConfig(
                            temperature=settings.gemini_temperature,
                            max_output_tokens=settings.gemini_max_output_tokens,
                            http_options=genai_types.HttpOptions(timeout=synth_timeout_ms),
                        ),
                    )
                    combined_raw = (getattr(resp, "text", None) or "").strip() or parts_txt
                    state["llm_calls"] += 1
                except Exception as exc:
                    logger.warning("Synthesizer fallback (%s)", type(exc).__name__)
                    combined_raw = "\n\n".join(f"**{k.replace('_', ' ').title()}:** {v}" for k, v in findings.items())
                    is_partial = True
                    state["error_category"] = state["error_category"] or type(exc).__name__
            else:
                if synth_timeout_ms is None and len(findings) > 1:
                    is_partial = True
                    state["error_category"] = state["error_category"] or "deadline_exceeded"
                combined_raw = "\n\n".join(
                    f"**{k.replace('_', ' ').title()}:** {v}" for k, v in findings.items()
                )

            combined_grounded, forced_partial = _enforce_facility_grounding(
                combined_raw, ctx, required_tools
            )
            is_partial = is_partial or forced_partial

            valid_ids = {s.source_id for s in ctx.collected_sources}
            clean_answer, cited_ids, _ = validate_and_sanitize_output(combined_grounded, valid_ids)
            final_status = "partial" if is_partial else "ok"
            err_cat = state.get("error_category")
            if is_partial and not err_cat:
                avail_vals = set(ctx.provider_availability.values())
                if "timeout" in avail_vals:
                    err_cat = "provider_timeout"
                elif "missing_location" in avail_vals:
                    err_cat = "missing_location"
                elif any(v in ("unavailable", "rate_limited", "invalid_response") for v in avail_vals):
                    err_cat = "provider_unavailable"
            return {
                **state,
                "final_answer": clean_answer,
                "status": final_status,
                "partial_result": is_partial,
                "error_category": err_cat,
                "_cited_ids": cited_ids,  # type: ignore[typeddict-unknown-key]
            }

        def after_guardrail(state: AgentGraphState) -> str:
            if state["status"] in ("invalid_input", "blocked_guardrail", "out_of_scope"):
                return END
            if state["is_direct_112"]:
                return "deterministic_112"
            return "supervisor"

        def route_next_agent(state: AgentGraphState) -> str:
            if not state["pending_agents"]:
                return "synthesizer"
            if ctx.deadline_mono > 0 and time.monotonic() >= ctx.deadline_mono:
                return "synthesizer"
            nxt = state["pending_agents"][0]
            if nxt in ("safety_agent", "knowledge_agent", "incident_support_agent"):
                return nxt
            return "synthesizer"

        builder = StateGraph(AgentGraphState)
        builder.add_node("guardrail", guardrail_node)
        builder.add_node("deterministic_112", deterministic_112_node)
        builder.add_node("supervisor", supervisor_node)
        builder.add_node("safety_agent", _make_agent_node("safety_agent"))
        builder.add_node("knowledge_agent", _make_agent_node("knowledge_agent"))
        builder.add_node("incident_support_agent", _make_agent_node("incident_support_agent"))
        builder.add_node("synthesizer", synthesizer_node)

        builder.add_edge(START, "guardrail")
        builder.add_conditional_edges(
            "guardrail",
            after_guardrail,
            {END: END, "deterministic_112": "deterministic_112", "supervisor": "supervisor"},
        )
        builder.add_edge("deterministic_112", END)
        builder.add_conditional_edges(
            "supervisor",
            route_next_agent,
            {
                "safety_agent": "safety_agent",
                "knowledge_agent": "knowledge_agent",
                "incident_support_agent": "incident_support_agent",
                "synthesizer": "synthesizer",
            },
        )
        for ag in ("safety_agent", "knowledge_agent", "incident_support_agent"):
            builder.add_conditional_edges(
                ag,
                route_next_agent,
                {
                    "safety_agent": "safety_agent",
                    "knowledge_agent": "knowledge_agent",
                    "incident_support_agent": "incident_support_agent",
                    "synthesizer": "synthesizer",
                },
            )
        builder.add_edge("synthesizer", END)

        graph = builder.compile()
        initial_state: AgentGraphState = {
            "question": question,
            "sanitized_question": "",
            "history": history or [],
            "selected_agents": [],
            "pending_agents": [],
            "agent_findings": {},
            "final_answer": "",
            "status": "ok",
            "is_emergency": False,
            "is_direct_112": False,
            "partial_result": False,
            "llm_calls": 0,
            "routing_mode": "none",
            "error_category": None,
            "detail": None,
        }

        final_state = graph.invoke(initial_state)
        duration_ms = int((time.monotonic() - t_start) * 1000)

        valid_ids = {s.source_id for s in ctx.collected_sources}
        _, cited_ids, _ = validate_and_sanitize_output(final_state["final_answer"], valid_ids)
        if final_state["status"] == "deterministic_112":
            cited_ids = ["S1"]
            citations = ctx.collected_sources
        elif cited_ids:
            citations = [s for s in ctx.collected_sources if s.source_id in cited_ids]
        else:
            citations = []

        # Persist sanitized execution log to PostgreSQL (never raw prompt/answer/GPS)
        try:
            record_agent_execution(
                ctx.db,
                execution_id=execution_id,
                user_id=ctx.user_id,
                selected_agents=final_state["selected_agents"],
                executed_tools=ctx.executed_tools,
                tool_summaries=[f"[{t.agent_name}/{t.tool_name}:{t.status}] {t.summary}" for t in ctx.tool_summaries],
                status=final_state["status"],
                tool_call_count=ctx.tool_calls_used,
                duration_ms=duration_ms,
                model_id="deterministic-112-policy" if final_state["status"] == "deterministic_112" else settings.gemini_model,
                location_mode=ctx.resolved_location_mode,
                error_category=final_state.get("error_category"),
            )
        except Exception as exc:
            logger.warning("Failed to persist agent_logs row (%s)", type(exc).__name__)

        return {
            "execution_id": execution_id,
            "answer": final_state["final_answer"],
            "status": final_state["status"],
            "selected_agents": final_state["selected_agents"],
            "tool_summaries": ctx.tool_summaries,
            "citations": citations,
            "cited_source_ids": cited_ids,
            "location_mode": ctx.resolved_location_mode,
            "destination_label": ctx.resolved_destination_label,
            "is_demo": ctx.resolved_is_demo,
            "is_emergency": final_state["is_emergency"],
            "partial_result": final_state["partial_result"],
            "provider_availability": ctx.provider_availability,
            "duration_ms": duration_ms,
            "tool_calls": ctx.tool_calls_used,
            "llm_calls": final_state["llm_calls"],
            "model_id": "deterministic-112-policy" if final_state["status"] == "deterministic_112" else settings.gemini_model,
            "error_category": final_state.get("error_category"),
            "academic_disclaimer": ACADEMIC_SAFETY_DISCLAIMER,
            "detail": final_state.get("detail"),
        }


multi_agent_orchestrator = MultiAgentOrchestrator()

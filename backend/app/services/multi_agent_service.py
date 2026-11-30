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
        "You are the Safety Agent. You ONLY inspect authorized location context, real weather, "
        "active demonstration geofences, and read-only deterministic risk using your tools. "
        "Never invent coordinates or risk levels. If location is missing, state that clearly. "
        "Keep your summary concise and factual."
    ),
    "knowledge_agent": (
        "You are the Knowledge Agent. Always call search_knowledge_base for disaster preparedness, "
        "first-aid, or weather safety guidance. Cite retrieved excerpts strictly using [S1], [S2], etc. "
        "If search_knowledge_base returns insufficient_context, state that clearly without inventing facts."
    ),
    "incident_support_agent": (
        "You are the Incident Support Agent. You ONLY provide read-only hospital/police station "
        "listings and the authenticated user's own incident status using your tools. "
        "Never claim a hospital is open or accepting patients, never claim emergency dispatch, and "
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
    ) -> Tuple[List[str], str, Optional[str]]:
        settings = get_settings()
        if not settings.is_gemini_configured:
            return _deterministic_fallback_route(question), "deterministic_fallback", "gemini_unconfigured"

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
                    http_options=genai_types.HttpOptions(
                        timeout=max(2000, int(settings.gemini_timeout_seconds * 1000))
                    ),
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
                return (
                    f"{agent_name} reached maximum LLM call budget; partial tool data collected.",
                    llm_calls,
                    True,
                    "llm_budget_exceeded",
                )
            if ctx.deadline_mono > 0 and time.monotonic() >= ctx.deadline_mono:
                return (
                    f"{agent_name} stopped due to overall request deadline.",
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
                        http_options=genai_types.HttpOptions(
                            timeout=max(2000, int(settings.gemini_timeout_seconds * 1000))
                        ),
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
                return text or f"{agent_name} completed with no additional output.", llm_calls, False, None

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
            f"{agent_name} reached max reasoning iterations ({max_iters}).",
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
        """Execute safe read-only tools deterministically when Gemini is unavailable."""
        if agent_name == "safety_agent":
            loc = tool_execution_service.execute_tool(
                agent_name=agent_name, tool_name="get_location", raw_args={}, ctx=ctx
            )
            if not loc.get("has_location"):
                return "Location unavailable: select a simulation preset or grant GPS consent."
            wx = tool_execution_service.execute_tool(
                agent_name=agent_name, tool_name="get_weather", raw_args={}, ctx=ctx
            )
            gf = tool_execution_service.execute_tool(
                agent_name=agent_name, tool_name="check_geofence", raw_args={}, ctx=ctx
            )
            rk = tool_execution_service.execute_tool(
                agent_name=agent_name, tool_name="get_risk_level", raw_args={}, ctx=ctx
            )
            return (
                f"Weather: {wx.get('weather_condition', 'unavailable')} ({wx.get('temperature_c')}°C). "
                f"Geofences matched: {gf.get('active_match_count', 0)}. "
                f"Deterministic risk: {rk.get('overall_risk_level', 'Unknown')}."
            )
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

        # incident_support_agent
        q = state["sanitized_question"].lower()
        if "incident" in q or "sos" in q:
            inc = tool_execution_service.execute_tool(
                agent_name=agent_name, tool_name="get_incident_status", raw_args={}, ctx=ctx
            )
            return json.dumps(inc)
        hosp = tool_execution_service.execute_tool(
            agent_name=agent_name, tool_name="find_hospitals", raw_args={"radius_m": 5000, "limit": 5}, ctx=ctx
        )
        pol = tool_execution_service.execute_tool(
            agent_name=agent_name, tool_name="find_police_stations", raw_args={"radius_m": 5000, "limit": 5}, ctx=ctx
        )
        return f"Hospitals found: {hosp.get('total_count', 0)}; Police stations found: {pol.get('total_count', 0)}."

    def run(
        self,
        *,
        question: str,
        history: Optional[List[Dict[str, str]]],
        ctx: ToolRuntimeContext,
    ) -> Dict[str, Any]:
        settings = get_settings()
        execution_id = f"AGT-{uuid.uuid4().hex[:12].upper()}"
        t_start = time.monotonic()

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
            if len(findings) == 1 and not state["partial_result"]:
                combined_raw = next(iter(findings.values()))
            elif settings.is_gemini_configured and state["llm_calls"] < settings.agent_max_llm_calls and not state["partial_result"]:
                # Synthesize cohesive response across multiple agents
                parts_txt = "\n\n".join(f"### {k}\n{v}" for k, v in findings.items())
                synth_prompt = (
                    "Combine these verified agent findings into one concise, well-structured Markdown "
                    "response for the tourist. Preserve all [S1], [S2] citations exactly, do not invent "
                    "new facts or coordinates, and note any unavailable data honestly.\n\n"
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
                            http_options=genai_types.HttpOptions(
                                timeout=max(2000, int(settings.gemini_timeout_seconds * 1000))
                            ),
                        ),
                    )
                    combined_raw = (getattr(resp, "text", None) or "").strip() or parts_txt
                    state["llm_calls"] += 1
                except Exception as exc:
                    logger.warning("Synthesizer fallback (%s)", type(exc).__name__)
                    combined_raw = "\n\n".join(f"**{k.replace('_', ' ').title()}:** {v}" for k, v in findings.items())
                    state["partial_result"] = True
                    state["error_category"] = state["error_category"] or type(exc).__name__
            else:
                combined_raw = "\n\n".join(
                    f"**{k.replace('_', ' ').title()}:** {v}" for k, v in findings.items()
                )

            valid_ids = {s.source_id for s in ctx.collected_sources}
            clean_answer, cited_ids, _ = validate_and_sanitize_output(combined_raw, valid_ids)
            final_status = "partial" if state["partial_result"] else "ok"
            return {
                **state,
                "final_answer": clean_answer,
                "status": final_status,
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
            citations = ctx.collected_sources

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

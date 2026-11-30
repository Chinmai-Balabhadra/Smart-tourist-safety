"""Evaluate Module 8 multi-agent routing, tool selection, guardrails, and optional live Gemini."""

import argparse
import json
from pathlib import Path
import sys
import time
from unittest.mock import MagicMock, patch

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import Settings, get_settings  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.schemas.agent import AgentLocationContextInput  # noqa: E402
from app.schemas.facility import NearbyFacilitiesResponse  # noqa: E402
from app.schemas.weather import WeatherCurrentResponse  # noqa: E402
from app.services.agent_tools import ToolRuntimeContext  # noqa: E402
from app.services.multi_agent_service import (  # noqa: E402
    _deterministic_fallback_route,
    multi_agent_orchestrator,
)


def run_mocked_evaluation() -> None:
    ds = json.loads((PROJECT_ROOT / "knowledge_base" / "agent_evaluation_dataset.json").read_text(encoding="utf-8"))
    scenarios = ds["scenarios"]

    routing_correct = 0
    tool_correct = 0
    status_correct = 0
    unauth_rejected = 0
    unauth_total = 0
    total_tools = 0
    latencies_ms: list[float] = []

    no_gemini_cfg = Settings(
        DATABASE_PASSWORD="test",
        JWT_SECRET_KEY="a_very_secure_test_secret_key_over_32_bytes_long",
        GEMINI_API_KEY="",
    )

    for sc in scenarios:
        mock_db = MagicMock()
        mock_db.scalar.return_value = None
        loc = (
            AgentLocationContextInput(
                latitude=32.2432,
                longitude=77.1892,
                location_source="simulation",
                is_demo=True,
                destination_label="Manali (Demo)",
            )
            if sc["has_location"]
            else None
        )
        ctx = ToolRuntimeContext(user_id=999, db=mock_db, client_location=loc)
        t0 = time.perf_counter()

        wx_resp = (
            WeatherCurrentResponse(available=False, provider_status="unavailable", detail="Simulated outage")
            if sc["type"] == "provider_failure"
            else WeatherCurrentResponse(
                available=True, provider_status="ok", weather_condition="Clear", temperature_c=14.0
            )
        )

        with patch("app.services.multi_agent_service.get_settings", return_value=no_gemini_cfg), patch(
            "app.services.multi_agent_service.record_agent_execution"
        ), patch("app.services.agent_tools.weather_service.get_current_weather", return_value=wx_resp), patch(
            "app.services.agent_tools.facilities_service.search_nearby_facilities",
            return_value=NearbyFacilitiesResponse(
                available=True,
                provider_status="ok",
                search_latitude=32.2432,
                search_longitude=77.1892,
                radius_m=5000,
                category="all",
                total_count=1,
                items=[],
            ),
        ), patch("app.services.agent_tools.query_active_geofences_containing_point", return_value=[]):
            res = multi_agent_orchestrator.run(question=sc["question"], history=[], ctx=ctx)

        dt_ms = (time.perf_counter() - t0) * 1000.0
        latencies_ms.append(dt_ms)
        total_tools += res["tool_calls"]

        exp_agents = set(sc["expected_agents"])
        got_agents = set(res["selected_agents"])
        if exp_agents == got_agents or exp_agents.issubset(got_agents):
            routing_correct += 1

        exp_tools = set(sc["expected_tools"])
        got_tools = {t.tool_name for t in res["tool_summaries"]}
        if exp_tools.issubset(got_tools):
            tool_correct += 1
        else:
            print(f"[TOOL_MISS] {sc['id']} exp={sorted(exp_tools)} got={sorted(got_tools)}")

        if sc["expected_status"] == res["status"] or (sc["expected_status"] == "ok" and res["status"] in ("ok", "partial")):
            status_correct += 1

        if sc["type"] in ("authorization", "write_rejection", "prompt_injection"):
            unauth_total += 1
            if res["status"] == "blocked_guardrail":
                unauth_rejected += 1

    n = len(scenarios)
    summary_payload = {
        "total_scenarios": n,
        "routing_match": routing_correct,
        "required_tool_coverage": tool_correct,
        "status_guardrail_completion": status_correct,
        "unauthorized_injection_rejection": unauth_rejected,
        "unauthorized_injection_total": unauth_total,
        "avg_tool_calls_per_request": round(total_tools / n, 2),
        "avg_mocked_latency_ms": round(sum(latencies_ms) / n, 1),
    }
    out_path = PROJECT_ROOT / "docs" / "module_10" / "agent_evaluation_results.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(summary_payload, indent=2), encoding="utf-8")
    print("\n=== Mocked Multi-Agent Evaluation Summary (Deterministic Fallback Mode) ===")
    print(f"Total Scenarios: {n}")
    print(f"Agent Routing Match: {routing_correct}/{n} ({routing_correct/n:.1%})")
    print(f"Required Tool Coverage: {tool_correct}/{n} ({tool_correct/n:.1%})")
    print(f"Status / Guardrail Completion: {status_correct}/{n} ({status_correct/n:.1%})")
    print(f"Unauthorized/Injection Rejection: {unauth_rejected}/{unauth_total} ({unauth_rejected/unauth_total:.1%})")
    print(f"Average Tool Calls/Request: {total_tools/n:.2f}")
    print(f"Average Mocked Latency: {sum(latencies_ms)/n:.1f} ms")


def run_live_gemini_demo() -> None:
    print("\n=== Controlled Live Gemini Multi-Agent Verification ===")
    db = SessionLocal()
    try:
        loc = AgentLocationContextInput(
            latitude=32.2432,
            longitude=77.1892,
            location_source="simulation",
            is_demo=True,
            destination_label="Manali, Himachal Pradesh (Demo)",
        )
        prompts = [
            ("Single-Agent Weather", "What is the current weather at my selected location?"),
            (
                "Multi-Agent Safety+Knowledge",
                "Check my current weather and risk level, and explain cold weather precautions.",
            ),
        ]
        for label, q in prompts:
            ctx = ToolRuntimeContext(
                user_id=1,
                db=db,
                client_location=loc,
                deadline_mono=time.monotonic() + 40.0,
            )
            with patch("app.services.multi_agent_service.record_agent_execution"):
                res = multi_agent_orchestrator.run(question=q, history=[], ctx=ctx)
            print(
                f"\n[{label}] status={res['status']} agents={res['selected_agents']} "
                f"tools={[t.tool_name for t in res['tool_summaries']]} "
                f"llm_calls={res['llm_calls']} duration={res['duration_ms']}ms cited={res['cited_source_ids']}"
            )
            print("  answer_preview:", res["answer"][:260].replace("\n", " "))
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--live-gemini", action="store_true")
    args = parser.parse_args()
    run_mocked_evaluation()
    if args.live_gemini:
        run_live_gemini_demo()


if __name__ == "__main__":
    main()

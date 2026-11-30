import json
from types import SimpleNamespace
from unittest.mock import patch
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import delete, select

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.main import app
from app.models.agent_log import AgentExecutionLog
from app.models.geofence_event import GeofenceEvent
from app.models.incident import Incident
from app.models.risk_assessment import RiskAssessment
from app.models.user import User


ORIGIN_HEADER = {"Origin": "http://127.0.0.1:5173"}


def _create_and_login(client: TestClient, role: str = "tourist") -> tuple[str, int, str]:
    email = f"m8_{role}_{uuid.uuid4().hex[:8]}@example.com"
    password = "StrongPassword123!"
    if role == "tourist":
        r = client.post(
            "/api/v1/auth/register",
            json={"email": email, "full_name": "Module8 Tourist", "password": password},
            headers=ORIGIN_HEADER,
        )
        assert r.status_code == 201, r.text
        uid = r.json()["id"]
    else:
        db = SessionLocal()
        try:
            u = User(
                email=email,
                full_name="Module8 Admin",
                password_hash=hash_password(password),
                role="admin",
                is_active=True,
            )
            db.add(u)
            db.commit()
            db.refresh(u)
            uid = u.id
        finally:
            db.close()

    login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers=ORIGIN_HEADER,
    )
    assert login.status_code == 200, login.text
    csrf = client.cookies.get("sts_csrf_token") or ""
    return email, uid, csrf


def _cleanup(emails: list[str]) -> None:
    db = SessionLocal()
    try:
        for em in emails:
            db.execute(delete(User).where(User.email == em))
        db.commit()
    finally:
        db.close()


def test_agent_endpoints_require_auth_csrf_and_admin_rbac():
    with TestClient(app) as anon:
        assert anon.get("/api/v1/agents/status").status_code == 401
        assert anon.get("/api/v1/agents/tools").status_code == 401
        assert anon.get("/api/v1/admin/agents/logs").status_code == 401
        assert anon.get("/api/v1/admin/agents/summary").status_code == 401
        assert (
            anon.post(
                "/api/v1/agents/chat",
                json={"question": "What is the emergency number in India?"},
                headers=ORIGIN_HEADER,
            ).status_code
            in (401, 403)
        )


def test_agent_read_only_ownership_sanitized_logs_admin_rbac_and_sos_independence():
    created_emails: list[str] = []
    try:
        with TestClient(app) as client_a:
            email_a, uid_a, csrf_a = _create_and_login(client_a, "tourist")
            created_emails.append(email_a)

            # Create an incident owned by Tourist A
            sos_a = client_a.post(
                "/api/v1/incidents/sos",
                json={
                    "category": "Medical Emergency",
                    "title": "Tourist A Trail Sprain",
                    "description": "Sensitive personal description for A",
                    "confirmed": True,
                    "location_source": "simulation",
                    "location_consent_given": False,
                    "latitude": 32.2432,
                    "longitude": 77.1892,
                    "idempotency_key": f"m8-a-{uuid.uuid4().hex[:8]}",
                },
                headers={**ORIGIN_HEADER, "X-CSRF-Token": csrf_a},
            )
            assert sos_a.status_code == 201
            ref_a = sos_a.json()["incident_ref"]

            # Status & tools endpoints
            st = client_a.get("/api/v1/agents/status")
            assert st.status_code == 200
            assert st.json()["langgraph_ready"] is True

            tl = client_a.get("/api/v1/agents/tools")
            assert tl.status_code == 200
            assert tl.json()["total_tools"] == 8

            # Tourist forbidden on admin endpoints
            assert client_a.get("/api/v1/admin/agents/logs").status_code == 403
            assert client_a.get("/api/v1/admin/agents/summary").status_code == 403

            # CSRF required on POST /agents/chat
            assert (
                client_a.post(
                    "/api/v1/agents/chat",
                    json={"question": "What is the emergency number in India?"},
                    headers=ORIGIN_HEADER,
                ).status_code
                == 403
            )

            # Count RiskAssessment & GeofenceEvent before agent run -> must remain unchanged (read-only!)
            db = SessionLocal()
            try:
                risk_before = len(db.scalars(select(RiskAssessment).where(RiskAssessment.user_id == uid_a)).all())
                gf_before = len(db.scalars(select(GeofenceEvent)).all())
            finally:
                db.close()

            # Deterministic 112 via API (writes sanitized agent_logs row)
            r_112 = client_a.post(
                "/api/v1/agents/chat",
                json={
                    "question": "What is the emergency number in India?",
                    "location_context": {
                        "latitude": 32.2432,
                        "longitude": 77.1892,
                        "location_source": "simulation",
                        "is_demo": True,
                    },
                },
                headers={**ORIGIN_HEADER, "X-CSRF-Token": csrf_a},
            )
            assert r_112.status_code == 200
            d_112 = r_112.json()
            assert d_112["status"] == "deterministic_112"
            assert "112" in d_112["answer"]

            # Verify sanitized agent_logs contains NO raw prompt or GPS
            db = SessionLocal()
            try:
                log_row = db.scalar(
                    select(AgentExecutionLog).where(AgentExecutionLog.execution_id == d_112["execution_id"])
                )
                assert log_row is not None
                assert "32.2432" not in log_row.tool_summaries_json
                risk_after = len(db.scalars(select(RiskAssessment).where(RiskAssessment.user_id == uid_a)).all())
                gf_after = len(db.scalars(select(GeofenceEvent)).all())
                assert risk_after == risk_before
                assert gf_after == gf_before
            finally:
                db.close()

            # SOS remains independent even if multi_agent_orchestrator raises
            with patch(
                "app.routers.agents.multi_agent_orchestrator.run",
                side_effect=RuntimeError("simulated agent failure"),
            ):
                sos_indep = client_a.post(
                    "/api/v1/incidents/sos",
                    json={
                        "category": "Natural Disaster",
                        "title": "Independent SOS Check",
                        "description": "Works without AI",
                        "confirmed": True,
                        "location_source": "simulation",
                        "location_consent_given": False,
                        "latitude": 32.2432,
                        "longitude": 77.1892,
                        "idempotency_key": f"m8-indep-{uuid.uuid4().hex[:8]}",
                    },
                    headers={**ORIGIN_HEADER, "X-CSRF-Token": csrf_a},
                )
                assert sos_indep.status_code == 201

        # Tourist B cannot access Tourist A's incident via get_incident_status tool
        with TestClient(app) as client_b:
            email_b, uid_b, csrf_b = _create_and_login(client_b, "tourist")
            created_emails.append(email_b)
            from app.services.agent_tools import ToolRuntimeContext, tool_execution_service

            db = SessionLocal()
            try:
                ctx_b = ToolRuntimeContext(user_id=uid_b, db=db)
                inc_res = tool_execution_service.execute_tool(
                    agent_name="incident_support_agent",
                    tool_name="get_incident_status",
                    raw_args={"incident_ref": ref_a},
                    ctx=ctx_b,
                )
                assert inc_res["found"] is False
                assert inc_res["incidents"] == []
            finally:
                db.close()

        # Admin can read paginated logs & summary
        with TestClient(app) as admin_client:
            email_adm, _, _ = _create_and_login(admin_client, "admin")
            created_emails.append(email_adm)
            logs_res = admin_client.get("/api/v1/admin/agents/logs?page=1&page_size=5")
            assert logs_res.status_code == 200
            assert logs_res.json()["total"] >= 1

            sum_res = admin_client.get("/api/v1/admin/agents/summary")
            assert sum_res.status_code == 200
            assert sum_res.json()["total_executions"] >= 1
    finally:
        _cleanup(created_emails)

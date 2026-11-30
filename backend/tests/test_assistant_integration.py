from types import SimpleNamespace
from unittest.mock import patch
import uuid

from fastapi.testclient import TestClient

from app.main import app
from app.services.gemini_service import AssistantGenerationResult
from app.services.rag_service import RetrievedSource


ORIGIN_HEADER = {"Origin": "http://127.0.0.1:5173"}


def _register_and_login(client: TestClient, role: str = "tourist") -> tuple[str, str]:
    email = f"m7_{role}_{uuid.uuid4().hex[:8]}@example.com"
    password = "StrongPassword123!"
    if role == "tourist":
        r = client.post(
            "/api/v1/auth/register",
            json={"email": email, "full_name": "Module7 Tourist", "password": password},
            headers=ORIGIN_HEADER,
        )
        assert r.status_code == 201, r.text
    else:
        from sqlalchemy import select
        from app.core.security import hash_password
        from app.db.session import SessionLocal
        from app.models.user import User

        db = SessionLocal()
        try:
            existing = db.scalar(select(User).where(User.email == email))
            if existing is None:
                db.add(
                    User(
                        email=email,
                        full_name="Module7 Admin",
                        password_hash=hash_password(password),
                        role="admin",
                        is_active=True,
                    )
                )
                db.commit()
        finally:
            db.close()

    login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers=ORIGIN_HEADER,
    )
    assert login.status_code == 200, login.text
    csrf_token = client.cookies.get("sts_csrf_token") or ""
    return email, csrf_token


def _cleanup_user(email: str) -> None:
    from sqlalchemy import delete
    from app.db.session import SessionLocal
    from app.models.user import User

    db = SessionLocal()
    try:
        db.execute(delete(User).where(User.email == email))
        db.commit()
    finally:
        db.close()


def test_assistant_endpoints_require_auth_and_csrf():
    with TestClient(app) as anon:
        assert anon.get("/api/v1/assistant/status").status_code == 401
        assert anon.get("/api/v1/assistant/knowledge-base").status_code == 401
        assert anon.get("/api/v1/admin/knowledge-base/summary").status_code == 401
        assert (
            anon.post(
                "/api/v1/assistant/chat",
                json={"question": "What should I do during a flood?"},
                headers=ORIGIN_HEADER,
            ).status_code
            in (401, 403)
        )


def test_tourist_chat_status_kb_and_admin_rbac_with_mocked_gemini():
    tourist_email = ""
    admin_email = ""
    try:
        with TestClient(app) as client:
            tourist_email, csrf = _register_and_login(client, role="tourist")

            status_res = client.get("/api/v1/assistant/status")
            assert status_res.status_code == 200
            s_data = status_res.json()
            assert s_data["indexed_documents"] >= 10
            assert s_data["total_chunks"] >= 2000
            assert s_data["faiss_ready"] is True

            kb_res = client.get("/api/v1/assistant/knowledge-base")
            assert kb_res.status_code == 200
            assert kb_res.json()["total_documents"] >= 10

            # Tourist forbidden on admin summary
            forbidden = client.get("/api/v1/admin/knowledge-base/summary")
            assert forbidden.status_code == 403

            # CSRF required on POST /assistant/chat
            no_csrf = client.post(
                "/api/v1/assistant/chat",
                json={"question": "What should I do during a flood?"},
                headers=ORIGIN_HEADER,
            )
            assert no_csrf.status_code == 403

            mocked_result = AssistantGenerationResult(
                answer="Move to higher ground and avoid moving floodwaters [S1].",
                status="ok",
                insufficient_context=False,
                is_emergency=False,
                sources=[
                    RetrievedSource(
                        source_id="S1",
                        chunk_id="ndma-flood-guidelines::p10::c0001",
                        doc_id="ndma-flood-guidelines",
                        title="National Disaster Management Guidelines: Management of Floods",
                        publisher="NDMA",
                        source_url="https://ndma.gov.in/sites/default/files/PDF/Guidelines/flood.pdf",
                        topic="flood_precautions",
                        page_number=10,
                        similarity_score=0.71,
                        excerpt="Avoid walking or driving through moving floodwaters.",
                    )
                ],
                cited_source_ids=["S1"],
                rejected_citation_ids=[],
                model_id="gemini-3.5-flash-lite",
            )
            with patch(
                "app.routers.assistant.gemini_rag_service.answer_question",
                return_value=mocked_result,
            ):
                chat_res = client.post(
                    "/api/v1/assistant/chat",
                    json={"question": "What should I do during a flood?"},
                    headers={**ORIGIN_HEADER, "X-CSRF-Token": csrf},
                )
            assert chat_res.status_code == 200
            c_data = chat_res.json()
            assert c_data["status"] == "ok"
            assert c_data["cited_source_ids"] == ["S1"]
            assert len(c_data["citations"]) == 1

            # SOS submission remains completely independent even if Gemini/FAISS raises
            with patch(
                "app.routers.assistant.gemini_rag_service.answer_question",
                side_effect=RuntimeError("simulated gemini outage"),
            ):
                sos_res = client.post(
                    "/api/v1/incidents/sos",
                    json={
                        "category": "Medical Emergency",
                        "title": "Sprained ankle on trail",
                        "description": "Need assistance near trailhead",
                        "confirmed": True,
                        "location_source": "simulation",
                        "location_consent_given": False,
                        "latitude": 32.2432,
                        "longitude": 77.1892,
                        "idempotency_key": f"m7-sos-{uuid.uuid4().hex[:8]}",
                    },
                    headers={**ORIGIN_HEADER, "X-CSRF-Token": csrf},
                )
                assert sos_res.status_code == 201, sos_res.text
                # Clean up created SOS incident
                inc_id = sos_res.json()["id"]
                from sqlalchemy import delete
                from app.db.session import SessionLocal
                from app.models.incident import Incident

                db = SessionLocal()
                try:
                    db.execute(delete(Incident).where(Incident.id == inc_id))
                    db.commit()
                finally:
                    db.close()

        with TestClient(app) as admin_client:
            admin_email, _ = _register_and_login(admin_client, role="admin")
            adm_res = admin_client.get("/api/v1/admin/knowledge-base/summary")
            assert adm_res.status_code == 200
            a_data = adm_res.json()
            assert a_data["indexed_documents"] >= 10
            assert a_data["total_chunks"] >= 2000
            assert "gemini_api_key" not in a_data
    finally:
        if tourist_email:
            _cleanup_user(tourist_email)
        if admin_email:
            _cleanup_user(admin_email)

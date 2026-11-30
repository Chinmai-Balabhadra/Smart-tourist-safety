import uuid

from fastapi.testclient import TestClient
import pytest
from starlette.websockets import WebSocketDisconnect

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.main import app
from app.models.notification import Notification
from app.models.user import User
from app.services.notification_service import create_notification
from scripts.seed_demo_geofences import seed_demo_geofences


def _create_user(db, *, email: str, role: str = "tourist", full_name: str = "Test User") -> User:
    user = User(
        email=email,
        full_name=full_name,
        password_hash=hash_password("StrongPass123!"),
        role=role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _login(client: TestClient, email: str, password: str = "StrongPass123!") -> str:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"Origin": "http://127.0.0.1:5173"},
    )
    assert resp.status_code == 200
    return client.cookies.get("sts_csrf_token") or ""


def test_notification_persistence_ownership_dedup_and_read_controls():
    db = SessionLocal()
    tag = uuid.uuid4().hex[:8]
    t1 = _create_user(db, email=f"m9_t1_{tag}@example.com", full_name="Tourist One")
    t2 = _create_user(db, email=f"m9_t2_{tag}@example.com", full_name="Tourist Two")

    try:
        n1, created1 = create_notification(
            db,
            recipient_user_id=t1.id,
            notification_type="geofence_entry",
            severity="warning",
            title="[DEMO] Entered Manali Zone",
            message="Demonstration alert.",
            related_entity_type="geofence_event",
            related_entity_id=101,
            is_demo=True,
            deduplication_key=f"dedup-{tag}-1",
            broadcast=False,
        )
        assert created1 is True

        # Duplicate deduplication_key must not create a second row
        n1_dup, created_dup = create_notification(
            db,
            recipient_user_id=t1.id,
            notification_type="geofence_entry",
            severity="warning",
            title="[DEMO] Entered Manali Zone",
            message="Demonstration alert.",
            deduplication_key=f"dedup-{tag}-1",
            broadcast=False,
        )
        assert created_dup is False
        assert n1_dup.id == n1.id

        n2, _ = create_notification(
            db,
            recipient_user_id=t1.id,
            notification_type="incident_acknowledged",
            severity="info",
            title="Incident Acknowledged",
            message="Your report was acknowledged.",
            deduplication_key=f"dedup-{tag}-2",
            broadcast=False,
        )
        n_other, _ = create_notification(
            db,
            recipient_user_id=t2.id,
            notification_type="geofence_exit",
            severity="info",
            title="[DEMO] Exited Zone",
            message="Other user notification.",
            deduplication_key=f"dedup-{tag}-other",
            broadcast=False,
        )

        with TestClient(app) as client:
            csrf = _login(client, t1.email)
            headers = {"Origin": "http://127.0.0.1:5173", "X-CSRF-Token": csrf}

            cnt = client.get("/api/v1/notifications/unread-count")
            assert cnt.status_code == 200
            assert cnt.json()["unread_count"] == 2

            lst = client.get("/api/v1/notifications?page=1&page_size=1")
            assert lst.status_code == 200
            body = lst.json()
            assert body["total"] == 2
            assert len(body["items"]) == 1

            # Ownership check: cannot mark another tourist's notification as read
            forbidden = client.patch(f"/api/v1/notifications/{n_other.id}/read", headers=headers)
            assert forbidden.status_code == 404

            # Mark one read — server returns authoritative unread_count, and repeated read stays idempotent
            mk = client.patch(f"/api/v1/notifications/{n1.id}/read", headers=headers)
            assert mk.status_code == 200
            assert mk.json()["is_read"] is True
            assert mk.json()["unread_count"] == 1

            mk_repeat = client.patch(f"/api/v1/notifications/{n1.id}/read", headers=headers)
            assert mk_repeat.status_code == 200
            assert mk_repeat.json()["unread_count"] == 1

            cnt2 = client.get("/api/v1/notifications/unread-count")
            assert cnt2.json()["unread_count"] == 1

            # Mark all read
            mk_all = client.post("/api/v1/notifications/read-all", headers=headers)
            assert mk_all.status_code == 200
            assert mk_all.json()["unread_count"] == 0
            assert n2.id is not None
    finally:
        db.query(Notification).filter(Notification.recipient_user_id.in_([t1.id, t2.id])).delete(
            synchronize_session=False
        )
        db.query(User).filter(User.id.in_([t1.id, t2.id])).delete(synchronize_session=False)
        db.commit()
        db.close()


def test_geofence_sos_and_admin_status_notification_integration_and_dashboards():
    db = SessionLocal()
    seed_demo_geofences(db)
    tag = uuid.uuid4().hex[:8]
    tourist = _create_user(db, email=f"m9_tour_{tag}@example.com", full_name="Demo Tourist")
    admin = _create_user(db, email=f"m9_adm_{tag}@example.com", role="admin", full_name="Demo Admin")

    try:
        with TestClient(app) as t_client, TestClient(app) as a_client:
            t_csrf = _login(t_client, tourist.email)
            a_csrf = _login(a_client, admin.email)
            t_headers = {"Origin": "http://127.0.0.1:5173", "X-CSRF-Token": t_csrf}
            a_headers = {"Origin": "http://127.0.0.1:5173", "X-CSRF-Token": a_csrf}

            # 1. Start simulation session & enter Phagwara demo circle -> creates tourist geofence_entry notification
            sess = t_client.post(
                "/api/v1/location/sessions",
                json={"mode": "simulation", "consent_granted": True},
                headers=t_headers,
            )
            assert sess.status_code == 201
            sid = sess.json()["id"]

            pos = t_client.post(
                f"/api/v1/location/sessions/{sid}/position",
                json={"latitude": 31.2240, "longitude": 75.7708, "accuracy_m": 10.0},
                headers=t_headers,
            )
            assert pos.status_code == 200
            assert len(pos.json()["events_created"]) >= 1

            t_notifs = t_client.get("/api/v1/notifications").json()["items"]
            geofence_notifs = [n for n in t_notifs if n["notification_type"] == "geofence_entry" and n["is_demo"] is True]
            assert len(geofence_notifs) >= 1
            assert not geofence_notifs[0]["title"].startswith("[DEMO] Entered [DEMO]")

            # 2. Tourist submits SOS -> creates admin incident_reported notification
            sos = t_client.post(
                "/api/v1/incidents/sos",
                json={
                    "confirmed": True,
                    "category": "Medical Emergency",
                    "title": "SOS Medical Check",
                    "latitude": 31.2240,
                    "longitude": 75.7708,
                    "location_source": "simulation",
                    "is_demo": True,
                    "idempotency_key": f"m9-sos-{tag}",
                },
                headers=t_headers,
            )
            assert sos.status_code == 201
            inc_id = sos.json()["id"]

            a_notifs = a_client.get("/api/v1/notifications").json()["items"]
            assert any(
                n["notification_type"] == "incident_reported" and n["related_entity_id"] == inc_id
                for n in a_notifs
            )

            # 3. Admin acknowledges incident -> creates tourist incident_acknowledged notification
            ack = a_client.patch(
                f"/api/v1/admin/incidents/{inc_id}/status",
                json={"new_status": "Acknowledged", "note": "Reviewing"},
                headers=a_headers,
            )
            assert ack.status_code == 200

            t_notifs2 = t_client.get("/api/v1/notifications").json()["items"]
            assert any(
                n["notification_type"] == "incident_acknowledged" and n["related_entity_id"] == inc_id
                for n in t_notifs2
            )

            # 4. Verify tourist & admin dashboard summary endpoints (and RBAC), including populated RiskAssessment
            from app.models.risk_assessment import RiskAssessment

            ra = RiskAssessment(
                user_id=tourist.id,
                location_source="simulation",
                destination_label="Phagwara",
                overall_risk_level="Moderate",
                weather_risk_level="Low",
                geofence_risk_level="Moderate",
                triggered_rules_json="[]",
                explanation="Inside demo geofence.",
                data_availability_json='{"weather":"ok","geofence":"ok"}',
                is_demo=True,
                rule_set_version="1.0",
            )
            db.add(ra)
            db.commit()

            tdash = t_client.get("/api/v1/dashboard/tourist")
            assert tdash.status_code == 200
            assert tdash.json()["counts"]["unread_notifications"] >= 2
            assert tdash.json()["latest_risk"]["overall_risk_level"] == "Moderate"
            assert tdash.json()["latest_risk"]["weather_risk_level"] == "Low"

            adash_forbidden = t_client.get("/api/v1/admin/dashboard/summary")
            assert adash_forbidden.status_code == 403

            adash = a_client.get("/api/v1/admin/dashboard/summary")
            assert adash.status_code == 200
            assert adash.json()["metrics"]["total_incidents"] >= 1
            assert "provider_configuration" in adash.json()
    finally:
        from app.models.geofence_event import GeofenceEvent
        from app.models.incident import Incident
        from app.models.location_session import LocationSession
        from app.models.risk_assessment import RiskAssessment

        db.query(RiskAssessment).filter(RiskAssessment.user_id == tourist.id).delete(synchronize_session=False)

        db.query(Notification).filter(Notification.recipient_user_id.in_([tourist.id, admin.id])).delete(
            synchronize_session=False
        )
        db.query(GeofenceEvent).filter(GeofenceEvent.user_id == tourist.id).delete(synchronize_session=False)
        db.query(LocationSession).filter(LocationSession.user_id == tourist.id).delete(synchronize_session=False)
        db.query(Incident).filter(Incident.user_id == tourist.id).delete(synchronize_session=False)
        db.query(User).filter(User.id.in_([tourist.id, admin.id])).delete(synchronize_session=False)
        db.commit()
        db.close()


def test_websocket_authentication_origin_and_delivery():
    db = SessionLocal()
    tag = uuid.uuid4().hex[:8]
    user = _create_user(db, email=f"m9_ws_{tag}@example.com", full_name="WS User")
    try:
        with TestClient(app) as client:
            # Unauthenticated WebSocket connection must be rejected
            with pytest.raises(WebSocketDisconnect):
                with client.websocket_connect(
                    "/api/v1/ws/notifications",
                    headers={"Origin": "http://127.0.0.1:5173"},
                ):
                    pass

            _login(client, user.email)

            # Untrusted origin must be rejected even with valid cookie
            with pytest.raises(WebSocketDisconnect):
                with client.websocket_connect(
                    "/api/v1/ws/notifications",
                    headers={"Origin": "https://evil.example"},
                ):
                    pass

            # Valid cookie + trusted origin connects and receives connected frame + ping/pong
            with client.websocket_connect(
                "/api/v1/ws/notifications",
                headers={"Origin": "http://127.0.0.1:5173"},
            ) as ws:
                hello = ws.receive_json()
                assert hello["event"] == "connected"
                assert hello["unread_count"] == 0
                ws.send_text("ping")
                pong = ws.receive_json()
                assert pong["event"] == "pong"
    finally:
        db.query(Notification).filter(Notification.recipient_user_id == user.id).delete(
            synchronize_session=False
        )
        db.query(User).filter(User.id == user.id).delete(synchronize_session=False)
        db.commit()
        db.close()

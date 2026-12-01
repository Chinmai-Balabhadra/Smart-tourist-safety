import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from fastapi import FastAPI

from app import main as app_main
from app.models.hazard_sync_run import HazardSyncRun
from app.routers.geofences import build_hazard_sync_status
from app.services.sachet_cap_service import SachetCapSyncService, sachet_cap_service


def test_auto_sync_disabled_during_pytest(monkeypatch):
    monkeypatch.setenv("PYTEST_CURRENT_TEST", "test_sachet_auto_sync.py::test_auto_sync_disabled_during_pytest")
    assert app_main._should_start_sachet_auto_sync() is False


def test_auto_sync_respects_flags_and_test_env(monkeypatch):
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)

    with patch.object(
        app_main,
        "get_settings",
        return_value=SimpleNamespace(
            app_env="test",
            sachet_sync_enabled=True,
            sachet_auto_sync_enabled=True,
        ),
    ):
        assert app_main._should_start_sachet_auto_sync() is False

    with patch.object(
        app_main,
        "get_settings",
        return_value=SimpleNamespace(
            app_env="development",
            sachet_sync_enabled=True,
            sachet_auto_sync_enabled=False,
        ),
    ):
        assert app_main._should_start_sachet_auto_sync() is False

    with patch.object(
        app_main,
        "get_settings",
        return_value=SimpleNamespace(
            app_env="development",
            sachet_sync_enabled=True,
            sachet_auto_sync_enabled=True,
        ),
    ):
        assert app_main._should_start_sachet_auto_sync() is True


def test_lifespan_starts_and_cleanly_cancels_sachet_sync_task():
    calls = 0

    def fake_sync_once():
        nonlocal calls
        calls += 1
        return HazardSyncRun(
            source_dataset="ndma_sachet_cap",
            status="ok",
            fetched_count=2,
            inserted_count=1,
            updated_count=1,
            expired_count=0,
            rejected_count=0,
            detail="Synced 2 alerts.",
            synced_at=datetime.now(timezone.utc),
        )

    async def _run():
        test_app = FastAPI()
        with (
            patch.object(app_main, "_preload_rag_background", return_value=None),
            patch.object(app_main, "_should_start_sachet_auto_sync", return_value=True),
            patch.object(
                app_main,
                "get_settings",
                return_value=SimpleNamespace(sachet_sync_interval_seconds=60),
            ),
            patch.object(sachet_cap_service, "run_scheduled_sync_once", side_effect=fake_sync_once),
        ):
            async with app_main.lifespan(test_app):
                task = getattr(test_app.state, "sachet_sync_task", None)
                assert task is not None
                assert not task.done()
                await asyncio.sleep(0.05)
                assert calls == 1
                assert sachet_cap_service.get_scheduler_state()["auto_sync_active"] is True

            assert getattr(test_app.state, "sachet_sync_task", None) is None
            assert task.cancelled() or task.done()
            assert sachet_cap_service.get_scheduler_state()["auto_sync_active"] is False

    asyncio.run(_run())


def test_periodic_loop_survives_provider_failure():
    attempts = 0

    def flaky_sync_once():
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise RuntimeError("Simulated transient failure")
        return HazardSyncRun(
            source_dataset="ndma_sachet_cap",
            status="unavailable",
            detail="Feed temporarily unavailable",
            synced_at=datetime.now(timezone.utc),
        )

    async def _run():
        with (
            patch.object(
                app_main,
                "get_settings",
                return_value=SimpleNamespace(sachet_sync_interval_seconds=1),
            ),
            patch.object(sachet_cap_service, "run_scheduled_sync_once", side_effect=flaky_sync_once),
            patch.object(app_main.asyncio, "sleep", side_effect=[None, asyncio.CancelledError()]),
        ):
            try:
                await app_main._sachet_periodic_sync_loop()
            except asyncio.CancelledError:
                pass
        assert attempts == 2
        assert sachet_cap_service.get_scheduler_state()["auto_sync_active"] is False

    asyncio.run(_run())


def test_concurrent_sync_is_skipped_when_lock_held():
    service = SachetCapSyncService()
    db = MagicMock()
    assert service._lock.acquire(blocking=False) is True
    try:
        run = service.sync_live_alerts(db, force=True)
        assert run.status == "skipped"
        assert "already in progress" in (run.detail or "").lower()
    finally:
        service._lock.release()


def test_build_hazard_sync_status_includes_scheduler_metadata():
    now = datetime.now(timezone.utc)
    latest_run = HazardSyncRun(
        source_dataset="ndma_sachet_cap",
        status="unavailable",
        detail="Temporarily unavailable",
        synced_at=now,
    )
    last_ok_run = HazardSyncRun(
        source_dataset="ndma_sachet_cap",
        status="ok",
        fetched_count=5,
        inserted_count=5,
        synced_at=now,
    )

    latest_query = MagicMock()
    latest_query.order_by.return_value.first.return_value = latest_run
    ok_query = MagicMock()
    ok_query.filter.return_value.order_by.return_value.first.return_value = last_ok_run

    db = MagicMock()
    db.query.side_effect = [latest_query, ok_query]

    sachet_cap_service.set_scheduler_state(active=True, next_scheduled_sync_at=now)
    try:
        status = build_hazard_sync_status(db)
        assert status.status == "unavailable"
        assert status.source_available is False
        assert status.auto_sync_enabled is True
        assert status.auto_sync_active is True
        assert status.sync_interval_seconds == 900
        assert status.last_successful_synced_at == now
        assert status.next_scheduled_sync_at == now
    finally:
        sachet_cap_service.set_scheduler_state(active=False, next_scheduled_sync_at=None)

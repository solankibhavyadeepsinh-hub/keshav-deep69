"""Hosted deployment security invariant tests: setup lockdown, bootstrap provisioning,
strict Postgres requirement, CORS validation, cache-control headers, and XFF anti-spoofing."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import Settings, settings as live_settings, validate_hosted_configuration
from app.services import auth_service
from tests.test_api import make_test_client


def test_hosted_validation_rejects_sqlite_fallback_and_insecure_cors():
    sqlite_cfg = Settings(
        _env_file=None,
        hosted_mode=True,
        cors_origins="https://optialign.vercel.app",
    )
    with pytest.raises(RuntimeError, match="requires managed PostgreSQL"):
        validate_hosted_configuration(sqlite_cfg)

    wildcard_cors = Settings(
        _env_file=None,
        hosted_mode=True,
        database_url="postgresql://user:pass@ep-host.neon.tech/neondb?sslmode=require",
        cors_origins="*",
    )
    with pytest.raises(RuntimeError, match="HTTPS CORS"):
        validate_hosted_configuration(wildcard_cors)

    http_cors = Settings(
        _env_file=None,
        hosted_mode=True,
        database_url="postgresql://user:pass@ep-host.neon.tech/neondb?sslmode=require",
        cors_origins="http://optialign.vercel.app",
    )
    with pytest.raises(RuntimeError, match="HTTPS CORS"):
        validate_hosted_configuration(http_cors)

    valid_cfg = Settings(
        _env_file=None,
        hosted_mode=True,
        database_url="postgres://user:pass@db.example.supabase.co:5432/postgres?sslmode=require",
        cors_origins="https://optialign.vercel.app",
    )
    validate_hosted_configuration(valid_cfg)
    assert valid_cfg.allow_public_setup is False


def test_hosted_mode_disables_public_setup_and_provisions_bootstrap_idempotently(
    tmp_path: Path, monkeypatch
):
    db_file = tmp_path / "hosted_sec.db"
    client, engine = make_test_client(db_file, auto_auth=False)
    monkeypatch.setattr(live_settings, "hosted_mode", True)
    monkeypatch.setattr(live_settings, "bootstrap_operator_username", "hosted.admin")
    monkeypatch.setattr(live_settings, "bootstrap_operator_display_name", "Hosted Admin")
    monkeypatch.setattr(live_settings, "bootstrap_operator_password", "HostedSecurePass!2026")
    try:
        # Public /auth/setup MUST be rejected even when user_accounts is empty
        blocked_setup = client.post(
            "/api/v1/auth/setup",
            json={
                "username": "attacker",
                "displayName": "Attacker",
                "password": "AttackerPassword!2026",
            },
        )
        assert blocked_setup.status_code == 403

        st_before = client.get("/api/v1/auth/status")
        assert st_before.status_code == 200
        assert st_before.json()["publicSetupEnabled"] is False
        assert st_before.json()["hostedMode"] is True
        assert st_before.json()["initialized"] is False
        assert "no-store" in st_before.headers.get("cache-control", "").lower()

        SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
        with SessionLocal() as db:
            created_first = auth_service.provision_bootstrap_operator_if_configured(db)
            created_second = auth_service.provision_bootstrap_operator_if_configured(db)
            assert created_first is True
            assert created_second is False

        st_after = client.get("/api/v1/auth/status")
        assert st_after.status_code == 200
        assert st_after.json()["initialized"] is True

        login_res = client.post(
            "/api/v1/auth/login",
            json={"username": "hosted.admin", "password": "HostedSecurePass!2026"},
        )
        assert login_res.status_code == 200
        token = login_res.json()["accessToken"]
        assert "no-store" in login_res.headers.get("cache-control", "").lower()

        # Hosted mode blocks binary sqlite downloads even for operator
        sq_res = client.get(
            "/api/v1/backup/sqlite",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert sq_res.status_code == 403
    finally:
        engine.dispose()


def test_arbitrary_forwarded_header_ignored_when_trust_proxy_disabled(
    tmp_path: Path, monkeypatch
):
    auth_service.login_throttle.reset()
    client, engine = make_test_client(tmp_path / "xff_strict.db", auto_auth=False)
    monkeypatch.setattr(live_settings, "trust_proxy_headers", False)
    try:
        client.post(
            "/api/v1/auth/setup",
            json={
                "username": "local_op",
                "displayName": "Local Op",
                "password": "LocalStrongPass!2026",
            },
        )
        # Rotate spoofed headers across different fake IPs and different fake usernames;
        # client_key fallback ("testclient") still bounds total failures cleanly.
        for i in range(15):
            r = client.post(
                "/api/v1/auth/login",
                headers={"X-Forwarded-For": f"198.51.100.{i + 1}"},
                json={"username": f"probe_user_{i}", "password": "WrongPassword!1"},
            )
            assert r.status_code == 401

        blocked = client.post(
            "/api/v1/auth/login",
            headers={"X-Forwarded-For": "203.0.113.250"},
            json={"username": "another_probe", "password": "WrongPassword!1"},
        )
        assert blocked.status_code == 429
    finally:
        auth_service.login_throttle.reset()
        engine.dispose()

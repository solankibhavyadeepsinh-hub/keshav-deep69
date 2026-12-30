"""PostgreSQL URL normalization, cross-dialect schema init, proxy rate-limiting, and cloud readiness tests."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import text

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import Settings, normalize_database_url
from app.database import create_app_engine, init_db
from app.routers import system as system_router


def test_postgres_url_normalization_and_cors_origins(monkeypatch):
    assert normalize_database_url(None) is None
    assert normalize_database_url("   ") is None
    assert (
        normalize_database_url("postgres://u:p@ep-host.neon.tech/neondb?sslmode=require")
        == "postgresql+psycopg://u:p@ep-host.neon.tech/neondb?sslmode=require"
    )
    assert (
        normalize_database_url("postgresql://u:p@db.supabase.co:5432/postgres")
        == "postgresql+psycopg://u:p@db.supabase.co:5432/postgres"
    )
    assert (
        normalize_database_url("postgresql+psycopg://u:p@localhost/optialign")
        == "postgresql+psycopg://u:p@localhost/optialign"
    )

    monkeypatch.setenv("DATABASE_URL", "postgres://user:pass@host/appdb")
    cfg = Settings(
        _env_file=None,
        cors_origins="https://optialign-demo.vercel.app/, http://localhost:5173/ ",
    )
    assert cfg.effective_database_url == "postgresql+psycopg://user:pass@host/appdb"
    assert cfg.cors_origin_list == [
        "https://optialign-demo.vercel.app",
        "http://localhost:5173",
    ]


def test_create_app_engine_supports_postgresql_psycopg_dialect():
    pg_engine = create_app_engine(
        "postgresql+psycopg://optialign:secret@example.com:5432/optialign?sslmode=require"
    )
    try:
        assert pg_engine.dialect.name == "postgresql"
        assert pg_engine.dialect.driver == "psycopg"
    finally:
        pg_engine.dispose()


def test_init_db_cross_dialect_idempotent_without_raw_pragma_crash(tmp_path: Path):
    db_file = tmp_path / "cross_dialect.db"
    eng = create_app_engine(f"sqlite:///{db_file.as_posix()}")
    try:
        # Run init_db twice (idempotent) using sqlalchemy.inspect instead of SQLite-only PRAGMA
        init_db(eng)
        init_db(eng)
        with eng.connect() as conn:
            row = conn.execute(
                text("SELECT name FROM sqlite_master WHERE type='table' AND name='decision_history'")
            ).fetchone()
            assert row is not None
    finally:
        eng.dispose()


def test_non_sqlite_system_health_and_backup_guard(tmp_path: Path):
    from tests.test_api import make_test_client

    client, engine = make_test_client(tmp_path / "pg_guard.db", auto_auth=True)
    try:
        with patch.object(system_router, "_resolve_dialect_name", return_value="postgresql"):
            health = client.get("/api/v1/health")
            assert health.status_code == 200
            body = health.json()
            assert body["status"] == "ok"
            assert body["dbEngine"] == "postgresql"
            assert "password" not in str(body).lower()

            sys_health = client.get("/api/v1/system/health")
            assert sys_health.status_code == 200
            sbody = sys_health.json()
            assert sbody["dbOk"] is True
            assert sbody["dbIntegrityOk"] is True
            assert sbody["dbEngine"] == "postgresql"
            assert sbody["offlineReadyArchitecture"] is False
            assert sbody["dbPath"] == "managed-postgresql"

            sqlite_dl = client.get("/api/v1/backup/sqlite")
            assert sqlite_dl.status_code == 400
            assert "PostgreSQL" in sqlite_dl.json()["detail"]
    finally:
        engine.dispose()


def test_proxy_forwarded_for_rate_limit_isolation(tmp_path: Path, monkeypatch):
    from tests.test_api import make_test_client
    from app.config import settings as live_settings
    from app.services import auth_service

    auth_service.login_throttle.reset()
    client, engine = make_test_client(tmp_path / "proxy_rl.db", auto_auth=False)
    monkeypatch.setattr(live_settings, "trust_proxy_headers", True)
    try:
        setup_res = client.post(
            "/api/v1/auth/setup",
            json={
                "username": "cloud_op",
                "displayName": "Cloud Operator",
                "password": "CloudStrongPassword!2026",
            },
        )
        assert setup_res.status_code == 201

        for _ in range(5):
            r = client.post(
                "/api/v1/auth/login",
                headers={"X-Forwarded-For": "198.51.100.42, 203.0.113.10"},
                json={"username": "cloud_op", "password": "WrongPassword!999"},
            )
            assert r.status_code == 401

        # Spoofing leftmost XFF entry must NOT bypass throttling when rightmost proxy hop is 203.0.113.10
        blocked = client.post(
            "/api/v1/auth/login",
            headers={"X-Forwarded-For": "192.0.2.99, 203.0.113.10"},
            json={"username": "cloud_op", "password": "WrongPassword!999"},
        )
        assert blocked.status_code == 429
    finally:
        auth_service.login_throttle.reset()
        engine.dispose()

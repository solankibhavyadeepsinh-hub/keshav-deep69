import os
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent
_TRUTHY = {"1", "true", "yes", "on"}


def normalize_database_url(raw_url: str | None) -> str | None:
    """Normalize PostgreSQL URLs (postgres:// / postgresql://) for SQLAlchemy + psycopg v3."""
    if raw_url is None:
        return None
    cleaned = raw_url.strip()
    if not cleaned:
        return None
    if cleaned.startswith("postgres://"):
        return "postgresql+psycopg://" + cleaned[len("postgres://") :]
    if cleaned.startswith("postgresql://"):
        return "postgresql+psycopg://" + cleaned[len("postgresql://") :]
    return cleaned


class Settings(BaseSettings):
    """OptiAlign backend configuration (local SQLite default + hosted PostgreSQL)."""

    app_name: str = "OptiAlign API"
    app_version: str = "1.0.2"
    api_prefix: str = "/api/v1"
    host: str = "127.0.0.1"
    port: int = 8000
    db_path: str = str(BACKEND_DIR / "optialign.db")
    database_url: str | None = None
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    session_ttl_hours: int = 8
    hosted_mode: bool = False
    public_setup_enabled: bool | None = None
    trust_proxy_headers: bool = False
    bootstrap_operator_username: str | None = None
    bootstrap_operator_display_name: str = "Primary Operator"
    bootstrap_operator_password: str | None = None

    model_config = SettingsConfigDict(
        env_prefix="OPTIALIGN_",
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def is_hosted(self) -> bool:
        render_flag = os.environ.get("RENDER", "").strip().lower() in _TRUTHY
        return bool(self.hosted_mode or render_flag)

    @property
    def allow_public_setup(self) -> bool:
        if self.is_hosted:
            return False
        if self.public_setup_enabled is not None:
            return bool(self.public_setup_enabled)
        return True

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]

    @property
    def sqlite_url(self) -> str:
        resolved = Path(self.db_path)
        if not resolved.is_absolute():
            resolved = BACKEND_DIR / resolved
        return f"sqlite:///{resolved.as_posix()}"

    @property
    def effective_database_url(self) -> str:
        raw = self.database_url if self.database_url else os.environ.get("DATABASE_URL")
        normalized = normalize_database_url(raw)
        if normalized:
            return normalized
        return self.sqlite_url

    @property
    def resolved_db_file(self) -> Path:
        resolved = Path(self.db_path)
        if not resolved.is_absolute():
            resolved = BACKEND_DIR / resolved
        return resolved


def validate_hosted_configuration(cfg: Settings) -> None:
    """Enforce strict production safety invariants when hosted mode is active."""
    if not cfg.is_hosted:
        return
    db_url = cfg.effective_database_url
    if not db_url.startswith("postgresql+psycopg://"):
        raise RuntimeError(
            "Hosted mode requires managed PostgreSQL via OPTIALIGN_DATABASE_URL or DATABASE_URL; "
            "SQLite fallback is disabled in production."
        )
    origins = cfg.cors_origin_list
    if not origins:
        raise RuntimeError("Hosted mode requires explicit OPTIALIGN_CORS_ORIGINS.")
    for origin in origins:
        if origin == "*" or not origin.startswith("https://"):
            raise RuntimeError(
                f"Hosted mode requires explicit HTTPS CORS origins (got '{origin}')."
            )


settings = Settings()

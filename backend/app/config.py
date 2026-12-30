import os
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent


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
    """OptiAlign backend configuration (local SQLite default + production PostgreSQL)."""

    app_name: str = "OptiAlign API"
    app_version: str = "1.0.2"
    api_prefix: str = "/api/v1"
    host: str = "127.0.0.1"
    port: int = 8000
    db_path: str = str(BACKEND_DIR / "optialign.db")
    database_url: str | None = None
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    session_ttl_hours: int = 8
    trust_proxy_headers: bool = False

    model_config = SettingsConfigDict(
        env_prefix="OPTIALIGN_",
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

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


settings = Settings()

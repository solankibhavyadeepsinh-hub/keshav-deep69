from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """OptiAlign local-first backend configuration."""

    app_name: str = "OptiAlign API"
    app_version: str = "0.8.0-phase8"
    api_prefix: str = "/api/v1"
    host: str = "127.0.0.1"
    port: int = 8000
    db_path: str = str(BACKEND_DIR / "optialign.db")
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    session_ttl_hours: int = 8

    model_config = SettingsConfigDict(
        env_prefix="OPTIALIGN_",
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def sqlite_url(self) -> str:
        resolved = Path(self.db_path)
        if not resolved.is_absolute():
            resolved = BACKEND_DIR / resolved
        return f"sqlite:///{resolved.as_posix()}"

    @property
    def resolved_db_file(self) -> Path:
        resolved = Path(self.db_path)
        if not resolved.is_absolute():
            resolved = BACKEND_DIR / resolved
        return resolved


settings = Settings()

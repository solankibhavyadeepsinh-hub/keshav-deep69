from collections.abc import Generator
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import settings


class Base(DeclarativeBase):
    """Declarative base for OptiAlign SQLAlchemy ORM models."""


def create_sqlite_engine(sqlite_url: str) -> Engine:
    engine = create_engine(
        sqlite_url,
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _enable_sqlite_fk(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    return engine


def create_app_engine(db_url: str) -> Engine:
    """Create SQLAlchemy engine supporting both local SQLite and managed PostgreSQL."""
    if db_url.startswith("sqlite"):
        return create_sqlite_engine(db_url)
    return create_engine(
        db_url,
        pool_pre_ping=True,
        pool_recycle=300,
        pool_size=5,
        max_overflow=5,
        future=True,
    )


engine = create_app_engine(settings.effective_database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def init_db(target_engine: Engine = engine) -> None:
    """Create database tables and idempotently migrate missing columns across SQLite and PostgreSQL."""
    from . import models  # noqa: F401

    Base.metadata.create_all(bind=target_engine)

    inspector = inspect(target_engine)
    cols = {col["name"] for col in inspector.get_columns("decision_history")}
    with target_engine.begin() as conn:
        if "pitch_trim_urad" not in cols:
            conn.execute(text("ALTER TABLE decision_history ADD COLUMN pitch_trim_urad FLOAT"))
        if "yaw_trim_urad" not in cols:
            conn.execute(text("ALTER TABLE decision_history ADD COLUMN yaw_trim_urad FLOAT"))
        if "proposed_residual_urad" not in cols:
            conn.execute(
                text("ALTER TABLE decision_history ADD COLUMN proposed_residual_urad FLOAT")
            )


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

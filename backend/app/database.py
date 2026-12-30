from collections.abc import Generator
from sqlalchemy import create_engine, event, text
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


engine = create_sqlite_engine(settings.sqlite_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def init_db(target_engine: Engine = engine) -> None:
    """Create database tables and idempotently add new columns for legacy SQLite files."""
    from . import models  # noqa: F401

    Base.metadata.create_all(bind=target_engine)

    with target_engine.begin() as conn:
        cols = {
            row[1]
            for row in conn.execute(text("PRAGMA table_info(decision_history)")).fetchall()
        }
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

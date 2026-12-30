"""Database engine and session management (MySQL via SQLAlchemy)."""

from collections.abc import Generator
from typing import Any

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from src.core.config import get_settings


class Base(DeclarativeBase):
    """Base class for all ORM entities."""


def build_engine(database_url: str | None = None):
    """Create a SQLAlchemy engine configured for MySQL (or an explicit URL)."""
    settings = get_settings()
    url = database_url or settings.sqlalchemy_database_url
    kwargs: dict[str, Any] = {
        "pool_pre_ping": True,
        "echo": False,
    }
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
    else:
        kwargs["pool_recycle"] = 1800
        kwargs["pool_size"] = 10
        kwargs["max_overflow"] = 20
    return create_engine(url, **kwargs)


engine = build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency providing a scoped database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create database tables if they do not exist and apply safe column upgrades."""
    from src.models import entities  # noqa: F401

    Base.metadata.create_all(bind=engine)

    if engine.dialect.name == "mysql":
        with engine.begin() as conn:
            has_intensity = conn.execute(
                text("SHOW COLUMNS FROM control_commands LIKE 'intensity'")
            ).fetchone()
            if has_intensity is None:
                conn.execute(
                    text("ALTER TABLE control_commands ADD COLUMN intensity INT NULL AFTER action")
                )
            has_reason = conn.execute(
                text("SHOW COLUMNS FROM control_commands LIKE 'reason'")
            ).fetchone()
            if has_reason is None:
                conn.execute(
                    text("ALTER TABLE control_commands ADD COLUMN reason VARCHAR(255) NULL AFTER status")
                )
            conn.execute(
                text(
                    "ALTER TABLE control_commands MODIFY COLUMN actuator "
                    "ENUM('pump', 'pump_1', 'pump_2', 'grow_light', 'fan', 'mister', 'servo') NOT NULL"
                )
            )
            has_override = conn.execute(
                text("SHOW COLUMNS FROM actuator_states LIKE 'manual_override_until'")
            ).fetchone()
            if has_override is None:
                conn.execute(
                    text(
                        "ALTER TABLE actuator_states ADD COLUMN manual_override_until DATETIME NULL AFTER auto_off_at"
                    )
                )

from collections.abc import Generator
from functools import lru_cache

from fastapi import HTTPException
from sqlalchemy import URL, create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session

from backend.app.config import get_settings


class Base(DeclarativeBase):
    pass


class DatabaseNotConfiguredError(RuntimeError):
    pass


@lru_cache
def get_engine() -> Engine:
    settings = get_settings()
    if not settings.database_configured:
        raise DatabaseNotConfiguredError("Database environment variables are incomplete.")

    url = URL.create(
        drivername="postgresql+psycopg",
        username=settings.db_user,
        password=settings.db_password,
        host=settings.db_host,
        port=settings.db_port,
        database=settings.db_name,
        query={"sslmode": settings.db_sslmode},
    )
    return create_engine(
        url,
        pool_pre_ping=True,
        connect_args={"connect_timeout": 5},
    )


def get_session() -> Generator[Session, None, None]:
    try:
        engine = get_engine()
    except DatabaseNotConfiguredError as exc:
        raise HTTPException(
            status_code=503,
            detail="Database connection is not configured.",
        ) from exc

    with Session(engine) as session:
        yield session

import logging

from fastapi import APIRouter, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from backend.app.database import DatabaseNotConfiguredError, get_engine

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/health", tags=["health"])


@router.get("")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "FenixStore API"}


@router.get("/database")
def database_health() -> dict[str, str]:
    try:
        with get_engine().connect() as connection:
            connection.execute(text("SELECT 1"))
    except DatabaseNotConfiguredError as exc:
        raise HTTPException(
            status_code=503,
            detail="Database connection is not configured.",
        ) from exc
    except SQLAlchemyError as exc:
        logger.exception("Database health check failed.")
        raise HTTPException(
            status_code=503,
            detail="Database is temporarily unavailable.",
        ) from exc

    return {"status": "ok", "database": "connected"}

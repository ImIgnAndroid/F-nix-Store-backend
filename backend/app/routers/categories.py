import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from backend.app.database import get_session
from backend.app.models import Category
from backend.app.schemas import CategoryRead

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/categories", tags=["categories"])


@router.get("", response_model=list[CategoryRead])
def list_categories(session: Session = Depends(get_session)) -> list[Category]:
    try:
        return list(session.scalars(select(Category).order_by(Category.name)).all())
    except SQLAlchemyError as exc:
        logger.exception("Could not retrieve categories.")
        raise HTTPException(
            status_code=503,
            detail="Categories are temporarily unavailable.",
        ) from exc

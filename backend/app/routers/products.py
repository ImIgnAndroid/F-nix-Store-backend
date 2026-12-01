import logging
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from backend.app.database import get_session
from backend.app.models import Product
from backend.app.schemas import ProductRead

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/products", tags=["products"])


def product_response(product: Product) -> ProductRead:
    return ProductRead(
        id=product.id,
        title=product.title,
        short=product.short_title,
        description=product.description,
        price=Decimal(product.price),
        genres=product.genres,
        platforms=product.platforms,
        order=product.sort_order,
        meta=product.meta,
        image=product.image_path,
        alt=product.image_alt,
        category_id=product.category_id,
    )


@router.get("", response_model=list[ProductRead])
def list_products(
    session: Session = Depends(get_session),
    limit: int = Query(default=100, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> list[ProductRead]:
    statement = (
        select(Product)
        .where(Product.is_active.is_(True))
        .order_by(Product.sort_order, Product.title)
        .offset(offset)
        .limit(limit)
    )
    try:
        products = session.scalars(statement).all()
        return [product_response(product) for product in products]
    except SQLAlchemyError as exc:
        logger.exception("Could not retrieve products.")
        raise HTTPException(
            status_code=503,
            detail="Products are temporarily unavailable.",
        ) from exc


@router.get("/{product_id}", response_model=ProductRead)
def get_product(
    product_id: str,
    session: Session = Depends(get_session),
) -> ProductRead:
    try:
        product = session.scalar(
            select(Product).where(
                Product.id == product_id,
                Product.is_active.is_(True),
            )
        )
    except SQLAlchemyError as exc:
        logger.exception("Could not retrieve product %s.", product_id)
        raise HTTPException(
            status_code=503,
            detail="Product is temporarily unavailable.",
        ) from exc

    if product is None:
        raise HTTPException(status_code=404, detail="Product not found.")
    return product_response(product)

from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class CategoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    name: str


class ProductRead(BaseModel):
    id: str
    title: str
    short: str
    description: str
    price: Decimal
    genres: list[str]
    platforms: list[str]
    order: int
    meta: str
    image: str
    alt: str = Field(serialization_alias="alt")
    category_id: int

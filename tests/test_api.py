import asyncio
from collections.abc import Generator

from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from backend.app.database import Base, get_session
from backend.app.main import app
from backend.app.models import Category, Product


def test_catalog_endpoints_return_frontend_contract() -> None:
    engine = create_engine(
        "sqlite+pysqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)

    with Session(engine) as session:
        category = Category(slug="accion", name="Accion")
        session.add(category)
        session.flush()
        session.add(
            Product(
                id="gta-v",
                category_id=category.id,
                title="Grand Theft Auto V",
                short_title="GTA V",
                description="Catalog test product",
                price=89.90,
                genres=["accion", "mundo-abierto"],
                platforms=["PC", "PlayStation", "Xbox"],
                sort_order=1,
                meta="Accion - Rockstar Games - 2013",
                image_path="images/gta-v.webp",
                image_alt="Test image",
                is_active=True,
            )
        )
        session.commit()

    def override_session() -> Generator[Session, None, None]:
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = override_session
    try:
        async def make_requests():
            async with AsyncClient(
                transport=ASGITransport(app=app),
                base_url="http://test",
            ) as client:
                products_response = await client.get("/api/products")
                categories_response = await client.get("/api/categories")
                product_response = await client.get("/api/products/gta-v")
                missing_response = await client.get("/api/products/missing")
                return (
                    products_response,
                    categories_response,
                    product_response,
                    missing_response,
                )

        (
            products_response,
            categories_response,
            product_response,
            missing_response,
        ) = asyncio.run(make_requests())
    finally:
        app.dependency_overrides.clear()
        engine.dispose()

    assert products_response.status_code == 200
    assert products_response.json()[0] == {
        "id": "gta-v",
        "title": "Grand Theft Auto V",
        "short": "GTA V",
        "description": "Catalog test product",
        "price": "89.90",
        "genres": ["accion", "mundo-abierto"],
        "platforms": ["PC", "PlayStation", "Xbox"],
        "order": 1,
        "meta": "Accion - Rockstar Games - 2013",
        "image": "images/gta-v.webp",
        "alt": "Test image",
        "category_id": 1,
    }
    assert categories_response.status_code == 200
    assert categories_response.json() == [{"id": 1, "slug": "accion", "name": "Accion"}]
    assert product_response.status_code == 200
    assert product_response.json()["id"] == "gta-v"
    assert missing_response.status_code == 404


def test_health_endpoint_does_not_require_database() -> None:
    async def make_request():
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test",
        ) as client:
            return await client.get("/api/health")

    response = asyncio.run(make_request())

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "FenixStore API"}

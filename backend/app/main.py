from fastapi import FastAPI

from backend.app.routers import categories, health, products

app = FastAPI(
    title="FenixStore API",
    version="0.1.0",
    description="Read-only catalog API for the FenixStore static frontend.",
)

app.include_router(health.router)
app.include_router(categories.router)
app.include_router(products.router)

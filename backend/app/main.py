"""Application factory: python -m uvicorn app.main:create_app --factory --reload."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from starlette.middleware.cors import CORSMiddleware

from app.api.routers.health import router as health_router
from app.core.config import Settings
from app.core.errors import register_exception_handlers
from app.core.middleware import RequestContextMiddleware
from app.schemas.common import ErrorResponse
from app.services.readiness import ReadinessState


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Later phases initialize actual services here, then update readiness after verification.
    app.state.readiness = ReadinessState()
    try:
        yield
    finally:
        app.state.readiness = ReadinessState(data="unavailable", models="unavailable")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings if settings is not None else Settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        description="PHAS Phase 1 foundation. Data and prediction APIs are not yet configured.",
        lifespan=lifespan,
        debug=False,
        responses={
            422: {"model": ErrorResponse, "description": "Request validation failed"},
            500: {"model": ErrorResponse, "description": "Unexpected server error"},
        },
    )
    app.state.settings = settings
    register_exception_handlers(app)
    app.include_router(health_router)
    app.add_middleware(RequestContextMiddleware)
    # Added last: CORS wraps error handling, including unexpected 500 responses.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
        expose_headers=["X-Request-ID"],
    )
    return app

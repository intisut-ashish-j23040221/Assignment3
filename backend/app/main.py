"""Application factory: python -m uvicorn app.main:create_app --factory --reload."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from starlette.middleware.cors import CORSMiddleware

from app.api.routers.air_quality import router as air_quality_router
from app.api.routers.health import router as health_router
from app.api.routers.metadata import router as metadata_router
from app.core.config import Settings
from app.core.errors import register_exception_handlers
from app.core.middleware import RequestContextMiddleware
from app.schemas.common import ErrorResponse
from app.services.historical_data import DatasetLoadError, HistoricalDataService, load_manifest
from app.services.readiness import ReadinessState

logger = logging.getLogger("phas.data")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.historical_data = None
    app.state.dataset_manifest = None
    app.state.data_failure = None
    try:
        manifest = load_manifest()
        app.state.dataset_manifest = manifest
        app.state.historical_data = HistoricalDataService.load(
            app.state.settings.data_path, manifest
        )
    except DatasetLoadError as exc:
        # No substitute data: keep health/errors available and make data routes return 503.
        app.state.data_failure = exc
        logger.error("Historical data unavailable: %s", exc.code)
    app.state.readiness = ReadinessState(
        data="ready" if app.state.historical_data is not None else "unavailable"
    )
    try:
        yield
    finally:
        app.state.historical_data = None
        app.state.readiness = ReadinessState(data="unavailable", models="unavailable")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings if settings is not None else Settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.2.0",
        description=(
            "PHAS historical air-quality APIs. Processed A2 data; no live data or predictions."
        ),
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
    app.include_router(metadata_router)
    app.include_router(air_quality_router)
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

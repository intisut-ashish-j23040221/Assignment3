"""Application factory: python -m uvicorn app.main:create_app --factory --reload."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from starlette.middleware.cors import CORSMiddleware

from app.api.routers.air_quality import router as air_quality_router
from app.api.routers.health import router as health_router
from app.api.routers.metadata import router as metadata_router
from app.api.routers.predictions import router as predictions_router
from app.core.config import Settings
from app.core.errors import register_exception_handlers
from app.core.middleware import RequestContextMiddleware
from app.core.request_limits import RequestBodyLimitMiddleware
from app.inference.a2_aqi import A2AQIProvider
from app.inference.contracts import ModelProvider
from app.inference.lifecycle import close_provider, initialize_provider
from app.inference.unavailable import UnavailableModelProvider
from app.schemas.common import ErrorResponse
from app.services.historical_aqi_regression import (
    AQIObservation,
    HistoricalAQIRegression,
)
from app.services.historical_data import DatasetLoadError, HistoricalDataService, load_manifest
from app.services.readiness import ReadinessState

logger = logging.getLogger("phas.data")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.historical_data = None
    app.state.dataset_manifest = None
    app.state.data_failure = None
    app.state.historical_aqi_regression = None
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
    app.state.model_binding = initialize_provider(app.state.model_provider)
    if (
        app.state.settings.model_provider == "a2_aqi"
        and app.state.historical_data is not None
        and app.state.model_binding.status == "ready"
    ):
        observations: list[AQIObservation] = [
            (location_id, record.date, record.aqi)
            for location_id, records in app.state.historical_data.records.items()
            for record in records
        ]
        app.state.historical_aqi_regression = HistoricalAQIRegression.fit(observations)
    app.state.readiness = ReadinessState(
        data="ready" if app.state.historical_data is not None else "unavailable",
        models=app.state.model_binding.status,
    )
    try:
        yield
    finally:
        close_provider(app.state.model_binding)
        app.state.historical_data = None
        app.state.historical_aqi_regression = None
        app.state.readiness = ReadinessState(data="unavailable", models="unavailable")


def create_app(
    settings: Settings | None = None, model_provider: ModelProvider | None = None
) -> FastAPI:
    settings = settings if settings is not None else Settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.3.1",
        description=(
            "Historical air-quality data and trained-model AQI estimates. "
            "A2 historical AQI estimation with separate profile-aware, rule-based AirNow guidance."
        ),
        lifespan=lifespan,
        debug=False,
        swagger_ui_parameters={"defaultModelRendering": "model"},
        responses={
            422: {"model": ErrorResponse, "description": "Request validation failed"},
            500: {"model": ErrorResponse, "description": "Unexpected server error"},
        },
    )
    app.state.settings = settings
    app.state.model_provider = (
        model_provider
        if model_provider is not None
        else (
            A2AQIProvider() if settings.model_provider == "a2_aqi" else UnavailableModelProvider()
        )
    )
    register_exception_handlers(app)
    app.include_router(health_router)
    app.include_router(metadata_router)
    app.include_router(air_quality_router)
    app.include_router(predictions_router)
    # Request context and CORS must also wrap early body-limit errors.
    app.add_middleware(RequestBodyLimitMiddleware)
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

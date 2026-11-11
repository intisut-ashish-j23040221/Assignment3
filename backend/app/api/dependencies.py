"""Access runtime services and enforce JSON bodies for POST routes."""

from typing import Annotated

from fastapi import Depends, Request

from app.core.errors import AppError
from app.inference.lifecycle import ProviderBinding
from app.schemas.common import ErrorDetail
from app.services.historical_data import HistoricalDataService
from app.services.prediction import PredictionService
from app.services.readiness import ReadinessState


def get_readiness(request: Request) -> ReadinessState:
    return request.app.state.readiness


def require_json(request: Request) -> None:
    """Attach to a JSON POST route with Depends; parameters such as charset are allowed."""
    media_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if media_type != "application/json":
        raise AppError(415, "unsupported_media_type", "Content-Type must be application/json.")


def get_historical_data(request: Request) -> HistoricalDataService:
    service = request.app.state.historical_data
    if service is None:
        failure = request.app.state.data_failure
        raise AppError(
            503,
            "data_unavailable",
            "Approved historical data is unavailable.",
            [ErrorDetail(field="dataset", message=failure.public_message)] if failure else [],
        )
    return service


def get_model_binding(request: Request) -> ProviderBinding:
    """Override this dependency only in isolated contract tests."""
    return request.app.state.model_binding


def get_prediction_service(
    request: Request,
    data: Annotated[HistoricalDataService, Depends(get_historical_data)],
    binding: Annotated[ProviderBinding, Depends(get_model_binding)],
) -> PredictionService:
    return PredictionService(data, binding, request.app.state.historical_aqi_regression)


def get_model_assessment_service(
    binding: Annotated[ProviderBinding, Depends(get_model_binding)],
) -> PredictionService:
    return PredictionService(None, binding)

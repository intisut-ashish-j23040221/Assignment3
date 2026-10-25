"""Access runtime services and enforce JSON bodies for future POST routes."""

from fastapi import Request

from app.core.errors import AppError
from app.schemas.common import ErrorDetail
from app.services.historical_data import HistoricalDataService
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

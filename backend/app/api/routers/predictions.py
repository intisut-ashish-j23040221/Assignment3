"""Historical inference bridge; capabilities depend on the configured provider."""

from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.dependencies import get_prediction_service, require_json
from app.schemas.common import ErrorResponse
from app.schemas.prediction import (
    AdvisoryRequest,
    AdvisoryResponse,
    AQIPredictionRequest,
    AQIPredictionResponse,
)
from app.services.prediction import PredictionService

router = APIRouter(
    prefix="/api/v1",
    tags=["Predictions"],
    dependencies=[Depends(require_json)],
    responses={
        400: {"model": ErrorResponse, "description": "Request body could not be decoded"},
        404: {"model": ErrorResponse, "description": "Unknown location or missing historical day"},
        413: {"model": ErrorResponse, "description": "Request body exceeds 65536 bytes (64 KiB)"},
        415: {"model": ErrorResponse, "description": "application/json is required"},
        503: {"model": ErrorResponse, "description": "Data or model provider unavailable"},
    },
)
Service = Annotated[PredictionService, Depends(get_prediction_service)]


@router.post(
    "/predictions/aqi",
    response_model=AQIPredictionResponse,
    summary="Estimate AQI from a selected historical record",
    description=(
        "Uses the genuine historical location/date and ten native pollutant features. "
        "Reference AQI is comparison-only and is not passed to inference. "
        "Enable a2_aqi for verified A2 same-day estimation; the disabled provider returns 503."
    ),
)
def predict_aqi(payload: AQIPredictionRequest, service: Service) -> AQIPredictionResponse:
    return service.predict_aqi(payload)


@router.post(
    "/advisories",
    response_model=AdvisoryResponse,
    summary="Get profile-aware guidance for a historical AQI estimate",
    description=(
        "Runs genuine AQI inference, then applies separate deterministic AirNow-based guidance. "
        "The category uses the ceiling of the continuous estimate; the estimate stays unchanged. "
        "Requires all nine profile fields, strict booleans and integer age 18-85. "
        "Profiles are not saved, logged, echoed or passed to the model. "
        "Guidance is a historical scenario, not a diagnosis, live alert or individual risk score. "
        "A disabled or unavailable model returns 503 model_unavailable. "
        "Responses use Cache-Control: no-store."
    ),
)
def advisory(payload: AdvisoryRequest, service: Service) -> AdvisoryResponse:
    return service.advisory(payload)

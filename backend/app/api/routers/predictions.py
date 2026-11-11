"""Historical inference bridge; capabilities depend on the configured provider."""

from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.dependencies import (
    get_model_assessment_service,
    get_prediction_service,
    require_json,
)
from app.schemas.common import ErrorResponse
from app.schemas.prediction import (
    AdvisoryRequest,
    AdvisoryResponse,
    AQIPredictionRequest,
    AQIPredictionResponse,
    ExposureAdvisoryRequest,
    ExposureAdvisoryResponse,
)
from app.services.advisory import build_exposure_advisory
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
AssessmentService = Annotated[PredictionService, Depends(get_model_assessment_service)]


@router.post(
    "/predictions/aqi",
    response_model=AQIPredictionResponse,
    summary="Estimate AQI from a selected historical record",
    description=(
        "For dates covered by the processed dataset, uses the genuine historical location/date "
        "and ten native pollutant features; reference AQI is comparison-only. For today or "
        "tomorrow, uses a Random Forest regression trained on available 2021–2026 daily AQI "
        "targets with location and calendar features. The projection does not use current "
        "pollutant or weather readings."
    ),
)
def predict_aqi(payload: AQIPredictionRequest, service: Service) -> AQIPredictionResponse:
    return service.predict_aqi(payload)


@router.post(
    "/advisories",
    response_model=AdvisoryResponse,
    summary="Get profile-aware guidance from a predicted AQI",
    description=(
        "Runs the A2 AQI regressor, calibrated health-vulnerability classifier and exposure "
        "clustering model, then applies separate deterministic AirNow-based guidance. Historical "
        "dates use the exact processed record; today or tomorrow use the AQI-history regression. "
        "The category uses the ceiling of the continuous estimate; the estimate stays unchanged. "
        "Requires all nine profile fields, strict booleans and integer age 18-85. "
        "The profile is used only for this request. Model 1 predicts the training target "
        "VULNERABLE_HEALTH (self-reported fair/poor general health), not pollution harm. "
        "Model 3 returns a descriptive persona, not validated medical advice. "
        "The future estimate is not live or weather-aware. "
        "Neither model is a diagnosis or clinically validated risk prediction. "
        "A disabled or unavailable model returns 503 model_unavailable. "
        "Responses use Cache-Control: no-store."
    ),
)
def advisory(payload: AdvisoryRequest, service: Service) -> AdvisoryResponse:
    return service.advisory(payload)


@router.post(
    "/advisories/exposure",
    response_model=ExposureAdvisoryResponse,
    summary="Get guidance for a user-entered AQI exposure scenario",
    description=(
        "Applies documented deterministic AirNow-based guidance to a user-entered AQI value "
        "and profile. This endpoint does not run an AQI model, use a measured reading, provide "
        "a forecast, or save profile details. Set include_model_assessment=true to also run "
        "Model 1 and Model 3; Model 2 is not used because the AQI value is user-supplied."
    ),
)
def exposure_advisory(
    payload: ExposureAdvisoryRequest, service: AssessmentService
) -> ExposureAdvisoryResponse:
    if not payload.include_model_assessment:
        return build_exposure_advisory(payload)
    return service.exposure_advisory(payload)

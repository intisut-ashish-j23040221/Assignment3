"""Historical records and observed/projected daily AQI endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query

from app.api.dependencies import get_historical_data, get_prediction_service
from app.schemas.air_quality import (
    DailyRecordResponse,
    HistoryQuery,
    HistoryResponse,
    LocationsResponse,
    TimelineQuery,
    TimelineResponse,
)
from app.schemas.common import ErrorResponse
from app.services.historical_data import HistoricalDataService
from app.services.prediction import PredictionService

router = APIRouter(
    prefix="/api/v1",
    tags=["Historical air quality"],
    responses={
        503: {"model": ErrorResponse, "description": "Approved historical data unavailable"}
    },
)
DataService = Annotated[HistoricalDataService, Depends(get_historical_data)]
PredictionDataService = Annotated[PredictionService, Depends(get_prediction_service)]


@router.get(
    "/locations", response_model=LocationsResponse, summary="List supported states and coverage"
)
def locations(service: DataService) -> LocationsResponse:
    return LocationsResponse(items=service.locations())


@router.get(
    "/air-quality/{location_id}/latest",
    response_model=DailyRecordResponse,
    summary="Get the latest available historical record",
    description="Returns a processed historical daily state aggregate, never a live reading.",
    responses={404: {"model": ErrorResponse, "description": "Unknown location ID"}},
)
def latest(
    location_id: Annotated[str, Path(examples=["california"])], service: DataService
) -> DailyRecordResponse:
    return service.latest(location_id)


@router.get(
    "/air-quality/{location_id}/history",
    response_model=HistoryResponse,
    summary="Filter and aggregate historical daily AQI",
    description=(
        "Dates are inclusive and must fall within the selected location's coverage. "
        "Daily, calendar-month and calendar-year buckets are clipped to the requested interval. "
        "Summary statistics and category counts use underlying daily rows, not bucket averages. "
        "Missing days are not imputed or replaced with zero."
    ),
    responses={404: {"model": ErrorResponse, "description": "Unknown location ID"}},
)
def history(
    location_id: Annotated[str, Path(examples=["california"])],
    query: Annotated[HistoryQuery, Query()],
    service: DataService,
) -> HistoryResponse:
    return service.history(location_id, query)


@router.get(
    "/air-quality/{location_id}/records",
    response_model=TimelineResponse,
    summary="Get actual and model-projected daily AQI records",
    description=(
        "Returns actual processed records through each state's latest available date and, when "
        "the A2 provider is ready, daily Random Forest AQI-history estimates after that date "
        "through "
        "today. Projections use all available 2021–2026 daily AQI targets and location/calendar "
        "features. Pollutant values are "
        "same-calendar-day historical context, not model inputs or observations."
    ),
    responses={
        404: {"model": ErrorResponse, "description": "Unknown location ID"},
        422: {"model": ErrorResponse, "description": "Dates outside supported range"},
        503: {"model": ErrorResponse, "description": "Approved historical data unavailable"},
    },
)
def records(
    location_id: Annotated[str, Path(examples=["california"])],
    query: Annotated[TimelineQuery, Query()],
    service: PredictionDataService,
) -> TimelineResponse:
    return service.timeline(location_id, query.start_date, query.end_date)

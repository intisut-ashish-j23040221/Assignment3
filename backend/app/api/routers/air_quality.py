"""Historical data endpoints: no current observations or prediction behavior."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query

from app.api.dependencies import get_historical_data
from app.schemas.air_quality import (
    DailyRecordResponse,
    HistoryQuery,
    HistoryResponse,
    LocationsResponse,
)
from app.schemas.common import ErrorResponse
from app.services.historical_data import HistoricalDataService

router = APIRouter(
    prefix="/api/v1",
    tags=["Historical air quality"],
    responses={
        503: {"model": ErrorResponse, "description": "Approved historical data unavailable"}
    },
)
DataService = Annotated[HistoricalDataService, Depends(get_historical_data)]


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

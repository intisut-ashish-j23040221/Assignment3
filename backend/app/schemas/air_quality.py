"""Public historical-data contracts; all dates represent processed historical records."""

import re
from datetime import date
from typing import Annotated, Literal

from pydantic import BeforeValidator, Field, model_validator
from pydantic_core import PydanticCustomError

from app.schemas.common import APIModel

Category = Literal[
    "Good",
    "Moderate",
    "Unhealthy for Sensitive Groups",
    "Unhealthy",
    "Very Unhealthy",
    "Hazardous",
]
Granularity = Literal["daily", "monthly", "yearly"]
Unit = Literal["ug/m3", "ppb", "ppm"]


def parse_iso_date(value: object) -> date:
    """Accept actual dates internally, but only full YYYY-MM-DD strings from HTTP queries."""
    if type(value) is date:
        return value
    if isinstance(value, str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        try:
            return date.fromisoformat(value)
        except ValueError:
            pass
    raise PydanticCustomError("iso_date", "Use a valid calendar date in YYYY-MM-DD format.")


ISODate = Annotated[date, BeforeValidator(parse_iso_date)]


class HistoryQuery(APIModel):
    start_date: ISODate = Field(
        description="Inclusive start date within the location's coverage.", examples=["2021-01-01"]
    )
    end_date: ISODate = Field(
        description="Inclusive end date within the location's coverage.", examples=["2021-01-31"]
    )
    granularity: Granularity = "daily"

    @model_validator(mode="after")
    def check_date_order(self) -> "HistoryQuery":
        if self.start_date > self.end_date:
            raise PydanticCustomError("date_order", "start_date must not be after end_date.")
        return self


class Location(APIModel):
    id: str
    name: str
    start_date: date
    end_date: date
    record_count: int = Field(ge=0)


class LocationsResponse(APIModel):
    items: list[Location]


class PollutantReading(APIModel):
    mean: float = Field(ge=0)
    max: float = Field(ge=0)
    unit: Unit


class DailyRecordResponse(APIModel):
    location_id: str
    date: date
    aqi: int = Field(ge=0, le=500)
    category: Category
    high_aqi_alert: bool
    pollutants: dict[str, PollutantReading]
    data_kind: Literal["processed_historical"] = "processed_historical"
    is_live: Literal[False] = False
    data_version: str


class TimelineQuery(APIModel):
    start_date: ISODate = Field(description="Inclusive start date within coverage, YYYY-MM-DD.")
    end_date: ISODate = Field(description="Inclusive end date no later than today, YYYY-MM-DD.")

    @model_validator(mode="after")
    def check_date_order(self) -> "TimelineQuery":
        if self.start_date > self.end_date:
            raise PydanticCustomError("date_order", "start_date must not be after end_date.")
        return self


class TimelineRecord(APIModel):
    location_id: str
    date: date
    aqi: float = Field(ge=0, le=500)
    category: Category
    high_aqi_alert: bool
    pollutants: dict[str, PollutantReading]
    data_kind: Literal["observed", "seasonal_projection"]
    model_version: str | None
    reference_aqi: int | None = Field(default=None, ge=0, le=500)
    baseline_sample_count: int = Field(ge=0)


class TimelineResponse(APIModel):
    location_id: str
    start_date: date
    end_date: date
    data_version: str
    projection_status: Literal["not_requested", "ready", "unavailable"] = "not_requested"
    warnings: list[str] = Field(default_factory=list)
    items: list[TimelineRecord]


class HistoryPoint(APIModel):
    period_start: date
    period_end: date
    mean_aqi: float = Field(ge=0, le=500)
    min_aqi: int = Field(ge=0, le=500)
    max_aqi: int = Field(ge=0, le=500)
    sample_count: int = Field(gt=0)


class HistorySummary(APIModel):
    mean_aqi: float | None
    min_aqi: int | None
    max_aqi: int | None
    high_aqi_days: int = Field(ge=0)
    sample_count: int = Field(ge=0)


class HistoryResponse(APIModel):
    location_id: str
    start_date: date
    end_date: date
    granularity: Granularity
    items: list[HistoryPoint]
    summary: HistorySummary
    category_counts: dict[Category, int]
    data_kind: Literal["processed_historical"] = "processed_historical"
    is_live: Literal[False] = False
    data_version: str


class ColumnInfo(APIModel):
    name: str
    dtype: Literal["string", "date", "float", "integer"]
    unit: Unit | None = None


class DatasetSource(APIModel):
    source_file: str
    source_sha256: str
    csv_sha256: str
    processing_notebook: str


class DatasetInfo(APIModel):
    id: str
    version: str
    status: Literal["ready", "unavailable"]
    start_date: date
    end_date: date
    expected_row_count: int
    verified_row_count: int | None
    source: DatasetSource


class DataQuality(APIModel):
    missing_cells: int
    duplicate_state_date_keys: int
    missing_dates_by_location: dict[str, int]
    aqi_min: int
    aqi_max: int
    category_counts: dict[Category, int]


class Capabilities(APIModel):
    historical_data: bool
    historical_aqi_estimation: bool = False
    health_vulnerability_estimation: bool = False
    exposure_persona_assignment: bool = False
    personalized_advisories: bool = False
    user_supplied_aqi_guidance: Literal[True] = True
    future_forecasting: Literal[False] = False
    hourly_data: Literal[False] = False
    profile_persistence: Literal[False] = False


class ModelInfo(APIModel):
    status: Literal["not_configured", "unavailable", "ready"] = "not_configured"
    bundle_version: str | None = None
    aqi_model_version: str | None = None
    vulnerability_model_version: str | None = None
    persona_model_version: str | None = None
    evaluation_metrics: None = None


class MetadataResponse(APIModel):
    dataset: DatasetInfo
    index_name: str = "Project-derived EPA-style AQI"
    columns: list[ColumnInfo]
    pollutant_units: dict[str, Unit]
    categories: list[Category]
    granularities: list[Granularity]
    capabilities: Capabilities
    models: ModelInfo = Field(default_factory=ModelInfo)
    quality: DataQuality | None
    limitations: list[str]
    warnings: list[str] = Field(default_factory=list)

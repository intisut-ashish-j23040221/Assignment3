"""Validate one approved CSV snapshot, index immutable records, and aggregate actual days.

The standard library is sufficient for 7,844 rows. No training, imputation, AQI reconstruction
or unit conversion happens here: production values come directly from the approved A2 export.
"""

import calendar
import csv
import hashlib
import io
import math
from collections import Counter, defaultdict
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from types import MappingProxyType

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from app.core.config import BACKEND_DIR
from app.core.errors import AppError
from app.schemas.air_quality import (
    Category,
    ColumnInfo,
    DailyRecordResponse,
    DataQuality,
    HistoryPoint,
    HistoryQuery,
    HistoryResponse,
    HistorySummary,
    Location,
    PollutantReading,
)
from app.schemas.common import ErrorDetail

PROVENANCE_PATH = BACKEND_DIR / "assets/data/provenance.json"
CATEGORIES: tuple[Category, ...] = (
    "Good",
    "Moderate",
    "Unhealthy for Sensitive Groups",
    "Unhealthy",
    "Very Unhealthy",
    "Hazardous",
)
POLLUTANTS = {
    "pm25": ("PM25_CONC_UGM3", "PM25_MAX_UGM3", "ug/m3"),
    "pm10": ("PM10_CONC_UGM3", "PM10_MAX_UGM3", "ug/m3"),
    "no2": ("NO2_CONC_PPB", "NO2_MAX_PPB", "ppb"),
    "o3": ("OZONE_CONC_PPM", "OZONE_MAX_PPM", "ppm"),
    "so2": ("SO2_CONC_PPB", "SO2_MAX_PPB", "ppb"),
}
COLUMNS = (
    "STATE",
    "DATE",
    "NO2_CONC_PPB",
    "OZONE_CONC_PPM",
    "PM10_CONC_UGM3",
    "PM25_CONC_UGM3",
    "SO2_CONC_PPB",
    "NO2_MAX_PPB",
    "OZONE_MAX_PPM",
    "PM10_MAX_UGM3",
    "PM25_MAX_UGM3",
    "SO2_MAX_PPB",
    "DAILY_AQI",
    "AQI_CATEGORY",
    "HIGH_AQI_ALERT",
)


class ManifestLocation(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    id: str = Field(pattern=r"^[a-z]+(?:-[a-z]+)*$")
    name: str
    row_count: int = Field(gt=0)
    start_date: date
    end_date: date


class DatasetManifest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    dataset_id: str
    csv_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    source_file: str
    source_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    processing_notebook: str
    expected_row_count: int = Field(gt=0)
    locations: list[ManifestLocation] = Field(min_length=1)
    limitations: list[str] = Field(min_length=1)

    @model_validator(mode="after")
    def check_locations(self) -> "DatasetManifest":
        if (
            len({loc.id for loc in self.locations}) != len(self.locations)
            or len({loc.name for loc in self.locations}) != len(self.locations)
            or sum(loc.row_count for loc in self.locations) != self.expected_row_count
            or any(loc.start_date > loc.end_date for loc in self.locations)
        ):
            raise ValueError("Invalid location manifest.")
        return self

    @property
    def version(self) -> str:
        return f"sha256:{self.csv_sha256}"


class DatasetLoadError(Exception):
    """Startup failure with a safe public description; never includes raw records or paths."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.public_message = message


def load_manifest(path: Path = PROVENANCE_PATH) -> DatasetManifest:
    try:
        return DatasetManifest.model_validate_json(path.read_bytes())
    except OSError as exc:
        raise DatasetLoadError(
            "manifest_unavailable", "Dataset provenance is unavailable."
        ) from exc
    except ValidationError as exc:
        raise DatasetLoadError("manifest_invalid", "Dataset provenance is invalid.") from exc


def category_for_aqi(aqi: int) -> Category:
    """Validate stored categories against the rules used in the supplied A2 notebook."""
    for upper, category in zip((50, 100, 150, 200, 300, 500), CATEGORIES, strict=True):
        if aqi <= upper:
            return category
    raise ValueError("AQI is outside the recorded index scale.")


def column_metadata() -> list[ColumnInfo]:
    units = {column: unit for mean, peak, unit in POLLUTANTS.values() for column in (mean, peak)}
    return [
        ColumnInfo(
            name=column,
            dtype=(
                "date"
                if column == "DATE"
                else "float"
                if column in units
                else "integer"
                if column in {"DAILY_AQI", "HIGH_AQI_ALERT"}
                else "string"
            ),
            unit=units.get(column),
        )
        for column in COLUMNS
    ]


@dataclass(frozen=True)
class HistoricalRecord:
    date: date
    aqi: int
    category: Category
    high_aqi_alert: bool
    pollutants: tuple[tuple[str, float, float, str], ...]


@dataclass(frozen=True)
class SeasonalProfile:
    pollutants: tuple[tuple[str, float, float, str], ...]
    sample_count: int


def parse_record(row: dict[str, str]) -> HistoricalRecord:
    if None in row or any(value is None or not value.strip() for value in row.values()):
        raise ValueError("Missing or excess CSV fields.")
    day = date.fromisoformat(row["DATE"])
    if day.isoformat() != row["DATE"]:
        raise ValueError("Dates must use YYYY-MM-DD.")
    aqi = int(row["DAILY_AQI"])
    if not 0 <= aqi <= 500:
        raise ValueError("AQI outside the supported scale.")
    category = category_for_aqi(aqi)
    if row["AQI_CATEGORY"] != category:
        raise ValueError("Stored category does not match AQI.")
    if row["HIGH_AQI_ALERT"] not in {"0", "1"}:
        raise ValueError("Alert must be binary.")
    alert = row["HIGH_AQI_ALERT"] == "1"
    if alert != (aqi > 100):
        raise ValueError("Alert does not match AQI.")
    pollutants = []
    for key, (mean_column, max_column, unit) in POLLUTANTS.items():
        mean, peak = float(row[mean_column]), float(row[max_column])
        if not (math.isfinite(mean) and math.isfinite(peak) and 0 <= mean <= peak):
            raise ValueError("Pollutant values must be finite, nonnegative and mean <= maximum.")
        pollutants.append((key, mean, peak, unit))
    return HistoricalRecord(day, aqi, category, alert, tuple(pollutants))


@dataclass(frozen=True)
class HistoricalDataService:
    manifest: DatasetManifest
    records: Mapping[str, tuple[HistoricalRecord, ...]]

    @classmethod
    def load(cls, path: Path, manifest: DatasetManifest) -> "HistoricalDataService":
        try:
            content = path.read_bytes()
        except OSError as exc:
            raise DatasetLoadError("dataset_unavailable", "Historical CSV is unavailable.") from exc
        if hashlib.sha256(content).hexdigest() != manifest.csv_sha256:
            raise DatasetLoadError(
                "checksum_mismatch", "Historical CSV does not match the approved A2 checksum."
            )
        try:
            reader = csv.DictReader(
                io.StringIO(content.decode("utf-8-sig"), newline=""), strict=True
            )
            if tuple(reader.fieldnames or ()) != COLUMNS:
                raise ValueError("CSV header differs from the documented 15-column schema.")
            names = {loc.name: loc.id for loc in manifest.locations}
            grouped: dict[str, list[HistoricalRecord]] = defaultdict(list)
            keys: set[tuple[str, date]] = set()
            for row in reader:
                record = parse_record(row)
                location_id = names[row["STATE"]]
                key = (location_id, record.date)
                if key in keys:
                    raise ValueError("Duplicate state/date key.")
                keys.add(key)
                grouped[location_id].append(record)
            if len(keys) != manifest.expected_row_count:
                raise ValueError("Unexpected total row count.")
            indexed = {}
            for location in manifest.locations:
                records = tuple(sorted(grouped[location.id], key=lambda record: record.date))
                if (
                    len(records) != location.row_count
                    or records[0].date != location.start_date
                    or records[-1].date != location.end_date
                ):
                    raise ValueError("Location row count or date coverage differs from provenance.")
                indexed[location.id] = records
        except (UnicodeError, csv.Error, ValueError, KeyError, TypeError) as exc:
            raise DatasetLoadError(
                "dataset_invalid",
                "Historical CSV fails the documented schema, coverage or data-quality checks.",
            ) from exc
        return cls(manifest, MappingProxyType(indexed))

    @property
    def row_count(self) -> int:
        return sum(len(records) for records in self.records.values())

    def location_records(self, location_id: str) -> tuple[HistoricalRecord, ...]:
        records = self.records.get(location_id)
        if records is None:
            raise AppError(
                404,
                "location_not_found",
                "Unknown location. Use /api/v1/locations for supported IDs.",
            )
        return records

    def record_on(self, location_id: str, day: date) -> HistoricalRecord:
        """Exact historical lookup; never substitute the latest or a neighboring day."""
        records = self.location_records(location_id)
        if day < records[0].date or day > records[-1].date:
            raise AppError(
                422,
                "date_out_of_coverage",
                "Requested date must fall within location coverage.",
                [
                    ErrorDetail(
                        field="body.date",
                        message=f"Available dates: {records[0].date} through {records[-1].date}.",
                    )
                ],
            )
        for record in records:
            if record.date == day:
                return record
        raise AppError(
            404, "historical_record_not_found", "No historical record exists for this date."
        )

    def seasonal_profile(self, location_id: str, day: date) -> SeasonalProfile:
        """Average the same calendar day across available baseline years, without AQI targets."""
        matches = [
            record
            for record in self.location_records(location_id)
            if record.date.month == day.month and record.date.day == day.day
        ]
        if not matches and day.month == 2 and day.day == 29:
            matches = [
                record
                for record in self.location_records(location_id)
                if (record.date.month, record.date.day) in {(2, 28), (3, 1)}
            ]
        if not matches:
            raise AppError(
                404, "seasonal_profile_not_found", "No seasonal pollutant baseline is available."
            )
        pollutants = tuple(
            (
                key,
                math.fsum(record.pollutants[index][1] for record in matches) / len(matches),
                math.fsum(record.pollutants[index][2] for record in matches) / len(matches),
                unit,
            )
            for index, (key, _, _, unit) in enumerate(matches[0].pollutants)
        )
        return SeasonalProfile(pollutants=pollutants, sample_count=len(matches))

    def locations(self) -> list[Location]:
        return [
            Location(
                id=loc.id,
                name=loc.name,
                start_date=loc.start_date,
                end_date=loc.end_date,
                record_count=len(self.records[loc.id]),
            )
            for loc in self.manifest.locations
        ]

    def latest(self, location_id: str) -> DailyRecordResponse:
        record = self.location_records(location_id)[-1]
        return DailyRecordResponse(
            location_id=location_id,
            date=record.date,
            aqi=record.aqi,
            category=record.category,
            high_aqi_alert=record.high_aqi_alert,
            pollutants={
                key: PollutantReading(mean=mean, max=peak, unit=unit)
                for key, mean, peak, unit in record.pollutants
            },
            data_version=self.manifest.version,
        )

    def history(self, location_id: str, query: HistoryQuery) -> HistoryResponse:
        records = self.location_records(location_id)
        if query.start_date < records[0].date or query.end_date > records[-1].date:
            raise AppError(
                422,
                "date_out_of_coverage",
                "Requested dates must fall within location coverage.",
                [
                    ErrorDetail(
                        field="query",
                        message=f"Available dates: {records[0].date} through {records[-1].date}.",
                    )
                ],
            )
        selected = tuple(
            record for record in records if query.start_date <= record.date <= query.end_date
        )
        buckets: dict[date, list[HistoricalRecord]] = defaultdict(list)
        for record in selected:
            start = (
                record.date
                if query.granularity == "daily"
                else record.date.replace(day=1)
                if query.granularity == "monthly"
                else record.date.replace(month=1, day=1)
            )
            buckets[start].append(record)
        points = []
        for start, bucket in sorted(buckets.items()):
            end = (
                start
                if query.granularity == "daily"
                else start.replace(day=calendar.monthrange(start.year, start.month)[1])
                if query.granularity == "monthly"
                else start.replace(month=12, day=31)
            )
            values = [record.aqi for record in bucket]
            points.append(
                HistoryPoint(
                    period_start=max(start, query.start_date),
                    period_end=min(end, query.end_date),
                    mean_aqi=math.fsum(values) / len(values),
                    min_aqi=min(values),
                    max_aqi=max(values),
                    sample_count=len(values),
                )
            )
        values = [record.aqi for record in selected]
        return HistoryResponse(
            location_id=location_id,
            start_date=query.start_date,
            end_date=query.end_date,
            granularity=query.granularity,
            items=points,
            summary=HistorySummary(
                mean_aqi=math.fsum(values) / len(values) if values else None,
                min_aqi=min(values) if values else None,
                max_aqi=max(values) if values else None,
                high_aqi_days=sum(record.high_aqi_alert for record in selected),
                sample_count=len(selected),
            ),
            category_counts=category_counts(selected),
            data_version=self.manifest.version,
        )

    def quality(self) -> DataQuality:
        records = tuple(record for rows in self.records.values() for record in rows)
        return DataQuality(
            missing_cells=0,
            duplicate_state_date_keys=0,
            missing_dates_by_location={
                key: (rows[-1].date - rows[0].date).days + 1 - len(rows)
                for key, rows in self.records.items()
            },
            aqi_min=min(record.aqi for record in records),
            aqi_max=max(record.aqi for record in records),
            category_counts=category_counts(records),
        )


def category_counts(records: tuple[HistoricalRecord, ...]) -> dict[Category, int]:
    counts = Counter(record.category for record in records)
    return {category: counts[category] for category in CATEGORIES}

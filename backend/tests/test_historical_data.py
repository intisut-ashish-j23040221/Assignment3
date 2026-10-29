"""Dataset/service tests. Synthetic rows below exist only in temporary test fixtures."""

import csv
import hashlib
import io
import json
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest

from app.core.config import BACKEND_DIR
from app.schemas.air_quality import HistoryQuery
from app.services.historical_data import (
    COLUMNS,
    DatasetLoadError,
    HistoricalDataService,
    category_for_aqi,
    load_manifest,
    parse_record,
)

DATA_PATH = BACKEND_DIR / "assets/data/processed_daily_aqi_2021_2023.csv"
CSV_SHA256 = "d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24"


@pytest.fixture(scope="module")
def genuine_rows() -> list[dict[str, str]]:
    with DATA_PATH.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


@pytest.fixture(scope="module")
def service() -> HistoricalDataService:
    return HistoricalDataService.load(DATA_PATH, load_manifest())


def synthetic_row(day: str = "2021-01-01", aqi: int = 20) -> dict[str, str]:
    """SYNTHETIC TEST ONLY: deliberately simple values, never written to assets/data."""
    row = {column: "1.0" for column in COLUMNS}
    row.update(
        STATE="California",
        DATE=day,
        DAILY_AQI=str(aqi),
        AQI_CATEGORY=category_for_aqi(aqi),
        HIGH_AQI_ALERT=str(int(aqi > 100)),
    )
    return row


def fixture_manifest(tmp_path: Path, content: bytes, row_count: int = 1):
    """Checksum approval is injected only for explicitly marked synthetic unit fixtures."""
    raw = json.loads((BACKEND_DIR / "assets/data/provenance.json").read_text())
    raw["dataset_id"] = "SYNTHETIC-TEST-FIXTURE"
    raw["csv_sha256"] = hashlib.sha256(content).hexdigest()
    raw["expected_row_count"] = row_count
    raw["locations"] = [
        {
            "id": "california",
            "name": "California",
            "row_count": row_count,
            "start_date": "2021-01-01",
            "end_date": "2021-01-03" if row_count > 1 else "2021-01-01",
        }
    ]
    path = tmp_path / "synthetic-provenance.json"
    path.write_text(json.dumps(raw), encoding="utf-8")
    return load_manifest(path)


def write_synthetic(tmp_path: Path, rows: list[dict[str, str]]):
    buffer = io.StringIO(newline="")
    writer = csv.DictWriter(buffer, fieldnames=COLUMNS)
    writer.writeheader()
    writer.writerows(rows)
    content = buffer.getvalue().encode()
    path = tmp_path / "synthetic-test-only.csv"
    path.write_bytes(content)
    return path, fixture_manifest(tmp_path, content, len(rows))


def test_approved_checksum_columns_and_quality(
    service: HistoricalDataService, genuine_rows: list[dict[str, str]]
) -> None:
    assert hashlib.sha256(DATA_PATH.read_bytes()).hexdigest() == CSV_SHA256
    assert list(genuine_rows[0]) == list(COLUMNS)
    assert len(genuine_rows) == service.row_count == 4380
    assert len({(row["STATE"], row["DATE"]) for row in genuine_rows}) == 4380
    quality = service.quality()
    assert quality.missing_cells == quality.duplicate_state_date_keys == 0
    assert quality.missing_dates_by_location == {
        "california": 0,
        "illinois": 0,
        "new-york": 0,
        "texas": 0,
    }
    assert (quality.aqi_min, quality.aqi_max) == (21, 187)
    assert quality.category_counts == {
        "Good": 1629,
        "Moderate": 1968,
        "Unhealthy for Sensitive Groups": 531,
        "Unhealthy": 252,
        "Very Unhealthy": 0,
        "Hazardous": 0,
    }


def test_original_provenance() -> None:
    manifest = load_manifest()
    assert manifest.archive_path == (
        r"%USERPROFILE%\Downloads\Assignment-2-BoonPin_DataProcessing (4).zip"
    )
    assert manifest.archive_sha256 == (
        "0373f8823a207b7abe5063cea17ddd007558f61be6a57b0bfc25ac24ab570ba9"
    )
    assert manifest.archive_member.endswith("/processed_data/processed_daily_aqi_2021_2023.csv")
    assert manifest.csv_sha256 == CSV_SHA256
    assert manifest.limitations


@pytest.mark.parametrize(
    ("location_id", "aqi"),
    [("california", 90), ("illinois", 26), ("new-york", 38), ("texas", 56)],
)
def test_latest_genuine_boundaries(service: HistoricalDataService, location_id: str, aqi: int):
    result = service.latest(location_id)
    assert result.date == date(2023, 12, 31)
    assert result.aqi == aqi
    assert result.is_live is False
    assert len(service.location_records(location_id)) == 1095


def test_service_index_cannot_be_mutated(service: HistoricalDataService) -> None:
    with pytest.raises(TypeError):
        service.records["california"] = ()


@pytest.mark.parametrize("granularity", ["daily", "monthly", "yearly"])
@pytest.mark.parametrize(
    ("location_id", "name"),
    [
        ("california", "California"),
        ("illinois", "Illinois"),
        ("new-york", "New York"),
        ("texas", "Texas"),
    ],
)
def test_full_coverage_independent_daily_calculations(
    service: HistoricalDataService,
    genuine_rows: list[dict[str, str]],
    granularity: str,
    location_id: str,
    name: str,
) -> None:
    rows = [row for row in genuine_rows if row["STATE"] == name]
    expected_mean = sum(Decimal(row["DAILY_AQI"]) for row in rows) / Decimal(len(rows))
    result = service.history(
        location_id,
        HistoryQuery(
            start_date=date(2021, 1, 1),
            end_date=date(2023, 12, 31),
            granularity=granularity,
        ),
    )
    assert result.summary.mean_aqi == pytest.approx(float(expected_mean))
    assert result.summary.sample_count == 1095
    assert sum(point.sample_count for point in result.items) == 1095
    assert len(result.items) == {"daily": 1095, "monthly": 36, "yearly": 3}[granularity]
    assert result.summary.min_aqi == min(int(row["DAILY_AQI"]) for row in rows)
    assert result.summary.max_aqi == max(int(row["DAILY_AQI"]) for row in rows)
    assert result.summary.high_aqi_days == sum(int(row["HIGH_AQI_ALERT"]) for row in rows)
    assert sum(result.category_counts.values()) == 1095
    if granularity == "daily":
        assert [point.mean_aqi for point in result.items] == [
            float(row["DAILY_AQI"]) for row in rows
        ]


def test_partial_months_and_years_use_daily_weights(
    service: HistoricalDataService, genuine_rows: list[dict[str, str]]
) -> None:
    # Two days in December and one day in January: unequal bucket sizes detect mean-of-means bugs.
    start, end = date(2021, 12, 30), date(2022, 1, 1)
    rows = [
        row
        for row in genuine_rows
        if row["STATE"] == "California" and start.isoformat() <= row["DATE"] <= end.isoformat()
    ]
    for granularity in ["monthly", "yearly"]:
        result = service.history(
            "california",
            HistoryQuery(
                start_date=start,
                end_date=end,
                granularity=granularity,
            ),
        )
        assert [point.sample_count for point in result.items] == [2, 1]
        assert [(point.period_start, point.period_end) for point in result.items] == [
            (start, date(2021, 12, 31)),
            (date(2022, 1, 1), end),
        ]
        assert result.summary.mean_aqi == pytest.approx(
            float(sum(Decimal(row["DAILY_AQI"]) for row in rows) / Decimal(3))
        )
        assert result.items[0].mean_aqi == pytest.approx(
            float((Decimal(rows[0]["DAILY_AQI"]) + Decimal(rows[1]["DAILY_AQI"])) / 2)
        )


def test_empty_gap_does_not_fabricate_zero_rows(tmp_path: Path) -> None:
    path, manifest = write_synthetic(
        tmp_path,
        [
            synthetic_row("2021-01-01", 20),
            synthetic_row("2021-01-03", 40),
        ],
    )
    service = HistoricalDataService.load(path, manifest)
    result = service.history(
        "california",
        HistoryQuery(
            start_date=date(2021, 1, 2),
            end_date=date(2021, 1, 2),
        ),
    )
    assert result.items == []
    assert result.summary.model_dump() == {
        "mean_aqi": None,
        "min_aqi": None,
        "max_aqi": None,
        "high_aqi_days": 0,
        "sample_count": 0,
    }
    assert sum(result.category_counts.values()) == 0
    assert service.quality().missing_dates_by_location == {"california": 1}


def test_missing_and_checksum_mismatch(tmp_path: Path) -> None:
    with pytest.raises(DatasetLoadError, match="unavailable"):
        HistoricalDataService.load(tmp_path / "absent.csv", load_manifest())
    path = tmp_path / "changed.csv"
    path.write_text("not the approved dataset")
    with pytest.raises(DatasetLoadError) as error:
        HistoricalDataService.load(path, load_manifest())
    assert error.value.code == "checksum_mismatch"


@pytest.mark.parametrize(
    ("column", "value"),
    [
        ("DATE", "20210101"),
        ("DATE", "2021-02-29"),
        ("DATE", ""),
        ("DAILY_AQI", "-1"),
        ("DAILY_AQI", "501"),
        ("DAILY_AQI", "20.5"),
        ("AQI_CATEGORY", "Hazardous"),
        ("HIGH_AQI_ALERT", "2"),
        ("HIGH_AQI_ALERT", "1"),
        ("PM25_CONC_UGM3", "-1"),
        ("PM25_CONC_UGM3", "NaN"),
        ("PM25_CONC_UGM3", "inf"),
        ("PM25_CONC_UGM3", "bad"),
        ("PM25_CONC_UGM3", "2"),
        ("PM25_MAX_UGM3", ""),
        ("STATE", ""),
    ],
)
def test_invalid_cells_rejected(column: str, value: str, tmp_path: Path) -> None:
    row = synthetic_row()
    row[column] = value
    path, manifest = write_synthetic(tmp_path, [row])
    with pytest.raises(DatasetLoadError) as error:
        HistoricalDataService.load(path, manifest)
    assert error.value.code == "dataset_invalid"


@pytest.mark.parametrize(
    "case", ["header", "extra_cell", "unknown_state", "count", "duplicate", "coverage", "encoding"]
)
def test_structural_quality_failures(case: str, tmp_path: Path) -> None:
    rows = [synthetic_row()]
    if case == "unknown_state":
        rows[0]["STATE"] = "Unsupported"
    if case == "duplicate":
        rows.append(synthetic_row())
    path, manifest = write_synthetic(tmp_path, rows)
    content = path.read_bytes()
    if case == "header":
        content = content.replace(b"STATE", b"OTHER", 1)
    elif case == "extra_cell":
        content = content.rstrip() + b",extra\r\n"
    elif case == "count":
        content = content.splitlines(keepends=True)[0]
    elif case == "coverage":
        content = content.replace(b"2021-01-01", b"2021-01-02")
    elif case == "encoding":
        content = b"\xff"
    path.write_bytes(content)
    manifest = manifest.model_copy(update={"csv_sha256": hashlib.sha256(content).hexdigest()})
    with pytest.raises(DatasetLoadError) as error:
        HistoricalDataService.load(path, manifest)
    assert error.value.code == "dataset_invalid"


def test_manifest_missing_invalid_and_inconsistent(tmp_path: Path) -> None:
    path = tmp_path / "manifest.json"
    with pytest.raises(DatasetLoadError) as error:
        load_manifest(path)
    assert error.value.code == "manifest_unavailable"
    path.write_text("not JSON")
    with pytest.raises(DatasetLoadError) as error:
        load_manifest(path)
    assert error.value.code == "manifest_invalid"
    raw = json.loads((BACKEND_DIR / "assets/data/provenance.json").read_text())
    raw["expected_row_count"] = 1
    path.write_text(json.dumps(raw))
    with pytest.raises(DatasetLoadError) as error:
        load_manifest(path)
    assert error.value.code == "manifest_invalid"


@pytest.mark.parametrize(
    ("aqi", "expected"),
    [
        (0, "Good"),
        (50, "Good"),
        (51, "Moderate"),
        (100, "Moderate"),
        (101, "Unhealthy for Sensitive Groups"),
        (150, "Unhealthy for Sensitive Groups"),
        (151, "Unhealthy"),
        (200, "Unhealthy"),
        (201, "Very Unhealthy"),
        (300, "Very Unhealthy"),
        (301, "Hazardous"),
        (500, "Hazardous"),
    ],
)
def test_project_category_boundaries(aqi: int, expected: str) -> None:
    assert category_for_aqi(aqi) == expected


def test_source_sentinel_and_unexpected_fields_rejected() -> None:
    row = synthetic_row()
    row[None] = ["extra"]
    with pytest.raises(ValueError):
        parse_record(row)
    with pytest.raises(ValueError):
        category_for_aqi(501)

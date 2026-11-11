"""HTTP contracts use the genuine packaged CSV; no production test data are injected."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

HISTORY = "/api/v1/air-quality/california/history"


def test_metadata_is_honest_and_does_not_expose_local_paths(client: TestClient) -> None:
    response = client.get("/api/v1/metadata")
    assert response.status_code == 200
    body = response.json()
    assert body["dataset"]["status"] == "ready"
    assert body["dataset"]["verified_row_count"] == 7844
    assert body["dataset"]["version"].startswith("sha256:ce2791")
    assert body["dataset"]["end_date"] == "2026-05-31"
    assert body["dataset"]["source"]["source_file"] == "processed_latest_2021-2026.csv"
    assert body["dataset"]["source"]["source_sha256"].startswith("d908d6")
    assert len(body["columns"]) == 15
    assert body["pollutant_units"] == {
        "pm25": "ug/m3",
        "pm10": "ug/m3",
        "no2": "ppb",
        "o3": "ppm",
        "so2": "ppb",
    }
    assert body["capabilities"]["historical_data"] is True
    assert body["capabilities"]["user_supplied_aqi_guidance"] is True
    assert all(
        value is False
        for key, value in body["capabilities"].items()
        if key not in {"historical_data", "user_supplied_aqi_guidance"}
    )
    assert body["models"] == {
        "status": "not_configured",
        "bundle_version": None,
        "aqi_model_version": None,
        "vulnerability_model_version": None,
        "persona_model_version": None,
        "evaluation_metrics": None,
    }
    assert body["limitations"] and body["warnings"] == []
    assert "C:\\" not in response.text


def test_location_contract(client: TestClient) -> None:
    response = client.get("/api/v1/locations")
    assert response.status_code == 200
    rows = response.json()["items"]
    assert [row["id"] for row in rows] == ["california", "illinois", "new-york", "texas"]
    assert [row["record_count"] for row in rows] == [1977, 1946, 1977, 1944]
    assert all(row["start_date"] == "2021-01-01" for row in rows)
    assert [row["end_date"] for row in rows] == [
        "2026-05-31",
        "2026-04-30",
        "2026-05-31",
        "2026-04-30",
    ]


def test_latest_actual_record_units_and_provenance(client: TestClient) -> None:
    response = client.get("/api/v1/air-quality/california/latest")
    assert response.status_code == 200
    body = response.json()
    assert body["date"] == "2026-05-31"
    assert body["aqi"] == 80 and body["category"] == "Moderate"
    assert body["high_aqi_alert"] is False
    assert body["is_live"] is False and body["data_kind"] == "processed_historical"
    assert body["pollutants"]["pm25"] == {"mean": 5.4, "max": 5.4, "unit": "ug/m3"}
    assert body["pollutants"]["o3"]["max"] == 0.064
    assert body["data_version"].startswith("sha256:")
    assert "co" not in body["pollutants"]


def test_timeline_actual_rows_do_not_require_a_model(client: TestClient) -> None:
    response = client.get(
        "/api/v1/air-quality/california/records",
        params={"start_date": "2021-01-01", "end_date": "2021-01-02"},
    )
    assert response.status_code == 200
    rows = response.json()["items"]
    assert len(rows) == 2 and rows[0]["aqi"] == 62
    assert all(row["data_kind"] == "observed" for row in rows)
    assert all(row["model_version"] is None for row in rows)


def test_timeline_reports_missing_projection_model_without_hiding_actual_rows(
    client: TestClient,
) -> None:
    response = client.get(
        "/api/v1/air-quality/california/records",
        params={"start_date": "2026-05-31", "end_date": "2026-06-01"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["projection_status"] == "unavailable"
    assert len(body["items"]) == 1
    assert body["items"][0]["date"] == "2026-05-31"
    assert body["items"][0]["data_kind"] == "observed"
    assert body["warnings"] == [
        "The A2 model provider is not ready; projected rows were not generated."
    ]


@pytest.mark.parametrize("day,expected", [("2021-01-01", 62), ("2023-12-31", 90)])
def test_inclusive_boundary_dates(client: TestClient, day: str, expected: int) -> None:
    response = client.get(HISTORY, params={"start_date": day, "end_date": day})
    assert response.status_code == 200
    body = response.json()
    assert body["granularity"] == "daily"
    assert body["items"] == [
        {
            "period_start": day,
            "period_end": day,
            "mean_aqi": float(expected),
            "min_aqi": expected,
            "max_aqi": expected,
            "sample_count": 1,
        }
    ]
    assert body["summary"]["sample_count"] == 1
    assert body["summary"]["mean_aqi"] == expected
    assert sum(body["category_counts"].values()) == 1


@pytest.mark.parametrize(
    ("params", "code", "message"),
    [
        ({}, "validation_error", "required"),
        ({"start_date": "2021-01-01"}, "validation_error", "required"),
        ({"start_date": "2021-02-29", "end_date": "2021-03-01"}, "validation_error", "YYYY-MM-DD"),
        ({"start_date": "20210101", "end_date": "2021-01-02"}, "validation_error", "YYYY-MM-DD"),
        (
            {"start_date": "2021-01-01T00:00:00", "end_date": "2021-01-02"},
            "validation_error",
            "YYYY-MM-DD",
        ),
        (
            {"start_date": "2021-01-03", "end_date": "2021-01-02"},
            "validation_error",
            "must not be after",
        ),
        (
            {"start_date": "2020-12-31", "end_date": "2021-01-01"},
            "date_out_of_coverage",
            "coverage",
        ),
        (
            {"start_date": "2026-05-31", "end_date": "2026-06-01"},
            "date_out_of_coverage",
            "coverage",
        ),
        (
            {"start_date": "2021-01-01", "end_date": "2021-01-02", "granularity": "hourly"},
            "validation_error",
            "documented",
        ),
        (
            {"start_date": "2021-01-01", "end_date": "2021-01-02", "extra": "value"},
            "validation_error",
            "not allowed",
        ),
    ],
)
def test_invalid_queries(client: TestClient, params: dict, code: str, message: str) -> None:
    response = client.get(HISTORY, params=params)
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == code
    assert error["request_id"] == response.headers["x-request-id"]
    assert message in response.text


@pytest.mark.parametrize("suffix", ["latest", "history?start_date=2021-01-01&end_date=2021-01-02"])
def test_unknown_locations_are_404(client: TestClient, suffix: str) -> None:
    response = client.get(f"/api/v1/air-quality/kuala-lumpur/{suffix}")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "location_not_found"


def test_calendar_february_and_single_partial_year(client: TestClient) -> None:
    for granularity in ["monthly", "yearly"]:
        response = client.get(
            HISTORY,
            params={
                "start_date": "2021-02-01",
                "end_date": "2021-02-28",
                "granularity": granularity,
            },
        )
        assert response.status_code == 200
        point = response.json()["items"][0]
        assert (point["period_start"], point["period_end"], point["sample_count"]) == (
            "2021-02-01",
            "2021-02-28",
            28,
        )


@pytest.mark.parametrize("kind", ["missing", "corrupt"])
def test_unavailable_csv_does_not_substitute_data(kind: str, tmp_path: Path) -> None:
    path = tmp_path / "missing.csv"
    if kind == "corrupt":
        path.write_text("SYNTHETIC CORRUPT TEST ONLY")
    app = create_app(Settings(_env_file=None, data_path=path))
    with TestClient(app) as client:
        assert client.get("/health/live").status_code == 200
        assert client.get("/health/ready").status_code == 503
        for url in [
            "/api/v1/locations",
            "/api/v1/air-quality/california/latest",
            HISTORY + "?start_date=2021-01-01&end_date=2021-01-02",
        ]:
            response = client.get(url, headers={"Origin": "http://localhost:5173"})
            assert response.status_code == 503
            assert response.json()["error"]["code"] == "data_unavailable"
            assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
            assert str(tmp_path) not in response.text
        metadata = client.get("/api/v1/metadata").json()
        assert metadata["dataset"]["status"] == "unavailable"
        assert metadata["dataset"]["verified_row_count"] is None
        assert metadata["quality"] is None
        assert metadata["warnings"] and not metadata["capabilities"]["historical_data"]


def test_missing_manifest_has_no_unverified_metadata(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import app.main as main
    from app.services.historical_data import load_manifest

    monkeypatch.setattr(main, "load_manifest", lambda: load_manifest(tmp_path / "missing.json"))
    with TestClient(create_app(Settings(_env_file=None))) as client:
        assert client.get("/api/v1/metadata").status_code == 503
        assert client.get("/api/v1/locations").status_code == 503


def test_openapi_documents_all_four_data_endpoints(client: TestClient) -> None:
    schema = client.get("/openapi.json").json()
    expected = {
        "/api/v1/metadata",
        "/api/v1/locations",
        "/api/v1/air-quality/{location_id}/latest",
        "/api/v1/air-quality/{location_id}/history",
        "/api/v1/air-quality/{location_id}/records",
    }
    assert set(schema["paths"]) == expected | {
        "/health/live",
        "/health/ready",
        "/api/v1/predictions/aqi",
        "/api/v1/advisories",
        "/api/v1/advisories/exposure",
    }
    for path in expected:
        operation = schema["paths"][path]["get"]
        assert "application/json" in operation["responses"]["200"]["content"]
        assert "503" in operation["responses"]
    history = schema["paths"]["/api/v1/air-quality/{location_id}/history"]["get"]
    params = {param["name"]: param for param in history["parameters"]}
    assert params["start_date"]["required"] is True
    assert params["end_date"]["required"] is True
    assert params["granularity"]["schema"]["enum"] == ["daily", "monthly", "yearly"]
    assert all(set(schema["paths"][path]) == {"get"} for path in expected)

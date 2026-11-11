"""HTTP bridge contracts; successful results are explicitly test-only synthetic output."""

import csv
import json
from collections.abc import Iterator
from dataclasses import replace
from datetime import date, timedelta
from pathlib import Path
from types import MappingProxyType

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.api.dependencies import get_historical_data, get_model_binding
from app.core.config import BACKEND_DIR, Settings
from app.inference.contracts import EnvironmentInput, ModelUnavailableError, ProviderError
from app.inference.lifecycle import initialize_provider
from app.main import create_app
from app.schemas.prediction import AQIEstimate
from app.services.historical_data import HistoricalDataService
from tests.provider_fakes import RecordingProvider, profile_payload

AQI = "/api/v1/predictions/aqi"
ADVISORIES = "/api/v1/advisories"
EXPOSURE_ADVISORIES = "/api/v1/advisories/exposure"
BASE = {"location_id": "california", "date": "2021-01-01"}
BOOLEAN_FIELDS = [key for key in profile_payload() if key != "age_years"]


@pytest.fixture
def provider() -> RecordingProvider:
    return RecordingProvider()


@pytest.fixture
def bridge_app(provider: RecordingProvider) -> FastAPI:
    return create_app(Settings(_env_file=None, environment="test"), model_provider=provider)


@pytest.fixture
def bridge(bridge_app: FastAPI) -> Iterator[TestClient]:
    with TestClient(bridge_app) as client:
        yield client


def body_for(path: str) -> dict:
    return {**BASE, **({"profile": profile_payload()} if path == ADVISORIES else {})}


@pytest.mark.parametrize("path", [AQI, ADVISORIES])
def test_default_provider_returns_503_without_predictions(client: TestClient, path: str) -> None:
    response = client.post(path, json=body_for(path))
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "model_unavailable"
    assert response.json()["error"]["request_id"] == response.headers["x-request-id"]
    assert response.headers["cache-control"] == "no-store"
    assert "estimated_aqi" not in response.text
    assert "recommendations" not in response.text


@pytest.mark.parametrize(
    ("location_id", "state"),
    [
        ("california", "California"),
        ("illinois", "Illinois"),
        ("new-york", "New York"),
        ("texas", "Texas"),
    ],
)
@pytest.mark.parametrize("day", ["2021-01-01", "2023-12-31"])
@pytest.mark.parametrize("path", [AQI, ADVISORIES])
def test_mapping_uses_genuine_historical_features(
    bridge: TestClient,
    provider: RecordingProvider,
    location_id: str,
    state: str,
    day: str,
    path: str,
) -> None:
    payload = {**body_for(path), "location_id": location_id, "date": day}
    response = bridge.post(path, json=payload)
    assert response.status_code == 200
    result = response.json()
    assert result["location_id"] == location_id and result["date"] == day
    assert result["is_live"] is False
    assert result["data_kind"] == "processed_historical"
    assert result["data_version"].startswith("sha256:ce2791")
    assert result["estimated_aqi"] == 12.5  # Synthetic test output, not a production prediction.
    assert result["warnings"] and response.headers["cache-control"] == "no-store"

    _, environment, profile = provider.calls[-1]
    with (BACKEND_DIR / "assets/data/processed_daily_aqi_2021_2026.csv").open(
        encoding="utf-8-sig", newline=""
    ) as stream:
        row = next(
            row for row in csv.DictReader(stream) if row["STATE"] == state and row["DATE"] == day
        )
    features = environment.model_dump()
    assert features.pop("location_id") == location_id
    assert features.pop("state") == state
    assert features.pop("date").isoformat() == day
    assert set(features) == {column for column in row if "_CONC_" in column or "_MAX_" in column}
    assert all(features[column] == float(row[column]) for column in features)
    assert {"DAILY_AQI", "AQI_CATEGORY", "HIGH_AQI_ALERT", "reference_aqi"}.isdisjoint(features)
    if path == AQI:
        assert profile is None
        assert result["reference_aqi"] == int(row["DAILY_AQI"])
        assert result["model_version"] == "test-aqi-v1"
        assert result["prediction_kind"] == "historical_same_day_estimate"
    else:
        assert profile is None  # Profiles stay downstream; the ML provider never receives them.
        assert "profile" not in result
        assert "reference_aqi" not in result
        assert "health_vulnerability" not in result and "exposure_group" not in result
        assert result["guidance_kind"] == "rule_based_airnow"
        assert result["prediction_kind"] == "historical_advisory_scenario"
        assert result["model_version"] == "test-aqi-v1"


@pytest.mark.parametrize("field", ["age_years", *BOOLEAN_FIELDS])
def test_each_profile_field_is_required(client: TestClient, field: str) -> None:
    profile = profile_payload()
    del profile[field]
    response = client.post(ADVISORIES, json={**BASE, "profile": profile})
    assert response.status_code == 422
    assert any(detail["field"].endswith(field) for detail in response.json()["error"]["details"])
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("age", [17, 86, -1, 0, 18.5, "42", True, None])
def test_invalid_ages(client: TestClient, age: object) -> None:
    response = client.post(ADVISORIES, json={**BASE, "profile": profile_payload(age_years=age)})
    assert response.status_code == 422


@pytest.mark.parametrize("age", [18, 85])
def test_age_boundaries(bridge: TestClient, provider: RecordingProvider, age: int) -> None:
    assert (
        bridge.post(
            ADVISORIES, json={**BASE, "profile": profile_payload(age_years=age)}
        ).status_code
        == 200
    )
    assert provider.calls[-1][2] is None


@pytest.mark.parametrize("field", BOOLEAN_FIELDS)
@pytest.mark.parametrize("value", ["true", 1, None])
def test_booleans_do_not_coerce(client: TestClient, field: str, value: object) -> None:
    response = client.post(ADVISORIES, json={**BASE, "profile": profile_payload(**{field: value})})
    assert response.status_code == 422


@pytest.mark.parametrize("path", [AQI, ADVISORIES])
@pytest.mark.parametrize("field", ["location_id", "date"])
def test_required_selection(client: TestClient, path: str, field: str) -> None:
    payload = body_for(path)
    del payload[field]
    assert client.post(path, json=payload).status_code == 422


def test_profile_required_and_no_extra_profile_fields(client: TestClient) -> None:
    assert client.post(ADVISORIES, json=BASE).status_code == 422
    response = client.post(
        ADVISORIES, json={**BASE, "profile": profile_payload(planned_activity="unsupported")}
    )
    assert response.status_code == 422


def test_exposure_advisory_uses_user_aqi_without_model_provider(client: TestClient) -> None:
    response = client.post(
        EXPOSURE_ADVISORIES,
        json={
            "location_id": "california",
            "daily_aqi_exposure": 118,
            "profile": profile_payload(),
        },
    )

    assert response.status_code == 200
    result = response.json()
    assert result["prediction_kind"] == "user_supplied_aqi_scenario"
    assert result["exposure_aqi"] == 118
    assert result["aqi_category"] == "Unhealthy for Sensitive Groups"
    assert result["sensitivity_guidance"] == "sensitive_groups"
    assert result["recommendations"]
    assert result["warnings"]
    assert result["model_assessment"] is None
    assert "profile" not in result
    assert response.headers["cache-control"] == "no-store"


def test_exposure_scenario_can_explicitly_run_models_1_and_3(
    bridge: TestClient, provider: RecordingProvider
) -> None:
    response = bridge.post(
        EXPOSURE_ADVISORIES,
        json={
            "location_id": "california",
            "daily_aqi_exposure": 118,
            "profile": profile_payload(),
            "include_model_assessment": True,
        },
    )

    assert response.status_code == 200
    result = response.json()
    assert result["model_assessment"]["health_vulnerability"]["probability"] == 0.25
    assert result["model_assessment"]["exposure_persona"]["interaction_index"] == 29.5
    assert result["model_assessment"]["exposure_persona"]["assignment_method"] == (
        "nearest_cluster_centroid"
    )
    assert provider.assessment_calls[-1][1] == 118
    assert provider.calls == []
    assert "Model 2 is not used" in result["warnings"][-1]


def test_exposure_guidance_capability_is_available_without_model(client: TestClient) -> None:
    response = client.get("/api/v1/metadata")

    assert response.status_code == 200
    capabilities = response.json()["capabilities"]
    assert capabilities["user_supplied_aqi_guidance"] is True
    assert capabilities["personalized_advisories"] is False


@pytest.mark.parametrize(
    "overrides",
    [
        {"daily_aqi_exposure": -1},
        {"daily_aqi_exposure": 501},
        {"daily_aqi_exposure": "118"},
        {"location_id": "unknown"},
        {"profile": profile_payload(bmi=24.5)},
    ],
)
def test_invalid_exposure_advisory_requests(client: TestClient, overrides: dict) -> None:
    payload = {
        "location_id": "california",
        "daily_aqi_exposure": 75,
        "profile": profile_payload(),
        **overrides,
    }
    assert client.post(EXPOSURE_ADVISORIES, json=payload).status_code == 422


@pytest.mark.parametrize(
    "field", ["reference_aqi", "DAILY_AQI", "AQI_CATEGORY", "HIGH_AQI_ALERT", "pollutants"]
)
def test_targets_or_manual_features_cannot_be_injected(client: TestClient, field: str) -> None:
    response = client.post(AQI, json={**BASE, field: "PRIVATE-PROFILE-SENTINEL"})
    assert response.status_code == 422
    assert "PRIVATE-PROFILE-SENTINEL" not in response.text


@pytest.mark.parametrize(
    "value", ["20210101", "2021-02-29", "2021-01-01T00:00:00", 1609459200, None]
)
def test_strict_body_dates(client: TestClient, value: object) -> None:
    response = client.post(AQI, json={**BASE, "date": value})
    assert response.status_code == 422
    assert "YYYY-MM-DD" in response.text


@pytest.mark.parametrize(
    ("overrides", "status", "code"),
    [
        ({"location_id": "kuala-lumpur"}, 404, "location_not_found"),
        ({"date": "2020-12-31"}, 422, "date_out_of_coverage"),
        ({"date": "2026-06-15"}, 422, "date_out_of_coverage"),
        ({"date": (date.today() + timedelta(days=2)).isoformat()}, 422, "date_out_of_coverage"),
        ({"location_id": 1}, 422, "validation_error"),
        ({"location_id": ""}, 422, "validation_error"),
    ],
)
def test_selection_errors_before_missing_model(
    client: TestClient, overrides: dict, status: int, code: str
) -> None:
    response = client.post(AQI, json={**BASE, **overrides})
    assert response.status_code == status
    assert response.json()["error"]["code"] == code


def test_today_and_tomorrow_use_seasonal_profiles(
    bridge: TestClient, provider: RecordingProvider
) -> None:
    for day in (date.today(), date.today() + timedelta(days=1)):
        response = bridge.post(AQI, json={**BASE, "date": day.isoformat()})
        assert response.status_code == 200
        body = response.json()
        assert body["data_kind"] == "seasonal_projection"
        assert body["prediction_kind"] == "seasonal_climatology_estimate"
        assert body["reference_aqi"] is None
        assert body["baseline_sample_count"] == 5
        assert set(body["pollutants"]) == {"pm25", "pm10", "no2", "o3", "so2"}
        assert any(
            "not a live observation or a validated forecast" in item for item in body["warnings"]
        )
        features = provider.calls[-1][1]
        assert features.date == day
        assert "DAILY_AQI" not in features.model_dump()


def test_timeline_contains_observed_and_projected_rows(
    bridge: TestClient, provider: RecordingProvider
) -> None:
    response = bridge.get(
        "/api/v1/air-quality/california/records",
        params={"start_date": "2026-05-30", "end_date": "2026-06-02"},
    )
    assert response.status_code == 200, response.text
    items = response.json()["items"]
    assert response.json()["projection_status"] == "ready"
    assert [item["date"] for item in items] == [
        "2026-05-30",
        "2026-05-31",
        "2026-06-01",
        "2026-06-02",
    ]
    assert [item["data_kind"] for item in items] == [
        "observed",
        "observed",
        "seasonal_projection",
        "seasonal_projection",
    ]
    assert items[0]["reference_aqi"] is None
    assert items[2]["aqi"] == 12.5
    assert items[2]["baseline_sample_count"] == 5
    assert len(provider.calls) == 2
    assert all(call[1].date.year == 2026 for call in provider.calls)


def test_leap_day_is_read_from_latest_actual_dataset(
    bridge: TestClient, provider: RecordingProvider
) -> None:
    response = bridge.post(AQI, json={**BASE, "date": "2024-02-29"})
    assert response.status_code == 200
    assert response.json()["data_kind"] == "processed_historical"
    assert response.json()["baseline_sample_count"] == 1
    assert provider.calls[-1][1].date.isoformat() == "2024-02-29"


@pytest.mark.parametrize("day", [date.today(), date.today() + timedelta(days=1)])
def test_seasonal_advisory_runs_all_models_with_the_predicted_aqi(
    bridge: TestClient, provider: RecordingProvider, day: date
) -> None:
    response = bridge.post(
        ADVISORIES,
        json={**BASE, "date": day.isoformat(), "profile": profile_payload()},
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["date"] == day.isoformat()
    assert result["data_kind"] == "seasonal_projection"
    assert result["prediction_kind"] == "seasonal_projection_advisory"
    assert "reference_aqi" not in result
    assert set(result["pollutants"]) == {"pm25", "pm10", "no2", "o3", "so2"}
    assert provider.calls[-1][1].date == day
    assert provider.assessment_calls[-1][1] == result["estimated_aqi"]


@pytest.mark.parametrize("path", [AQI, ADVISORIES])
def test_malformed_json_and_content_type(client: TestClient, path: str) -> None:
    malformed = client.post(
        path,
        content='{"private":PRIVATE-PROFILE-SENTINEL',
        headers={
            "Content-Type": "application/json",
        },
    )
    assert malformed.status_code == 422
    assert "PRIVATE-PROFILE-SENTINEL" not in malformed.text
    wrong_type = client.post(
        path, content=json.dumps(body_for(path)), headers={"Content-Type": "text/plain"}
    )
    assert wrong_type.status_code == 415
    assert wrong_type.headers["cache-control"] == "no-store"
    assert client.get(path).status_code == 405


@pytest.mark.parametrize("payload", [None, [], "text", 4, True])
def test_non_object_bodies(client: TestClient, payload: object) -> None:
    response = client.post(
        AQI, content=json.dumps(payload), headers={"Content-Type": "application/json"}
    )
    assert response.status_code == 422


def test_missing_data_prevents_provider_execution(
    tmp_path: Path, provider: RecordingProvider
) -> None:
    with TestClient(
        create_app(
            Settings(_env_file=None, data_path=tmp_path / "missing.csv"), model_provider=provider
        )
    ) as client:
        response = client.post(ADVISORIES, json=body_for(ADVISORIES))
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "data_unavailable"
        assert provider.calls == []


def test_exact_missing_day_does_not_fall_back(
    bridge: TestClient, bridge_app: FastAPI, provider: RecordingProvider
) -> None:
    data = bridge_app.state.historical_data
    rows = data.records["california"]
    sparse = HistoricalDataService(
        data.manifest, MappingProxyType({**data.records, "california": rows[:1] + rows[2:]})
    )
    bridge_app.dependency_overrides[get_historical_data] = lambda: sparse
    response = bridge.post(AQI, json={**BASE, "date": "2021-01-02"})
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "historical_record_not_found"
    assert provider.calls == []


def test_reference_target_changes_cannot_change_provider_features(
    bridge: TestClient, bridge_app: FastAPI, provider: RecordingProvider
) -> None:
    first = bridge.post(AQI, json=BASE).json()
    first_features = provider.calls[-1][1]
    data = bridge_app.state.historical_data
    rows = data.records["california"]
    # TEST ONLY: change target-related fields in a copied record; never modify the approved CSV.
    altered = replace(rows[0], aqi=99, category="Unhealthy", high_aqi_alert=True)
    isolated = HistoricalDataService(
        data.manifest, MappingProxyType({**data.records, "california": (altered,) + rows[1:]})
    )
    bridge_app.dependency_overrides[get_historical_data] = lambda: isolated
    second = bridge.post(AQI, json=BASE).json()
    assert first["reference_aqi"] == 62 and second["reference_aqi"] == 99
    assert first_features == provider.calls[-1][1]
    assert first["estimated_aqi"] == second["estimated_aqi"]


@pytest.mark.parametrize("path", [AQI, ADVISORIES])
@pytest.mark.parametrize(
    ("exception", "status", "code"),
    [
        (ModelUnavailableError("PRIVATE-PROFILE-SENTINEL"), 503, "model_unavailable"),
        (ProviderError("PRIVATE-PROFILE-SENTINEL"), 500, "prediction_failed"),
        (RuntimeError("PRIVATE-PROFILE-SENTINEL"), 500, "prediction_failed"),
    ],
)
def test_provider_exceptions_are_private(
    bridge: TestClient,
    provider: RecordingProvider,
    path: str,
    exception: Exception,
    status: int,
    code: str,
    caplog: pytest.LogCaptureFixture,
) -> None:
    provider.error = exception
    response = bridge.post(path, json=body_for(path), headers={"Origin": "http://localhost:5173"})
    assert response.status_code == status
    assert response.json()["error"]["code"] == code
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "PRIVATE-PROFILE-SENTINEL" not in response.text + caplog.text


@pytest.mark.parametrize("value", [-1, 501, float("nan"), float("inf"), True, "12", None])
def test_invalid_aqi_output(bridge: TestClient, provider: RecordingProvider, value: object) -> None:
    provider.aqi_output = {"estimated_aqi": value, "model_version": "test-aqi-v1"}
    response = bridge.post(AQI, json=BASE)
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "invalid_model_output"


@pytest.mark.parametrize(
    "value",
    [
        {},
        {"estimated_aqi": 1, "model_version": "other"},
        {
            "estimated_aqi": 1,
            "model_version": "test-aqi-v1",
            "reference_aqi": 62,
        },
    ],
)
def test_invalid_aqi_shape_or_version(
    bridge: TestClient, provider: RecordingProvider, value: object
) -> None:
    provider.aqi_output = value
    assert bridge.post(AQI, json=BASE).json()["error"]["code"] == "invalid_model_output"


@pytest.mark.parametrize("probability", [-0.1, 1.1, float("nan"), True, "0.2", None])
def test_invalid_vulnerability_output(bridge, provider, probability):
    # A model cannot smuggle a probability into the new AQI-only provider contract.
    provider.aqi_output = {
        "estimated_aqi": 12.5,
        "model_version": "test-aqi-v1",
        "health_vulnerability": {"probability": probability},
    }
    response = bridge.post(ADVISORIES, json=body_for(ADVISORIES))
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "invalid_model_output"


@pytest.mark.parametrize(
    "assessment",
    [
        {
            "health_vulnerability": {
                "probability": 1.1,
                "threshold": 0.2,
                "above_threshold": True,
                "model_version": "test-health-v1",
            },
            "exposure_persona": {
                "cluster_id": 0,
                "severity_rank": 1,
                "zone": "Green Zone",
                "interaction_index": 12.5,
                "model_version": "test-persona-v1",
            },
        },
        {
            "health_vulnerability": {
                "probability": 0.25,
                "threshold": 0.2,
                "above_threshold": True,
                "model_version": "test-health-v1",
            },
            "exposure_persona": {
                "cluster_id": 0,
                "severity_rank": 1,
                "zone": "Green Zone",
                "interaction_index": 1.0,
                "model_version": "test-persona-v1",
            },
        },
    ],
)
def test_invalid_or_inconsistent_model_assessment_is_rejected(
    bridge: TestClient, provider: RecordingProvider, assessment: dict
) -> None:
    provider.assessment_output = assessment
    response = bridge.post(ADVISORIES, json=body_for(ADVISORIES))
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "invalid_model_output"


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("exposure_group", {"id": "unknown", "label": "Unapproved"}),
        ("exposure_group", {"id": "test-only", "label": "Wrong label"}),
        ("recommendations", []),
        ("recommendations", ["   "]),
        ("recommendations", [1]),
        ("recommendations", "not a list"),
        ("model_bundle_version", "different"),
        ("health_vulnerability", {"probability": 0.2, "target": "acute_illness_probability"}),
        ("estimated_aqi", 501),
    ],
)
def test_invalid_advisory_output(bridge, provider, field, value):
    # Reject old provider-authored guidance fields and invalid numerical AQI values.
    output = provider.aqi_output.model_dump()
    output[field] = value
    provider.aqi_output = output
    response = bridge.post(ADVISORIES, json=body_for(ADVISORIES))
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "invalid_model_output"


def test_unvalidated_model_instances_are_revalidated(bridge, provider):
    provider.aqi_output = AQIEstimate.model_construct(estimated_aqi=-1, model_version="test-aqi-v1")
    for path in [AQI, ADVISORIES]:
        assert (
            bridge.post(path, json=body_for(path)).json()["error"]["code"] == "invalid_model_output"
        )


@pytest.mark.parametrize("aqi", [0, 500])
def test_valid_output_boundaries(bridge, provider, aqi):
    provider.aqi_output = AQIEstimate(estimated_aqi=aqi, model_version="test-aqi-v1")
    response = bridge.post(ADVISORIES, json=body_for(ADVISORIES))
    assert response.status_code == 200
    assert response.json()["category_aqi"] == aqi


def test_environment_is_frozen_and_forbids_targets(
    bridge: TestClient, provider: RecordingProvider
) -> None:
    bridge.post(AQI, json=BASE)
    environment = provider.calls[-1][1]
    with pytest.raises(ValidationError):
        environment.NO2_CONC_PPB = 1
    with pytest.raises(ValidationError):
        EnvironmentInput.model_validate({**environment.model_dump(), "DAILY_AQI": 62})


def test_model_binding_dependency_can_be_overridden(client: TestClient, app: FastAPI) -> None:
    fake = RecordingProvider()
    app.dependency_overrides[get_model_binding] = lambda: initialize_provider(fake)
    response = client.post(AQI, json=BASE)
    assert response.status_code == 200
    assert len(fake.calls) == 1


def test_incorrect_native_units_are_rejected_before_inference(
    bridge: TestClient, bridge_app: FastAPI, provider: RecordingProvider
) -> None:
    data = bridge_app.state.historical_data
    rows = data.records["california"]
    original = rows[0].pollutants[0]
    incorrect = (original[0], original[1], original[2], "ppm")
    altered = replace(rows[0], pollutants=(incorrect,) + rows[0].pollutants[1:])
    isolated = HistoricalDataService(
        data.manifest, MappingProxyType({**data.records, "california": (altered,) + rows[1:]})
    )
    bridge_app.dependency_overrides[get_historical_data] = lambda: isolated
    response = bridge.post(AQI, json=BASE)
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "data_mapping_error"
    assert provider.calls == []


def test_openapi_declares_strict_post_contracts(client: TestClient) -> None:
    schema = client.get("/openapi.json").json()
    models = schema["components"]["schemas"]
    for path, request_model, response_model in [
        (AQI, "AQIPredictionRequest", "AQIPredictionResponse"),
        (ADVISORIES, "AdvisoryRequest", "AdvisoryResponse"),
    ]:
        assert set(schema["paths"][path]) == {"post"}
        operation = schema["paths"][path]["post"]
        assert operation["requestBody"]["required"] is True
        request_schema = operation["requestBody"]["content"]["application/json"]["schema"]
        assert request_schema["$ref"].endswith("/" + request_model)
        response_schema = operation["responses"]["200"]["content"]["application/json"]["schema"]
        assert response_schema["$ref"].endswith("/" + response_model)
        assert {"200", "404", "415", "422", "500", "503"} <= operation["responses"].keys()
        assert models[request_model]["additionalProperties"] is False
    profile = models["HealthProfile"]
    assert set(profile["required"]) == {"age_years", *BOOLEAN_FIELDS}
    assert profile["properties"]["age_years"]["minimum"] == 18
    assert profile["properties"]["age_years"]["maximum"] == 85
    assert all(profile["properties"][field]["type"] == "boolean" for field in BOOLEAN_FIELDS)
    assert profile["additionalProperties"] is False


def test_projected_aqi_regression_validates_outputs_and_readiness(
    bridge: TestClient, bridge_app: FastAPI
) -> None:
    class BadHistoryRegression:
        def predict(self, location_id: str, day: date) -> object:
            return {"estimated_aqi": 501.0, "model_version": "aqi-history-rf-2021-2026-v3"}

        def predict_many(self, prediction_dates: list) -> object:
            return [{"estimated_aqi": -5.0, "model_version": "aqi-history-rf-2021-2026-v3"}]

    bridge_app.state.historical_aqi_regression = BadHistoryRegression()
    projected = bridge.post(AQI, json={**BASE, "date": date.today().isoformat()})
    assert projected.status_code == 500
    assert projected.json()["error"]["code"] == "invalid_model_output"

    timeline = bridge.get(
        "/api/v1/air-quality/california/records",
        params={"start_date": "2026-05-31", "end_date": "2026-06-01"},
    )
    assert timeline.status_code == 500
    assert timeline.json()["error"]["code"] == "invalid_model_output"

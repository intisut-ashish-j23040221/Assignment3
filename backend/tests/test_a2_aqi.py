"""Real A2 numerical/HTTP tests; injected malformed estimators exist only in this file."""

import copy
import csv
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from importlib.metadata import PackageNotFoundError
from pathlib import Path
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import BACKEND_DIR, Settings
from app.inference import a2_aqi
from app.inference.a2_aqi import (
    FEATURES,
    MODEL_VERSION,
    PERSONA_FEATURES,
    POLLUTANT_FEATURES,
    STATES,
    A2AQIProvider,
    ModelArtifactError,
    ModelCompatibilityError,
    build_features,
)
from app.inference.contracts import EnvironmentInput, ModelUnavailableError, ProviderMetadata
from app.main import create_app
from app.schemas.prediction import HealthProfile
from tests.provider_fakes import profile_payload

np = pytest.importorskip("numpy", reason="Install requirements-model.lock for real model tests")
pd = pytest.importorskip("pandas")
joblib = pytest.importorskip("joblib")
pytest.importorskip("sklearn")

REFERENCE = json.loads((Path(__file__).parent / "fixtures/latest_aqi_reference.json").read_text())
CSV = BACKEND_DIR / "assets/data/processed_daily_aqi_2021_2026.csv"
AQI = "/api/v1/predictions/aqi"


def environment(row: dict) -> EnvironmentInput:
    location = next(key for key, value in STATES.items() if value == row["STATE"])
    return EnvironmentInput(
        location_id=location,
        state=row["STATE"],
        date=date.fromisoformat(row["DATE"]),
        **{name: float(row[name]) for name in POLLUTANT_FEATURES},
    )


@pytest.fixture(scope="module")
def rows() -> list[dict]:
    with CSV.open(newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


@pytest.fixture(scope="module")
def real_provider():
    provider = A2AQIProvider()
    provider.load()
    yield provider
    provider.close()


def test_every_historical_feature_row_matches_original_notebook(rows, real_provider):
    # Independent vectorized training-code reconstruction; no provider helper in the oracle.
    data = pd.read_csv(CSV)
    data["DATE"] = pd.to_datetime(data["DATE"])
    data["MONTH"] = data.DATE.dt.month
    data["DAY_OF_WEEK"] = data.DATE.dt.dayofweek
    data["DAY_OF_YEAR"] = data.DATE.dt.dayofyear
    data["IS_WEEKEND"] = (data.DAY_OF_WEEK >= 5).astype(int)
    encoded = pd.get_dummies(data, columns=["STATE"], drop_first=True, dtype=int)
    excluded = {"DATE", "DAILY_AQI", "AQI_CATEGORY", "HIGH_AQI_ALERT", "STIEB_AQHI"}
    columns = [column for column in encoded if column not in excluded]
    assert tuple(columns) == FEATURES == tuple(real_provider._model.feature_names_in_)
    actual = pd.DataFrame([build_features(environment(row)) for row in rows])
    assert len(actual) == 7844 and tuple(actual.columns) == FEATURES
    np.testing.assert_allclose(actual, encoded[columns], rtol=1e-12, atol=1e-12)
    expected = real_provider._model.predict(encoded[columns])
    predicted = real_provider._model.predict(actual)
    np.testing.assert_allclose(predicted, expected, rtol=0, atol=1e-9)
    np.testing.assert_array_equal(predicted, real_provider._model.predict(actual))
    assert np.isfinite(predicted).all() and ((predicted >= 0) & (predicted <= 500)).all()


@pytest.mark.parametrize("case", REFERENCE["cases"], ids=lambda c: c["state"] + c["date"])
def test_real_numerical_reference_and_http_contract(case):
    location = next(key for key, value in STATES.items() if value == case["state"])
    app = create_app(Settings(_env_file=None, model_provider="a2_aqi"))
    with TestClient(app) as client:
        payload = {"location_id": location, "date": case["date"]}
        response = client.post(AQI, json=payload, headers={"Origin": "http://localhost:5173"})
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["estimated_aqi"] == pytest.approx(case["prediction"], abs=1e-9, rel=0)
        assert body["reference_aqi"] == case["reference_aqi"]
        assert body["model_version"] == MODEL_VERSION
        assert (
            body["is_live"] is False and body["prediction_kind"] == "historical_same_day_estimate"
        )
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
        assert client.post(AQI, json=payload).json()["estimated_aqi"] == body["estimated_aqi"]
        assert client.get("/health/ready").status_code == 200
        metadata = client.get("/api/v1/metadata").json()
        assert metadata["capabilities"]["historical_aqi_estimation"] is True
        assert metadata["capabilities"]["health_vulnerability_estimation"] is True
        assert metadata["capabilities"]["exposure_persona_assignment"] is True
        assert metadata["capabilities"]["personalized_advisories"] is True
        assert metadata["models"]["vulnerability_model_version"]
        assert metadata["models"]["persona_model_version"]
        assert metadata["models"]["evaluation_metrics"] is None
        assert any("simulated" in text for text in metadata["limitations"])


def test_real_today_tomorrow_and_projected_timeline():
    tomorrow = date.today() + timedelta(days=1)
    with TestClient(create_app(Settings(_env_file=None, model_provider="a2_aqi"))) as client:
        history_model = client.app.state.historical_aqi_regression
        assert history_model is not None
        assert history_model.training_sample_count == 7844
        for day in (date.today(), tomorrow):
            response = client.post(AQI, json={"location_id": "california", "date": day.isoformat()})
            assert response.status_code == 200, response.text
            body = response.json()
            assert body["data_kind"] == "seasonal_projection"
            assert body["prediction_kind"] == "aqi_history_regression"
            assert body["reference_aqi"] is None
            assert body["baseline_sample_count"] == 5
            assert body["model_version"] == "aqi-history-rf-2021-2026-v3"
            assert body["estimated_aqi"] == pytest.approx(
                history_model.predict("california", day).estimated_aqi
            )
            assert 0 <= body["estimated_aqi"] <= 500
            assert set(body["pollutants"]) == {"pm25", "pm10", "no2", "o3", "so2"}
            assert any(
                "does not use current pollutant or weather measurements" in text
                for text in body["warnings"]
            )

        timeline = client.get(
            "/api/v1/air-quality/california/records",
            params={"start_date": "2026-05-31", "end_date": "2026-06-02"},
        )
        assert timeline.status_code == 200, timeline.text
        items = timeline.json()["items"]
        assert [item["date"] for item in items] == [
            "2026-05-31",
            "2026-06-01",
            "2026-06-02",
        ]
        assert items[0]["data_kind"] == "observed"
        assert items[1]["data_kind"] == "seasonal_projection"
        assert items[1]["baseline_sample_count"] == 5
        assert items[1]["model_version"] == "aqi-history-rf-2021-2026-v3"


def test_real_advisory_returns_model_assessment_without_echoing_profile(caplog):
    provider = A2AQIProvider()
    with TestClient(create_app(Settings(_env_file=None), model_provider=provider)) as client:
        response = client.post(
            "/api/v1/advisories",
            json={"location_id": "california", "date": "2021-01-01", "profile": profile_payload()},
        )
        assert response.status_code == 200
        assert response.json()["estimated_aqi"] == pytest.approx(61.98191987741626, abs=1e-9)
        assert response.json()["guidance_kind"] == "rule_based_airnow"
        assert response.json()["model_assessment"]["health_vulnerability"]["target"] == (
            "VULNERABLE_HEALTH"
        )
        assert response.json()["model_assessment"]["exposure_persona"]["assignment_method"] == (
            "nearest_cluster_centroid"
        )
        assert response.headers["cache-control"] == "no-store"
        assert "age_years" not in response.text + caplog.text
        assert not hasattr(provider, "predict_advisory")
        assert set(vars(provider)) == {
            "artifact_path",
            "vulnerability_artifact_path",
            "persona_artifact_path",
            "_model",
            "_vulnerability_model",
            "_persona_model",
        }
        assert client.get("/api/v1/air-quality/california/latest").status_code == 200


def test_real_model1_and_model3_assessment(real_provider):
    profile = HealthProfile.model_validate(profile_payload())
    assessment = real_provider.assess_exposure(profile, 75.0)

    assert assessment.health_vulnerability.probability == pytest.approx(
        0.06713602268263401, abs=1e-12
    )
    assert assessment.health_vulnerability.threshold == 0.20
    assert not assessment.health_vulnerability.above_threshold
    assert assessment.health_vulnerability.interpretation == (
        "self_reported_fair_or_poor_general_health"
    )
    assert assessment.exposure_persona.cluster_id == 1
    assert assessment.exposure_persona.severity_rank == 1
    assert assessment.exposure_persona.zone == "Green Zone"
    assert assessment.exposure_persona.interaction_index == pytest.approx(
        assessment.health_vulnerability.probability * 75.0
    )
    assert tuple(real_provider._persona_model["features"]) == PERSONA_FEATURES
    assert real_provider._persona_model["estimator"].linkage == "average"


def test_latest_dataset_health_cluster_reference_cases(real_provider):
    cases = json.loads(
        (Path(__file__).parent / "fixtures/latest_health_cluster_reference.json").read_text()
    )["cases"]
    data = pd.read_csv(CSV)
    data["DATE"] = pd.to_datetime(data["DATE"])
    for case in cases:
        profile = pd.DataFrame(
            [case["profile"]], columns=real_provider._vulnerability_model.feature_names_in_
        )
        probability = float(
            real_provider._vulnerability_model.predict_proba(profile)[
                0, list(real_provider._vulnerability_model.classes_).index(1)
            ]
        )
        assert probability == pytest.approx(case["probability"], abs=1e-12)
        mask = (data["STATE"] == case["historical_state"]) & (
            data["DATE"] == pd.Timestamp(case["historical_date"])
        )
        row = data.loc[mask]
        assert len(row) == 1
        environment_row = row.iloc[0].to_dict()
        environment_row["DATE"] = case["historical_date"]
        prediction = real_provider.predict_aqi(environment(environment_row))
        assert prediction.estimated_aqi == pytest.approx(case["aqi"], abs=1e-9)
        assessment = real_provider.assess_exposure(
            HealthProfile.model_validate(
                {
                    "age_years": case["profile"]["AGE_YEARS"],
                    "is_female": bool(case["profile"]["IS_FEMALE"]),
                    "is_obese": bool(case["profile"]["IS_OBESE"]),
                    "has_asthma": bool(case["profile"]["HAS_ASTHMA"]),
                    "has_copd": bool(case["profile"]["HAS_COPD"]),
                    "has_heart_disease": bool(case["profile"]["HAS_HEART_DISEASE"]),
                    "has_hypertension": bool(case["profile"]["HAS_HYPERTENSION"]),
                    "has_diabetes": bool(case["profile"]["HAS_DIABETES"]),
                    "is_current_smoker": bool(case["profile"]["IS_CURRENT_SMOKER"]),
                }
            ),
            prediction.estimated_aqi,
        )
        assert assessment.exposure_persona.cluster_id == case["cluster_id"]


def test_load_once_close_and_reload(rows, monkeypatch):
    load = Mock(wraps=joblib.load)
    monkeypatch.setattr(joblib, "load", load)
    provider = A2AQIProvider()
    assert not provider.metadata().ready
    with pytest.raises(ModelUnavailableError):
        provider.predict_aqi(environment(rows[0]))
    provider.load()
    first = provider.predict_aqi(environment(rows[0]))
    provider.load()
    assert load.call_count == 3
    provider.close()
    assert not provider.metadata().ready
    provider.load()
    assert load.call_count == 6
    assert provider.predict_aqi(environment(rows[0])) == first
    provider.close()


@pytest.mark.parametrize("kind", ["missing", "corrupt"])
def test_artifact_failure_does_not_unpickle_or_break_historical_api(tmp_path, monkeypatch, kind):
    artifact = tmp_path / "model.joblib"
    if kind == "corrupt":
        artifact.write_bytes(b"TEST ONLY: invalid artifact")
    load = Mock(side_effect=AssertionError("Never deserialize changed bytes"))
    monkeypatch.setattr(joblib, "load", load)
    provider = A2AQIProvider(artifact)
    with pytest.raises(ModelArtifactError):
        provider.load()
    with TestClient(create_app(Settings(_env_file=None), model_provider=provider)) as client:
        assert client.get("/health/live").status_code == 200
        assert client.get("/health/ready").status_code == 503
        assert client.get("/api/v1/locations").status_code == 200
        assert (
            client.post(AQI, json={"location_id": "california", "date": "2021-01-01"}).status_code
            == 503
        )
    assert load.call_count == 0


@pytest.mark.parametrize("failure", ["version", "missing_dependency", "unpickle"])
def test_runtime_failure_leaves_provider_unavailable(monkeypatch, failure):
    if failure == "version":
        monkeypatch.setattr(a2_aqi, "version", lambda _: "0.0")
    elif failure == "missing_dependency":
        monkeypatch.setattr(a2_aqi, "version", Mock(side_effect=PackageNotFoundError("test")))
    else:
        monkeypatch.setattr(joblib, "load", Mock(side_effect=ValueError("test-only failure")))
    provider = A2AQIProvider()
    with TestClient(create_app(Settings(_env_file=None), model_provider=provider)) as client:
        assert client.get("/health/ready").status_code == 503
        assert client.get("/health/live").status_code == 200
        assert client.get("/api/v1/metadata").json()["models"]["status"] == "unavailable"
    assert not provider.metadata().ready


@pytest.mark.parametrize("change", ["type", "steps", "features", "count"])
def test_serialized_schema_mismatch_fails_closed(real_provider, monkeypatch, change):
    model = copy.deepcopy(real_provider._model)
    if change == "type":
        model = object()
    elif change == "steps":
        model.steps[1] = ("wrong", model.steps[1][1])
    elif change == "features":
        model.steps[0][1].feature_names_in_[0] = "DAILY_AQI"
    else:
        model.steps[0][1].n_features_in_ = 16
    monkeypatch.setattr(joblib, "load", lambda _: model)
    with pytest.raises(ModelCompatibilityError):
        A2AQIProvider().load()


@pytest.mark.parametrize("change", ["state", "before", "after", "mean"])
def test_provider_rejects_inconsistent_environment(rows, change):
    values = (
        {"state": "Texas"}
        if change == "state"
        else (
            {"date": date(2020, 12, 31)}
            if change == "before"
            else (
                {"date": date.today() + timedelta(days=2)}
                if change == "after"
                else {"PM25_CONC_UGM3": 999.0}
            )
        )
    )
    # Synthetic invalid objects are test fixtures, never production data.
    bad = environment(rows[0]).model_copy(update=values)
    with pytest.raises(ValueError):
        build_features(bad)


@pytest.mark.parametrize(
    "output",
    [
        np.array([np.nan]),
        np.array([np.inf]),
        np.array([-1.0]),
        np.array([501.0]),
        np.array([[55.0]]),
        np.array([]),
    ],
)
def test_bad_numerical_outputs_are_rejected_without_clamping(rows, output):
    provider = A2AQIProvider()
    provider._model = Mock(predict=Mock(return_value=output))  # Test-only invalid estimator.
    with pytest.raises(ValueError):
        provider.predict_aqi(environment(rows[0]))


def test_concurrent_real_requests_repeat_exactly():
    with TestClient(create_app(Settings(_env_file=None, model_provider="a2_aqi"))) as client:

        def request(_):
            response = client.post(AQI, json={"location_id": "california", "date": "2021-01-01"})
            assert response.status_code == 200
            return response.json()["estimated_aqi"]

        with ThreadPoolExecutor(max_workers=4) as pool:
            values = list(pool.map(request, range(12)))
        assert len(set(values)) == 1


def test_capability_metadata_keeps_full_provider_validation():
    metadata = ProviderMetadata(
        ready=True,
        aqi_model_version="v1",
        vulnerability_model_version="v2",
        persona_model_version="v3",
        bundle_version="v1",
    )
    assert metadata.ready
    with pytest.raises(ValidationError):
        ProviderMetadata(ready=True, aqi_model_version="v1")
    with pytest.raises(ValidationError):
        Settings(_env_file=None, model_provider="unknown")


def test_real_uvicorn_http_with_configured_a2_provider(monkeypatch):
    import socket
    import threading
    import time

    import httpx2 as httpx
    import uvicorn

    monkeypatch.setenv("PHAS_MODEL_PROVIDER", "a2_aqi")
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    server = uvicorn.Server(
        uvicorn.Config(
            "app.main:create_app",
            factory=True,
            host="127.0.0.1",
            port=port,
            log_level="warning",
            lifespan="on",
            ws="none",
        )
    )
    thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
    thread.start()
    try:
        deadline = time.monotonic() + 20
        while not server.started and thread.is_alive() and time.monotonic() < deadline:
            time.sleep(0.05)
        assert server.started
        with httpx.Client(
            base_url=f"http://127.0.0.1:{port}", trust_env=False, timeout=5
        ) as client:
            assert client.get("/health/live").status_code == 200
            assert client.get("/health/ready").status_code == 200
            assert client.get("/docs").status_code == 200
            assert len(client.get("/openapi.json").json()["paths"]) == 10
            response = client.post(AQI, json={"location_id": "california", "date": "2021-01-01"})
            assert response.status_code == 200
            assert response.json()["estimated_aqi"] == pytest.approx(61.98191987741626, abs=1e-9)
            response = client.post(
                "/api/v1/advisories",
                json={
                    "location_id": "california",
                    "date": "2021-01-01",
                    "profile": profile_payload(),
                },
            )
            assert response.status_code == 200
            assert response.json()["guidance_kind"] == "rule_based_airnow"
    finally:
        server.should_exit = True
        thread.join(timeout=10)
        sock.close()
    assert not thread.is_alive()

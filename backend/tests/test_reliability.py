"""Phase 4 reliability cases. Faults and synthetic health inputs are isolated to tests."""

import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import BACKEND_DIR, Settings
from app.inference.a2_aqi import ARTIFACT_PATH, A2AQIProvider
from app.inference.contracts import ModelUnavailableError
from app.main import create_app
from tests.provider_fakes import profile_payload

AQI = "/api/v1/predictions/aqi"
ADVISORY = "/api/v1/advisories"
BASE = {"location_id": "california", "date": "2021-01-01"}
ORIGIN = {"Origin": "http://localhost:5173"}
SECRET = "PRIVATE-HEALTH-TEST-SENTINEL"
REFERENCES = json.loads((Path(__file__).parent / "fixtures/latest_aqi_reference.json").read_text())[
    "cases"
]


@pytest.fixture(scope="module")
def real_client():
    pytest.importorskip("sklearn", reason="Install requirements-model.lock for Phase 4 model tests")
    app = create_app(Settings(_env_file=None, model_provider="a2_aqi"))
    with TestClient(app) as client:
        assert client.get("/health/ready").status_code == 200
        yield app, client


@pytest.mark.parametrize("nested", [False, True])
def test_extra_field_names_and_values_never_escape(client, caplog, nested):
    profile = profile_payload()
    payload = {**BASE, "profile": profile}
    target = profile if nested else payload
    target[SECRET + "-1"] = SECRET + "-VALUE"
    target[SECRET + "-2"] = {"nested": SECRET}
    response = client.post(ADVISORY, json=payload, headers=ORIGIN)
    assert response.status_code == 422
    assert SECRET not in response.text + caplog.text
    assert response.json()["error"]["details"] == [
        {
            "field": "body.profile" if nested else "body",
            "message": "This field is not allowed.",
        }
    ]
    assert response.json()["error"]["request_id"] == response.headers["x-request-id"]


def test_untrusted_query_key_is_not_reflected(client, caplog):
    response = client.get(
        "/api/v1/air-quality/california/history",
        params={
            "start_date": "2021-01-01",
            "end_date": "2021-01-02",
            SECRET: SECRET,
        },
    )
    assert response.status_code == 422
    assert SECRET not in response.text + caplog.text
    assert response.json()["error"]["details"] == [
        {"field": "query", "message": "This field is not allowed."}
    ]


@pytest.mark.parametrize("path", [AQI, ADVISORY])
@pytest.mark.parametrize("method", ["POST", "GET"])
def test_prediction_redirects_are_not_cacheable(client, path, method):
    response = client.request(method, path + "/", follow_redirects=False, headers=ORIGIN)
    assert response.status_code == 307
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["location"].endswith(path)
    assert re.fullmatch("[a-f0-9]{32}", response.headers["x-request-id"])
    assert response.headers["access-control-allow-origin"] == ORIGIN["Origin"]


def test_response_request_id_is_single_and_generated_locally(app: FastAPI):
    @app.get("/_test/duplicate-id")
    def duplicate_id():
        return JSONResponse({"ok": True}, headers={"X-Request-ID": SECRET})

    with TestClient(app) as client:
        response = client.get("/_test/duplicate-id", headers={"X-Request-ID": SECRET})
        assert len(response.headers.get_list("x-request-id")) == 1
        assert re.fullmatch("[a-f0-9]{32}", response.headers["x-request-id"])
        assert SECRET not in str(response.headers)


@pytest.mark.parametrize("path", [AQI, ADVISORY])
def test_invalid_utf8_still_has_safe_json_error(client, path, caplog):
    response = client.post(
        path, content=b"\xff", headers={**ORIGIN, "Content-Type": "application/json"}
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "http_error"
    assert response.json()["error"]["request_id"] == response.headers["x-request-id"]
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["access-control-allow-origin"] == ORIGIN["Origin"]
    assert "UnicodeDecodeError" not in response.text + caplog.text


def test_large_set_of_unknown_fields_has_one_safe_container_error(client):
    response = client.post(
        ADVISORY,
        json={
            **BASE,
            "profile": {
                **profile_payload(),
                **{f"{SECRET}-{i}": SECRET for i in range(500)},
            },
        },
    )
    assert response.status_code == 422
    assert SECRET not in response.text
    assert response.json()["error"]["details"] == [
        {"field": "body.profile", "message": "This field is not allowed."}
    ]
    assert len(response.content) < 500


def test_mixed_repeated_and_concurrent_requests_use_real_inference(real_client):
    _, client = real_client
    operations = [
        "aqi",
        "history",
        "locations",
        "metadata",
        "latest",
        "live",
        "advisory",
        "invalid",
    ]

    def request(index):
        operation = operations[index % len(operations)]
        expected_status = 200
        if operation == "aqi":
            case = REFERENCES[(index // len(operations)) % len(REFERENCES)]
            payload = {"location_id": case["state"].lower().replace(" ", "-"), "date": case["date"]}
            response = client.post(AQI, json=payload, headers={**ORIGIN, "X-Request-ID": SECRET})
            assert response.json()["estimated_aqi"] == pytest.approx(
                case["prediction"], abs=1e-9, rel=0
            )
            assert response.json()["reference_aqi"] == case["reference_aqi"]
        elif operation == "history":
            response = client.get(
                "/api/v1/air-quality/california/history",
                params={
                    "start_date": "2021-01-01",
                    "end_date": "2023-12-31",
                    "granularity": "monthly",
                },
                headers=ORIGIN,
            )
            assert len(response.json()["items"]) == 36
            assert response.json()["summary"]["sample_count"] == 1095
        elif operation in {"locations", "metadata"}:
            response = client.get("/api/v1/" + operation, headers=ORIGIN)
        elif operation == "latest":
            response = client.get("/api/v1/air-quality/california/latest", headers=ORIGIN)
            assert response.json()["aqi"] == 80
        elif operation == "live":
            response = client.get("/health/live", headers=ORIGIN)
        elif operation == "advisory":
            expected_status = 200
            response = client.post(
                ADVISORY, json={**BASE, "profile": profile_payload()}, headers=ORIGIN
            )
            assert response.json()["guidance_kind"] == "rule_based_airnow"
        else:
            expected_status = 422
            response = client.post(
                ADVISORY,
                json={**BASE, "profile": profile_payload(age_years=SECRET)},
                headers=ORIGIN,
            )
        assert response.status_code == expected_status
        identifier = response.headers["x-request-id"]
        assert re.fullmatch("[a-f0-9]{32}", identifier)
        assert SECRET not in response.text
        assert response.headers["access-control-allow-origin"] == ORIGIN["Origin"]
        assert response.headers["access-control-expose-headers"] == "X-Request-ID"
        if expected_status != 200:
            assert response.json()["error"]["request_id"] == identifier
        if operation in {"aqi", "advisory", "invalid"}:
            assert response.headers["cache-control"] == "no-store"
        return identifier

    with ThreadPoolExecutor(max_workers=16) as pool:
        identifiers = list(pool.map(request, range(128)))
    assert len(set(identifiers)) == 128


@pytest.mark.parametrize("kind", ["missing", "corrupt"])
def test_dataset_recovery_requires_restart_and_preserves_loaded_state(tmp_path, kind):
    pytest.importorskip("sklearn")
    dataset = tmp_path / "dataset.csv"
    original = (BACKEND_DIR / "assets/data/processed_daily_aqi_2021_2026.csv").read_bytes()
    if kind == "corrupt":
        dataset.write_bytes(b"SYNTHETIC CORRUPT TEST FILE")
    settings = Settings(_env_file=None, model_provider="a2_aqi", data_path=dataset)
    with TestClient(create_app(settings)) as client:
        assert client.get("/health/live").status_code == 200
        assert client.get("/health/ready").status_code == 503
        assert client.post(AQI, json=BASE).json()["error"]["code"] == "data_unavailable"
        assert not client.get("/api/v1/metadata").json()["capabilities"][
            "historical_aqi_estimation"
        ]
        dataset.write_bytes(original)
        assert client.get("/api/v1/locations").status_code == 503
    with TestClient(create_app(settings)) as client:
        assert client.get("/health/ready").status_code == 200
        assert client.post(AQI, json=BASE).status_code == 200


@pytest.mark.parametrize("kind", ["missing", "corrupt"])
def test_model_recovery_requires_restart_with_verified_bytes(tmp_path, kind):
    pytest.importorskip("sklearn")
    artifact = tmp_path / "model.joblib"
    if kind == "corrupt":
        artifact.write_bytes(b"SYNTHETIC CORRUPT TEST FILE")
    settings = Settings(_env_file=None)
    with TestClient(create_app(settings, model_provider=A2AQIProvider(artifact))) as client:
        assert client.get("/health/live").status_code == 200
        assert client.get("/health/ready").status_code == 503
        assert client.get("/api/v1/locations").status_code == 200
        assert client.post(AQI, json=BASE).json()["error"]["code"] == "model_unavailable"
        artifact.write_bytes(ARTIFACT_PATH.read_bytes())
        assert client.post(AQI, json=BASE).status_code == 503
    with TestClient(create_app(settings, model_provider=A2AQIProvider(artifact))) as client:
        assert client.get("/health/ready").status_code == 200
        assert client.post(AQI, json=BASE).json()["estimated_aqi"] == pytest.approx(
            61.98191987741626
        )


def test_loaded_artifact_is_an_immutable_snapshot_until_restart(tmp_path):
    pytest.importorskip("sklearn")
    artifact = tmp_path / "model.joblib"
    artifact.write_bytes(ARTIFACT_PATH.read_bytes())
    settings = Settings(_env_file=None)
    with TestClient(create_app(settings, model_provider=A2AQIProvider(artifact))) as client:
        expected = client.post(AQI, json=BASE).json()["estimated_aqi"]
        artifact.write_bytes(b"SYNTHETIC CORRUPT TEST FILE")
        assert client.post(AQI, json=BASE).json()["estimated_aqi"] == expected
        assert client.get("/health/ready").status_code == 200
    with TestClient(create_app(settings, model_provider=A2AQIProvider(artifact))) as client:
        assert client.get("/health/ready").status_code == 503
        assert client.post(AQI, json=BASE).status_code == 503


@pytest.mark.parametrize(
    "error,status,code",
    [
        (RuntimeError(SECRET), 500, "prediction_failed"),
        (ModelUnavailableError(SECRET), 503, "model_unavailable"),
    ],
)
def test_real_provider_recovers_after_one_inference_failure(
    monkeypatch, caplog, error, status, code
):
    pytest.importorskip("sklearn")
    provider = A2AQIProvider()
    with TestClient(create_app(Settings(_env_file=None), model_provider=provider)) as client:
        original = provider._model.predict
        calls = 0

        def fail_once(frame):
            nonlocal calls
            calls += 1
            if calls == 1:
                raise error
            return original(frame)

        monkeypatch.setattr(provider._model, "predict", fail_once)
        response = client.post(AQI, json=BASE, headers=ORIGIN)
        assert response.status_code == status and response.json()["error"]["code"] == code
        assert SECRET not in response.text + caplog.text
        assert response.headers["cache-control"] == "no-store"
        assert client.get("/health/live").status_code == 200
        assert client.post(AQI, json=BASE).json()["estimated_aqi"] == pytest.approx(
            61.98191987741626
        )
        assert calls == 2


def test_submitted_profile_is_not_retained_in_application_or_provider(real_client, caplog):
    app, client = real_client
    provider = app.state.model_provider
    before = dict(vars(provider))
    for profile in [
        profile_payload(age_years=18),
        profile_payload(age_years=85),
        profile_payload(**{SECRET: SECRET}),
    ]:
        response = client.post(ADVISORY, json={**BASE, "profile": profile})
        assert response.status_code in {200, 422}
        assert SECRET not in response.text + caplog.text
        assert vars(provider) == before
        assert "profile" not in app.state._state
        assert SECRET not in repr(app.state._state)


def test_invalid_provider_environment_is_rejected_instead_of_falling_back(monkeypatch):
    monkeypatch.setenv("PHAS_MODEL_PROVIDER", "unsupported")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_openapi_matches_frontend_contract_and_current_capabilities(real_client):
    _, client = real_client
    spec = client.get("/openapi.json").json()
    assert len(spec["paths"]) == 10
    for path in [AQI, ADVISORY]:
        operation = spec["paths"][path]["post"]
        assert set(operation["requestBody"]["content"]) == {"application/json"}
        assert {"200", "404", "415", "422", "500", "503"} <= set(operation["responses"])
    assert "deterministic AirNow" in spec["paths"][ADVISORY]["post"]["description"]
    exposure_advisory = spec["paths"]["/api/v1/advisories/exposure"]["post"]
    assert set(exposure_advisory["requestBody"]["content"]) == {"application/json"}
    assert "user-entered AQI" in exposure_advisory["description"]
    schemas = spec["components"]["schemas"]
    profile = schemas["HealthProfile"]
    assert set(profile["required"]) == set(profile_payload())
    assert profile["additionalProperties"] is False
    assert profile["properties"]["age_years"]["minimum"] == 18
    assert profile["properties"]["age_years"]["maximum"] == 85
    for name, schema in profile["properties"].items():
        assert schema["type"] == ("integer" if name == "age_years" else "boolean")
    assert schemas["AQIPredictionRequest"]["properties"]["date"]["format"] == "date"
    assert schemas["AQIPredictionResponse"]["properties"]["is_live"]["const"] is False
    metadata = client.get("/api/v1/metadata").json()
    assert metadata["capabilities"]["historical_aqi_estimation"] is True
    assert metadata["capabilities"]["personalized_advisories"] is True
    assert metadata["capabilities"]["user_supplied_aqi_guidance"] is True
    assert metadata["capabilities"]["future_forecasting"] is False

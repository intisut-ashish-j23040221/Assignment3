"""Provider lifecycle, readiness and serialization tests use synthetic providers only."""

import threading
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.inference.contracts import ModelUnavailableError, ProviderMetadata
from app.inference.lifecycle import close_provider, initialize_provider
from app.inference.unavailable import UnavailableModelProvider
from app.main import create_app
from tests.provider_fakes import RecordingProvider, profile_payload

AQI = "/api/v1/predictions/aqi"
ADVISORIES = "/api/v1/advisories"
BASE = {"location_id": "california", "date": "2021-01-01"}


def test_lifecycle_initializes_once_closes_once_and_reports_truthfully() -> None:
    provider = RecordingProvider()
    app = create_app(Settings(_env_file=None), model_provider=provider)
    with TestClient(app) as client:
        assert provider.load_calls == 1 and provider.close_calls == 0
        for _ in range(3):
            assert client.post(AQI, json=BASE).status_code == 200
        assert provider.load_calls == 1
        assert client.get("/health/ready").status_code == 200
        metadata = client.get("/api/v1/metadata").json()
        assert metadata["models"]["status"] == "ready"
        assert metadata["models"]["bundle_version"] == "test-bundle-v1"
        assert metadata["models"]["vulnerability_model_version"] == "test-health-v1"
        assert metadata["models"]["persona_model_version"] == "test-persona-v1"
        assert metadata["models"]["evaluation_metrics"] is None
        assert metadata["capabilities"]["historical_aqi_estimation"] is True
        assert metadata["capabilities"]["health_vulnerability_estimation"] is True
        assert metadata["capabilities"]["exposure_persona_assignment"] is True
        assert metadata["capabilities"]["personalized_advisories"] is True
        assert metadata["capabilities"]["future_forecasting"] is False
    assert provider.close_calls == 1
    assert app.state.readiness.models == "unavailable"


@pytest.mark.parametrize(
    "error",
    [ModelUnavailableError("PRIVATE-PROFILE-SENTINEL"), RuntimeError("PRIVATE-PROFILE-SENTINEL")],
)
def test_failed_initialization_is_closed_and_never_used(
    error: Exception, caplog: pytest.LogCaptureFixture
) -> None:
    provider = RecordingProvider()
    provider.load_error = error
    with TestClient(create_app(Settings(_env_file=None), model_provider=provider)) as client:
        response = client.post(AQI, json=BASE)
        assert response.status_code == 503
        assert client.get("/health/ready").json()["error"]["details"] == [
            {"field": "models", "message": "unavailable"},
        ]
        metadata = client.get("/api/v1/metadata").json()
        assert metadata["models"]["status"] == "unavailable"
        assert not metadata["capabilities"]["historical_aqi_estimation"]
        assert provider.calls == []
        assert "PRIVATE-PROFILE-SENTINEL" not in response.text + caplog.text
    assert provider.close_calls == 1


@pytest.mark.parametrize(
    "metadata",
    [
        {"ready": True},
        {"ready": True, "aqi_model_version": "a"},
        {"ready": True, "aqi_model_version": "a", "bundle_version": ""},
        {
            "ready": True,
            "aqi_model_version": "a",
            "bundle_version": "b",
            "exposure_groups": {"x": "  "},
        },
        {
            "ready": True,
            "aqi_model_version": "a",
            "bundle_version": "b",
            "exposure_groups": {"x": "X"},
            "artifact_path": "PRIVATE-PROFILE-SENTINEL",
        },
    ],
)
def test_invalid_provider_metadata_fails_closed(metadata: dict) -> None:
    provider = RecordingProvider()
    provider.metadata_output = metadata
    with TestClient(create_app(Settings(_env_file=None), model_provider=provider)) as client:
        response = client.post(AQI, json=BASE)
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "model_unavailable"
        assert provider.calls == []


def test_not_ready_metadata_is_not_used() -> None:
    provider = RecordingProvider()
    provider.metadata_output = ProviderMetadata()
    with TestClient(create_app(Settings(_env_file=None), model_provider=provider)) as client:
        assert client.post(AQI, json=BASE).status_code == 503
        assert client.get("/api/v1/metadata").json()["models"]["status"] == "not_configured"
        assert provider.calls == []


def test_shutdown_exception_does_not_leak_or_break_shutdown(
    caplog: pytest.LogCaptureFixture,
) -> None:
    provider = RecordingProvider()
    provider.close_error = RuntimeError("PRIVATE-PROFILE-SENTINEL")
    with TestClient(create_app(Settings(_env_file=None), model_provider=provider)) as client:
        assert client.get("/health/live").status_code == 200
    assert provider.close_calls == 1
    assert "PRIVATE-PROFILE-SENTINEL" not in caplog.text


def test_unavailable_implementation_never_returns_results() -> None:
    provider = UnavailableModelProvider()
    provider.load()
    assert not provider.metadata().ready
    with pytest.raises(ModelUnavailableError):
        provider.predict_aqi(None)
    provider.close()


def test_call_lock_is_shared_across_prediction_routes() -> None:
    class ConcurrentProbe(RecordingProvider):
        def __init__(self) -> None:
            super().__init__()
            self.guard = threading.Lock()
            self.active = 0
            self.max_active = 0

        def invoke(self, operation):
            with self.guard:
                self.active += 1
                self.max_active = max(self.max_active, self.active)
            try:
                time.sleep(0.03)
                return operation()
            finally:
                with self.guard:
                    self.active -= 1

        def predict_aqi(self, environment):
            return self.invoke(lambda: super(ConcurrentProbe, self).predict_aqi(environment))

        def assess_exposure(self, profile, estimated_aqi):
            return self.invoke(
                lambda: super(ConcurrentProbe, self).assess_exposure(profile, estimated_aqi)
            )

    provider = ConcurrentProbe()
    with TestClient(create_app(Settings(_env_file=None), model_provider=provider)) as client:
        with ThreadPoolExecutor(max_workers=4) as pool:
            futures = [
                pool.submit(
                    client.post,
                    path,
                    json={
                        **BASE,
                        **({"profile": profile_payload()} if path == ADVISORIES else {}),
                    },
                )
                for path in [AQI, ADVISORIES, AQI, ADVISORIES]
            ]
            assert [future.result().status_code for future in futures] == [200] * 4
    assert provider.max_active == 1 and len(provider.calls) == 4
    assert len(provider.assessment_calls) == 2


def test_dependency_binding_can_be_closed_without_an_application() -> None:
    provider = RecordingProvider()
    binding = initialize_provider(provider)
    assert binding.status == "ready"
    close_provider(binding)
    assert provider.load_calls == provider.close_calls == 1


def test_production_errors_and_validation_do_not_log_profile(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    payload = {**BASE, "profile": profile_payload()}
    response = client.post(ADVISORIES, json=payload)
    assert response.status_code == 503
    invalid = {**BASE, "profile": profile_payload(has_asthma="PRIVATE-PROFILE-SENTINEL")}
    response = client.post(ADVISORIES, json=invalid)
    assert response.status_code == 422
    assert "PRIVATE-PROFILE-SENTINEL" not in response.text + caplog.text
    assert "age_years" not in caplog.text and "has_asthma" not in caplog.text


def test_result_validation_holds_the_same_call_lock() -> None:
    from pydantic import model_validator

    from app.schemas.prediction import AQIEstimate
    from app.services.prediction import PredictionService

    provider = RecordingProvider()
    binding = initialize_provider(provider)

    class CheckedEstimate(AQIEstimate):
        @model_validator(mode="after")
        def require_critical_section(self):
            assert binding.lock.locked()
            return self

    try:
        # No data lookup is involved in this isolated concurrency-boundary check.
        service = PredictionService(None, binding)
        result = service._invoke(lambda: provider.aqi_output.model_dump(), CheckedEstimate)
        assert result.estimated_aqi == 12.5
        assert not binding.lock.locked()
    finally:
        close_provider(binding)

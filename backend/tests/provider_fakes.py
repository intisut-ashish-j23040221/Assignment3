"""SYNTHETIC CONTRACT TEST ONLY. No model loading, real inference or medical advice."""

from typing import cast

from app.inference.contracts import EnvironmentInput, ProviderMetadata
from app.schemas.prediction import (
    AdvisoryResult,
    AQIEstimate,
    ExposureGroup,
    HealthProfile,
    HealthVulnerability,
)


def profile_payload(**changes) -> dict:
    profile = {
        "age_years": 42,
        "is_female": False,
        "is_obese": False,
        "has_asthma": True,
        "has_copd": False,
        "has_heart_disease": False,
        "has_hypertension": False,
        "has_diabetes": False,
        "is_current_smoker": False,
    }
    return {**profile, **changes}


class RecordingProvider:
    def __init__(self) -> None:
        self.load_calls = 0
        self.close_calls = 0
        self.calls: list[tuple[str, EnvironmentInput, HealthProfile | None]] = []
        self.load_error: Exception | None = None
        self.close_error: Exception | None = None
        self.error: Exception | None = None
        self.metadata_output: object = ProviderMetadata(
            ready=True,
            aqi_model_version="test-aqi-v1",
            bundle_version="test-bundle-v1",
            exposure_groups={"test-only": "Synthetic test group"},
        )
        self.aqi_output: object = AQIEstimate(estimated_aqi=12.5, model_version="test-aqi-v1")
        self.advisory_output: object = AdvisoryResult(
            estimated_aqi=12.5,
            health_vulnerability=HealthVulnerability(probability=0.25),
            exposure_group=ExposureGroup(id="test-only", label="Synthetic test group"),
            recommendations=["SYNTHETIC CONTRACT TEST ONLY; no health guidance."],
            model_bundle_version="test-bundle-v1",
        )

    def load(self) -> None:
        self.load_calls += 1
        if self.load_error is not None:
            raise self.load_error

    def metadata(self) -> ProviderMetadata:
        return cast(ProviderMetadata, self.metadata_output)

    def predict_aqi(self, environment: EnvironmentInput) -> AQIEstimate:
        self.calls.append(("aqi", environment, None))
        if self.error is not None:
            raise self.error
        # Cast deliberately permits invalid objects in isolated output-validation tests.
        return cast(AQIEstimate, self.aqi_output)

    def predict_advisory(
        self, profile: HealthProfile, environment: EnvironmentInput
    ) -> AdvisoryResult:
        self.calls.append(("advisory", environment, profile))
        if self.error is not None:
            raise self.error
        return cast(AdvisoryResult, self.advisory_output)

    def close(self) -> None:
        self.close_calls += 1
        if self.close_error is not None:
            raise self.close_error

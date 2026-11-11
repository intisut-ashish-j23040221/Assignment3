"""SYNTHETIC CONTRACT TEST ONLY. No model loading, real inference or medical advice."""

from typing import cast

from app.inference.contracts import EnvironmentInput, ProviderMetadata
from app.schemas.prediction import (
    AQIEstimate,
    ExposurePersonaEstimate,
    HealthProfile,
    HealthVulnerabilityEstimate,
    ModelAssessment,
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
        self.calls: list[tuple[str, EnvironmentInput, None]] = []
        self.assessment_calls: list[tuple[HealthProfile, float]] = []
        self.load_error: Exception | None = None
        self.close_error: Exception | None = None
        self.error: Exception | None = None
        self.metadata_output: object = ProviderMetadata(
            ready=True,
            aqi_model_version="test-aqi-v1",
            vulnerability_model_version="test-health-v1",
            persona_model_version="test-persona-v1",
            bundle_version="test-bundle-v1",
        )
        self.aqi_output: object = AQIEstimate(estimated_aqi=12.5, model_version="test-aqi-v1")
        self.assessment_output: object | None = None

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

    def predict_aqi_batch(self, environments: list[EnvironmentInput]) -> list[AQIEstimate]:
        return [self.predict_aqi(environment) for environment in environments]

    def assess_exposure(self, profile: HealthProfile, estimated_aqi: float) -> ModelAssessment:
        self.assessment_calls.append((profile, estimated_aqi))
        if self.error is not None:
            raise self.error
        if self.assessment_output is None:
            return ModelAssessment(
                health_vulnerability=HealthVulnerabilityEstimate(
                    probability=0.25,
                    threshold=0.2,
                    above_threshold=True,
                    model_version="test-health-v1",
                ),
                exposure_persona=ExposurePersonaEstimate(
                    cluster_id=1,
                    severity_rank=2,
                    zone="Yellow Zone",
                    interaction_index=0.25 * estimated_aqi,
                    model_version="test-persona-v1",
                ),
            )
        return cast(ModelAssessment, self.assessment_output)

    def close(self) -> None:
        self.close_calls += 1
        if self.close_error is not None:
            raise self.close_error

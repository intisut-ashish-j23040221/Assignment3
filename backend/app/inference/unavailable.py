"""The sole default production provider in Phase 3A; no fake results or advice."""

from app.inference.contracts import EnvironmentInput, ModelUnavailableError, ProviderMetadata
from app.schemas.prediction import AdvisoryResult, AQIEstimate, HealthProfile


class UnavailableModelProvider:
    def load(self) -> None:
        pass

    def metadata(self) -> ProviderMetadata:
        return ProviderMetadata()

    def predict_aqi(self, environment: EnvironmentInput) -> AQIEstimate:
        raise ModelUnavailableError()

    def predict_advisory(
        self, profile: HealthProfile, environment: EnvironmentInput
    ) -> AdvisoryResult:
        raise ModelUnavailableError()

    def close(self) -> None:
        pass

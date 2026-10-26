"""Default disabled provider; returns no predictions or advice."""

from app.inference.contracts import EnvironmentInput, ModelUnavailableError, ProviderMetadata
from app.schemas.prediction import AQIEstimate


class UnavailableModelProvider:
    def load(self) -> None:
        pass

    def metadata(self) -> ProviderMetadata:
        return ProviderMetadata()

    def predict_aqi(self, environment: EnvironmentInput) -> AQIEstimate:
        raise ModelUnavailableError()

    def close(self) -> None:
        pass

"""Cheng Wei implements this synchronous interface; FastAPI owns HTTP orchestration."""

from datetime import date
from typing import Literal, Protocol

from pydantic import ConfigDict, Field, model_validator

from app.schemas.prediction import (
    AQIEstimate,
    HealthProfile,
    ModelAssessment,
    ProviderResult,
    Version,
)


class EnvironmentInput(ProviderResult):
    """Native A2 feature names/units plus historical geography/date; targets are absent."""

    location_id: Literal["california", "illinois", "new-york", "texas"]
    state: Literal["California", "Illinois", "New York", "Texas"]
    date: date
    NO2_CONC_PPB: float = Field(ge=0)
    OZONE_CONC_PPM: float = Field(ge=0)
    PM10_CONC_UGM3: float = Field(ge=0)
    PM25_CONC_UGM3: float = Field(ge=0)
    SO2_CONC_PPB: float = Field(ge=0)
    NO2_MAX_PPB: float = Field(ge=0)
    OZONE_MAX_PPM: float = Field(ge=0)
    PM10_MAX_UGM3: float = Field(ge=0)
    PM25_MAX_UGM3: float = Field(ge=0)
    SO2_MAX_PPB: float = Field(ge=0)


class ProviderMetadata(ProviderResult):
    model_config = ConfigDict(frozen=True, revalidate_instances="always")
    ready: bool = False
    aqi_model_version: Version | None = None
    vulnerability_model_version: Version | None = None
    persona_model_version: Version | None = None
    bundle_version: Version | None = None
    limitations: tuple[str, ...] = ()

    @model_validator(mode="after")
    def require_ready_contract(self) -> "ProviderMetadata":
        if self.ready and any(
            version is None
            for version in (
                self.aqi_model_version,
                self.vulnerability_model_version,
                self.persona_model_version,
                self.bundle_version,
            )
        ):
            raise ValueError("Ready model providers must declare all model and bundle versions.")
        return self


class ModelUnavailableError(Exception):
    """Provider is missing, not initialized or temporarily unavailable."""


class ProviderError(Exception):
    """Inference failed; its exception text must never be returned or logged."""


class ModelProvider(Protocol):
    def load(self) -> None:
        """Initialize once. Cheng Wei owns any actual artifact loading."""
        ...

    def metadata(self) -> ProviderMetadata: ...

    def predict_aqi(self, environment: EnvironmentInput) -> AQIEstimate: ...

    def predict_aqi_batch(self, environments: list[EnvironmentInput]) -> list[AQIEstimate]: ...

    def assess_exposure(self, profile: HealthProfile, estimated_aqi: float) -> ModelAssessment: ...

    def close(self) -> None:
        """Release resources. Never retain profiles, requests or per-user predictions."""
        ...

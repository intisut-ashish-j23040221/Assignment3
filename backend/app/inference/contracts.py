"""Cheng Wei implements this synchronous interface; FastAPI owns HTTP orchestration."""

from datetime import date
from typing import Literal, Protocol

from pydantic import ConfigDict, Field, model_validator

from app.schemas.prediction import (
    AdvisoryResult,
    AQIEstimate,
    GroupId,
    GroupLabel,
    HealthProfile,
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
    bundle_version: Version | None = None
    exposure_groups: dict[GroupId, GroupLabel] = Field(default_factory=dict)
    supports_advisories: bool = True
    limitations: tuple[str, ...] = ()

    @model_validator(mode="after")
    def require_ready_contract(self) -> "ProviderMetadata":
        if self.ready and (
            self.aqi_model_version is None
            or self.bundle_version is None
            or (self.supports_advisories and not self.exposure_groups)
        ):
            raise ValueError(
                "Ready providers must declare versions and groups for supported advisories."
            )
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

    def predict_advisory(
        self, profile: HealthProfile, environment: EnvironmentInput
    ) -> AdvisoryResult: ...

    def close(self) -> None:
        """Release resources. Never retain profiles, requests or per-user predictions."""
        ...

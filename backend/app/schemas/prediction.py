"""Strict stateless prediction/advisory HTTP contracts; success requires a real provider."""

from typing import Annotated, Literal

from pydantic import ConfigDict, Field, StringConstraints

from app.schemas.air_quality import Category, ISODate
from app.schemas.common import APIModel

Version = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$")]
Recommendation = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)
]
AQIValue = Annotated[float, Field(ge=0, le=500)]


class HealthProfile(APIModel):
    """All nine inputs are explicit; no missing condition is interpreted as false."""

    model_config = ConfigDict(frozen=True)
    age_years: int = Field(
        ge=18,
        le=85,
        description="Supported adult request range; no clamping or clinical age-risk prediction.",
    )
    is_female: bool
    is_obese: bool
    has_asthma: bool
    has_copd: bool
    has_heart_disease: bool
    has_hypertension: bool
    has_diabetes: bool
    is_current_smoker: bool


class AQIPredictionRequest(APIModel):
    model_config = ConfigDict(
        json_schema_extra={"examples": [{"location_id": "california", "date": "2021-01-01"}]}
    )
    location_id: str = Field(min_length=1, max_length=64, description="ID from /api/v1/locations.")
    date: ISODate = Field(description="Existing historical date, exactly YYYY-MM-DD.")


class AdvisoryRequest(AQIPredictionRequest):
    # Synthetic documentation input, not a patient record.
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "location_id": "california",
                    "date": "2021-01-01",
                    "profile": {
                        "age_years": 42,
                        "is_female": False,
                        "is_obese": False,
                        "has_asthma": True,
                        "has_copd": False,
                        "has_heart_disease": False,
                        "has_hypertension": False,
                        "has_diabetes": False,
                        "is_current_smoker": False,
                    },
                }
            ]
        }
    )
    profile: HealthProfile


class ProviderResult(APIModel):
    """Revalidate even constructed model instances; do not trust a provider's annotations."""

    model_config = ConfigDict(frozen=True, revalidate_instances="always")


class AQIEstimate(ProviderResult):
    estimated_aqi: AQIValue
    model_version: Version


class GuidanceSource(APIModel):
    id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    url: str = Field(pattern=r"^https://(?:(?:www|document)\.airnow\.gov|www\.epa\.gov)/")


class AdvisoryGuidance(ProviderResult):
    category_aqi: int = Field(
        ge=0, le=500, description="Ceiling of estimated AQI for category only."
    )
    aqi_category: Category
    category_method: Literal["ceiling"] = "ceiling"
    sensitivity_guidance: Literal["general_population", "sensitive_groups"]
    recommendations: list[Recommendation] = Field(min_length=1, max_length=10)
    guidance_kind: Literal["rule_based_airnow"] = "rule_based_airnow"
    guidance_version: Version
    guidance_sources: list[GuidanceSource] = Field(min_length=1)


class HistoricalPredictionResponse(APIModel):
    location_id: str
    date: ISODate
    data_version: str
    data_kind: Literal["processed_historical"] = "processed_historical"
    is_live: Literal[False] = False
    warnings: list[str]


class AQIPredictionResponse(HistoricalPredictionResponse):
    # Captured from the genuine packaged A2 regressor; checked against live inference in tests.
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "location_id": "california",
                    "date": "2021-01-01",
                    "data_version": (
                        "sha256:d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24"
                    ),
                    "data_kind": "processed_historical",
                    "is_live": False,
                    "warnings": [
                        (
                            "Historical same-day estimation from processed pollutant measurements; "
                            "not a live reading or a future forecast."
                        ),
                        (
                            "AQI reconstructs a project-derived historical index from same-day "
                            "processed pollutants; it is not a validated future forecast."
                        ),
                        (
                            "A2 exposure clusters and simulated vulnerability scores are not used "
                            "for advisory guidance; they are not clinically validated risk "
                            "estimates."
                        ),
                    ],
                    "prediction_kind": "historical_same_day_estimate",
                    "estimated_aqi": 61.94636884631777,
                    "reference_aqi": 62,
                    "model_version": "a2-gb-40efcfb95ec28a468",
                }
            ]
        }
    )
    prediction_kind: Literal["historical_same_day_estimate"] = "historical_same_day_estimate"
    estimated_aqi: AQIValue
    reference_aqi: int = Field(ge=0, le=500, description="Comparison only; never a model feature.")
    model_version: Version


class AdvisoryResponse(HistoricalPredictionResponse, AdvisoryGuidance):
    prediction_kind: Literal["historical_advisory_scenario"] = "historical_advisory_scenario"
    estimated_aqi: AQIValue
    model_version: Version

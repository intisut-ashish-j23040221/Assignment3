"""Strict stateless prediction/advisory HTTP contracts; success requires a real provider."""

from typing import Annotated, Literal

from pydantic import ConfigDict, Field, StringConstraints, model_validator

from app.schemas.air_quality import Category, ISODate, PollutantReading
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


class ExposureAdvisoryRequest(APIModel):
    """An explicitly user-entered AQI scenario; it is not an observation or forecast."""

    location_id: Literal["california", "illinois", "new-york", "texas"]
    daily_aqi_exposure: AQIValue
    profile: HealthProfile
    include_model_assessment: bool = Field(
        default=False,
        description=(
            "Run Model 1 and Model 3 for this scenario. Model 2 is not run because AQI is "
            "supplied by the user."
        ),
    )


class ProviderResult(APIModel):
    """Revalidate even constructed model instances; do not trust a provider's annotations."""

    model_config = ConfigDict(frozen=True, revalidate_instances="always")


class AQIEstimate(ProviderResult):
    estimated_aqi: AQIValue
    model_version: Version


class HealthVulnerabilityEstimate(ProviderResult):
    probability: float = Field(ge=0, le=1)
    threshold: float = Field(gt=0, lt=1)
    above_threshold: bool
    target: Literal["VULNERABLE_HEALTH"] = "VULNERABLE_HEALTH"
    interpretation: Literal["self_reported_fair_or_poor_general_health"] = (
        "self_reported_fair_or_poor_general_health"
    )
    model_version: Version

    @model_validator(mode="after")
    def threshold_matches_probability(self) -> "HealthVulnerabilityEstimate":
        if self.above_threshold != (self.probability >= self.threshold):
            raise ValueError("The threshold result must match the probability.")
        return self


class ExposurePersonaEstimate(ProviderResult):
    cluster_id: int = Field(ge=0, le=3)
    severity_rank: int = Field(ge=1, le=4)
    zone: Literal["Green Zone", "Yellow Zone", "Orange Zone", "Red Zone"]
    interaction_index: float = Field(ge=0, le=500)
    assignment_method: Literal["nearest_cluster_centroid"] = "nearest_cluster_centroid"
    model_version: Version


class ModelAssessment(ProviderResult):
    """Descriptive output of Models 1 and 3, not a medical or pollution-harm assessment."""

    health_vulnerability: HealthVulnerabilityEstimate
    exposure_persona: ExposurePersonaEstimate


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
    data_kind: Literal["processed_historical", "seasonal_projection"] = "processed_historical"
    is_live: Literal[False] = False
    warnings: list[str]


class AQIPredictionResponse(HistoricalPredictionResponse):
    # Current packaged model output; checked against live inference in tests.
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "location_id": "california",
                    "date": "2021-01-01",
                    "data_version": (
                        "sha256:ce2791851b01ea9e5528d3c936e0791109c5995b30c7c391a4a2d127a21edcca"
                    ),
                    "data_kind": "processed_historical",
                    "is_live": False,
                    "warnings": [
                        (
                            "Historical same-day estimation from processed pollutant measurements; "
                            "not a live reading or a future forecast."
                        ),
                        (
                            "The AQI index is project-derived from processed pollutant "
                            "measurements and is not an official EPA AQI value."
                        ),
                        (
                            "Model 1 predicts VULNERABLE_HEALTH, a self-reported fair/poor "
                            "general-health target; it does not predict pollution-caused harm or "
                            "diagnose a condition. It uses separate health-survey training data "
                            "and is not retrained from the AQI dataset."
                        ),
                        (
                            "Model 3 was refitted using the 2021–2026 AQI model outputs and "
                            "simulated vulnerability probabilities. New samples are assigned to "
                            "the nearest fitted cluster centroid; personas are descriptive, not "
                            "clinically validated."
                        ),
                    ],
                    "prediction_kind": "historical_same_day_estimate",
                    "estimated_aqi": 61.98191987741626,
                    "reference_aqi": 62,
                    "pollutants": {
                        "pm25": {"mean": 14.94017094017094, "max": 30.9, "unit": "ug/m3"},
                        "pm10": {"mean": 18.82051282051282, "max": 54.0, "unit": "ug/m3"},
                        "no2": {"mean": 9.602201132653061, "max": 36.6, "unit": "ppb"},
                        "o3": {"mean": 0.01983703896103896, "max": 0.044, "unit": "ppm"},
                        "so2": {"mean": 0.594173375, "max": 3.0, "unit": "ppb"},
                    },
                    "baseline_sample_count": 1,
                    "model_version": "a2-gb-eaee2e56effc3b3",
                }
            ]
        }
    )
    prediction_kind: Literal[
        "historical_same_day_estimate",
        "seasonal_climatology_estimate",
        "aqi_history_regression",
    ] = "historical_same_day_estimate"
    estimated_aqi: AQIValue
    reference_aqi: int | None = Field(
        default=None, ge=0, le=500, description="Historical comparison only; never a model feature."
    )
    pollutants: dict[str, PollutantReading]
    baseline_sample_count: int = Field(default=0, ge=0)
    model_version: Version


class AdvisoryResponse(HistoricalPredictionResponse, AdvisoryGuidance):
    prediction_kind: Literal["historical_advisory_scenario", "seasonal_projection_advisory"] = (
        "historical_advisory_scenario"
    )
    estimated_aqi: AQIValue
    pollutants: dict[str, PollutantReading]
    baseline_sample_count: int = Field(ge=0)
    model_version: Version
    model_assessment: ModelAssessment


class ExposureAdvisoryResponse(AdvisoryGuidance):
    location_id: Literal["california", "illinois", "new-york", "texas"]
    exposure_aqi: AQIValue
    prediction_kind: Literal["user_supplied_aqi_scenario"] = "user_supplied_aqi_scenario"
    warnings: list[str]
    model_assessment: ModelAssessment | None = None

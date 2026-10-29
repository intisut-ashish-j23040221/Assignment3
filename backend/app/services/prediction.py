"""Stateless orchestration: fetch genuine data, isolate features, call and validate provider."""

from collections.abc import Callable
from math import isclose
from typing import TypeVar

from pydantic import ValidationError

from app.core.errors import AppError
from app.inference.contracts import EnvironmentInput, ModelUnavailableError
from app.inference.lifecycle import ProviderBinding
from app.schemas.prediction import (
    AdvisoryRequest,
    AdvisoryResponse,
    AQIEstimate,
    AQIPredictionRequest,
    AQIPredictionResponse,
    ExposureAdvisoryRequest,
    ExposureAdvisoryResponse,
    HealthProfile,
    ModelAssessment,
    ProviderResult,
)
from app.services.advisory import (
    ADVISORY_WARNINGS,
    build_exposure_advisory,
    build_guidance,
)
from app.services.historical_data import POLLUTANTS, HistoricalDataService, HistoricalRecord

Result = TypeVar("Result", bound=ProviderResult)
HISTORICAL_WARNING = (
    "Historical same-day estimation from processed pollutant measurements; "
    "not a live reading or a future forecast."
)


class PredictionService:
    def __init__(self, data: HistoricalDataService | None, binding: ProviderBinding) -> None:
        self.data = data
        self.binding = binding

    def _environment(self, location_id: str, record: HistoricalRecord) -> EnvironmentInput:
        # Explicit allowlist: do not pass HistoricalRecord, its model_dump, or a source CSV row.
        features = {}
        for key, mean, peak, unit in record.pollutants:
            mean_column, max_column, expected_unit = POLLUTANTS[key]
            if unit != expected_unit:
                raise AppError(500, "data_mapping_error", "Historical feature units are invalid.")
            features[mean_column] = mean
            features[max_column] = peak
        state = next(loc.name for loc in self.data.manifest.locations if loc.id == location_id)
        return EnvironmentInput(location_id=location_id, state=state, date=record.date, **features)

    def _invoke(self, operation: Callable[[], object], schema: type[Result]) -> Result:
        if self.binding.status != "ready":
            raise AppError(503, "model_unavailable", "No ready model provider is integrated.")
        # Keep both the call and validation inside one shared critical section. A provider
        # must not be able to change a reused mutable result before we take a validated copy.
        with self.binding.lock:
            try:
                raw = operation()
            except ModelUnavailableError:
                raise AppError(
                    503, "model_unavailable", "The model provider is unavailable."
                ) from None
            except Exception:
                # Deliberately discard exception text, context and raw inputs.
                raise AppError(500, "prediction_failed", "Model inference failed.") from None
            try:
                return schema.model_validate(raw)
            except (ValidationError, TypeError, ValueError):
                raise AppError(
                    500, "invalid_model_output", "The model provider returned an invalid result."
                ) from None

    def predict_aqi(self, request: AQIPredictionRequest) -> AQIPredictionResponse:
        if self.data is None:
            raise AppError(503, "data_unavailable", "Approved historical data is unavailable.")
        record = self.data.record_on(request.location_id, request.date)
        environment = self._environment(request.location_id, record)
        result = self._invoke(lambda: self.binding.provider.predict_aqi(environment), AQIEstimate)
        if result.model_version != self.binding.metadata.aqi_model_version:
            raise AppError(500, "invalid_model_output", "The model result version is inconsistent.")
        return AQIPredictionResponse(
            location_id=request.location_id,
            date=record.date,
            data_version=self.data.manifest.version,
            estimated_aqi=result.estimated_aqi,
            reference_aqi=record.aqi,
            model_version=result.model_version,
            warnings=[HISTORICAL_WARNING, *self.binding.metadata.limitations],
        )

    def assess_exposure(self, profile: HealthProfile, estimated_aqi: float) -> ModelAssessment:
        assessment = self._invoke(
            lambda: self.binding.provider.assess_exposure(profile, estimated_aqi),
            ModelAssessment,
        )
        if (
            assessment.health_vulnerability.model_version
            != self.binding.metadata.vulnerability_model_version
            or assessment.exposure_persona.model_version
            != self.binding.metadata.persona_model_version
            or not isclose(
                assessment.exposure_persona.interaction_index,
                assessment.health_vulnerability.probability * estimated_aqi,
                rel_tol=1e-9,
                abs_tol=1e-9,
            )
        ):
            raise AppError(500, "invalid_model_output", "The model assessment is inconsistent.")
        return assessment

    def advisory(self, request: AdvisoryRequest) -> AdvisoryResponse:
        # Reuse the exact validated AQI path; Model 1 receives only the declared profile fields.
        selection = AQIPredictionRequest(location_id=request.location_id, date=request.date)
        estimate = self.predict_aqi(selection)
        guidance = build_guidance(estimate.estimated_aqi, request.profile)
        assessment = self.assess_exposure(request.profile, estimate.estimated_aqi)
        return AdvisoryResponse(
            **guidance.model_dump(),
            location_id=estimate.location_id,
            date=estimate.date,
            data_version=estimate.data_version,
            estimated_aqi=estimate.estimated_aqi,
            model_version=estimate.model_version,
            model_assessment=assessment,
            warnings=[*estimate.warnings, *ADVISORY_WARNINGS],
        )

    def exposure_advisory(self, request: ExposureAdvisoryRequest) -> ExposureAdvisoryResponse:
        guidance = build_exposure_advisory(request)
        if not request.include_model_assessment:
            return guidance
        assessment = self.assess_exposure(request.profile, request.daily_aqi_exposure)
        values = guidance.model_dump()
        values["model_assessment"] = assessment
        values["warnings"] = [
            *guidance.warnings,
            "Model 2 is not used: the AQI exposure value was entered by the user.",
        ]
        return ExposureAdvisoryResponse(**values)

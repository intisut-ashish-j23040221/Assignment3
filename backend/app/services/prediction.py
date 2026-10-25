"""Stateless orchestration: fetch genuine data, isolate features, call and validate provider."""

from collections.abc import Callable
from typing import TypeVar

from pydantic import ValidationError

from app.core.errors import AppError
from app.inference.contracts import EnvironmentInput, ModelUnavailableError
from app.inference.lifecycle import ProviderBinding
from app.schemas.prediction import (
    AdvisoryRequest,
    AdvisoryResponse,
    AdvisoryResult,
    AQIEstimate,
    AQIPredictionRequest,
    AQIPredictionResponse,
    ProviderResult,
)
from app.services.historical_data import POLLUTANTS, HistoricalDataService, HistoricalRecord

Result = TypeVar("Result", bound=ProviderResult)
HISTORICAL_WARNING = (
    "Historical same-day estimation from processed pollutant measurements; "
    "not a live reading or a future forecast."
)


class PredictionService:
    def __init__(self, data: HistoricalDataService, binding: ProviderBinding) -> None:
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

    def advisory(self, request: AdvisoryRequest) -> AdvisoryResponse:
        record = self.data.record_on(request.location_id, request.date)
        environment = self._environment(request.location_id, record)
        if self.binding.status == "ready" and not self.binding.metadata.supports_advisories:
            raise AppError(
                503,
                "advisory_unavailable",
                "Personalized advisories are unavailable: A2 exposure labels and advice "
                "are inconsistent with the trained clusters.",
            )
        result = self._invoke(
            lambda: self.binding.provider.predict_advisory(request.profile, environment),
            AdvisoryResult,
        )
        if (
            result.model_bundle_version != self.binding.metadata.bundle_version
            or self.binding.metadata.exposure_groups.get(result.exposure_group.id)
            != result.exposure_group.label
        ):
            raise AppError(
                500,
                "invalid_model_output",
                "The model result version or exposure group is invalid.",
            )
        return AdvisoryResponse(
            location_id=request.location_id,
            date=record.date,
            data_version=self.data.manifest.version,
            estimated_aqi=result.estimated_aqi,
            health_vulnerability=result.health_vulnerability,
            exposure_group=result.exposure_group,
            recommendations=result.recommendations,
            model_bundle_version=result.model_bundle_version,
            warnings=[
                HISTORICAL_WARNING,
                (
                    "Vulnerability refers to self-reported fair or poor general health, "
                    "not a diagnosis."
                ),
            ],
        )

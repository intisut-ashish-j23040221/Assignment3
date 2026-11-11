"""Stateless orchestration: fetch genuine data, isolate features, call and validate provider."""

from collections.abc import Callable
from datetime import date, timedelta
from math import isclose
from typing import TypeVar

from pydantic import TypeAdapter, ValidationError

from app.core.errors import AppError
from app.inference.contracts import EnvironmentInput, ModelUnavailableError
from app.inference.lifecycle import ProviderBinding
from app.schemas.air_quality import (
    PollutantReading,
    TimelineRecord,
    TimelineResponse,
)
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
    categorize_aqi,
)
from app.services.historical_aqi_regression import (
    AQI_HISTORY_MODEL_VERSION,
    AQI_HISTORY_PROJECTION_WARNING,
    AQIPredictionDate,
    HistoricalAQIRegression,
)
from app.services.historical_data import (
    POLLUTANTS,
    HistoricalDataService,
    SeasonalProfile,
)

Result = TypeVar("Result", bound=ProviderResult)
AQIEstimateList = TypeAdapter(list[AQIEstimate])
HISTORICAL_WARNING = (
    "Historical same-day estimation from processed pollutant measurements; "
    "not a live reading or a future forecast."
)
SEASONAL_PROFILE_PROJECTION_WARNING = (
    "This estimate uses same-calendar-day historical pollutant averages; "
    "it is not a live observation or a validated forecast."
)


class PredictionService:
    def __init__(
        self,
        data: HistoricalDataService | None,
        binding: ProviderBinding,
        historical_aqi_regression: HistoricalAQIRegression | None = None,
    ) -> None:
        self.data = data
        self.binding = binding
        self.historical_aqi_regression = historical_aqi_regression

    def _environment_from_profile(
        self, location_id: str, day: date, profile: SeasonalProfile
    ) -> EnvironmentInput:
        # Explicit allowlist: do not pass HistoricalRecord, its model_dump, or a source CSV row.
        features = {}
        for key, mean, peak, unit in profile.pollutants:
            mean_column, max_column, expected_unit = POLLUTANTS[key]
            if unit != expected_unit:
                raise AppError(500, "data_mapping_error", "Historical feature units are invalid.")
            features[mean_column] = mean
            features[max_column] = peak
        state = next(loc.name for loc in self.data.manifest.locations if loc.id == location_id)
        return EnvironmentInput(location_id=location_id, state=state, date=day, **features)

    @staticmethod
    def _pollutants(profile: SeasonalProfile) -> dict[str, PollutantReading]:
        return {
            key: PollutantReading(mean=mean, max=peak, unit=unit)
            for key, mean, peak, unit in profile.pollutants
        }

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

    def _invoke_many(self, environments: list[EnvironmentInput]) -> list[AQIEstimate]:
        if self.binding.status != "ready":
            raise AppError(503, "model_unavailable", "No ready model provider is integrated.")
        with self.binding.lock:
            try:
                raw = self.binding.provider.predict_aqi_batch(environments)
            except ModelUnavailableError:
                raise AppError(
                    503, "model_unavailable", "The model provider is unavailable."
                ) from None
            except Exception:
                raise AppError(500, "prediction_failed", "Model inference failed.") from None
            try:
                results = AQIEstimateList.validate_python(raw)
                if len(results) != len(environments):
                    raise ValueError("The model returned an unexpected number of predictions.")
                if any(
                    result.model_version != self.binding.metadata.aqi_model_version
                    for result in results
                ):
                    raise ValueError("The model result version is inconsistent.")
                return results
            except (ValidationError, TypeError, ValueError):
                raise AppError(
                    500, "invalid_model_output", "The model provider returned an invalid result."
                ) from None

    def predict_aqi(self, request: AQIPredictionRequest) -> AQIPredictionResponse:
        if self.data is None:
            raise AppError(503, "data_unavailable", "Approved historical data is unavailable.")
        latest = self.data.location_records(request.location_id)[-1]
        if request.date <= latest.date:
            record = self.data.record_on(request.location_id, request.date)
            profile = SeasonalProfile(record.pollutants, 1)
            data_kind = "processed_historical"
            prediction_kind = "historical_same_day_estimate"
            reference_aqi = record.aqi
            warnings = [HISTORICAL_WARNING, *self.binding.metadata.limitations]
        else:
            if request.date < date.today() or request.date > date.today() + timedelta(days=1):
                raise AppError(
                    422,
                    "date_out_of_coverage",
                    "Projected dates are limited to today and tomorrow.",
                )
            profile = self.data.seasonal_profile(request.location_id, request.date)
            data_kind = "seasonal_projection"
            prediction_kind = "seasonal_climatology_estimate"
            reference_aqi = None
            warnings = [
                (
                    AQI_HISTORY_PROJECTION_WARNING
                    if self.historical_aqi_regression is not None
                    else SEASONAL_PROFILE_PROJECTION_WARNING
                ),
                *self.binding.metadata.limitations,
            ]
        if self.historical_aqi_regression is not None and request.date > latest.date:
            regression = self.historical_aqi_regression
            result = self._invoke(
                lambda: regression.predict(request.location_id, request.date),
                AQIEstimate,
            )
            prediction_kind = "aqi_history_regression"
        else:
            environment = self._environment_from_profile(request.location_id, request.date, profile)
            result = self._invoke(
                lambda: self.binding.provider.predict_aqi(environment), AQIEstimate
            )
        expected_model_version = (
            AQI_HISTORY_MODEL_VERSION
            if prediction_kind == "aqi_history_regression"
            else self.binding.metadata.aqi_model_version
        )
        if result.model_version != expected_model_version:
            raise AppError(500, "invalid_model_output", "The model result version is inconsistent.")
        return AQIPredictionResponse(
            location_id=request.location_id,
            date=request.date,
            data_version=self.data.manifest.version,
            data_kind=data_kind,
            prediction_kind=prediction_kind,
            estimated_aqi=result.estimated_aqi,
            reference_aqi=reference_aqi,
            pollutants=self._pollutants(profile),
            baseline_sample_count=profile.sample_count,
            model_version=result.model_version,
            warnings=warnings,
        )

    def timeline(self, location_id: str, start_date: date, end_date: date) -> TimelineResponse:
        if self.data is None:
            raise AppError(503, "data_unavailable", "Approved historical data is unavailable.")
        records = self.data.location_records(location_id)
        if start_date < records[0].date or end_date > date.today():
            raise AppError(
                422,
                "date_out_of_coverage",
                "Timeline dates must fall between dataset coverage and today.",
            )

        selected = [record for record in records if start_date <= record.date <= end_date]
        timeline_items = [
            TimelineRecord(
                location_id=location_id,
                date=record.date,
                aqi=float(record.aqi),
                category=record.category,
                high_aqi_alert=record.high_aqi_alert,
                pollutants=self._pollutants(SeasonalProfile(record.pollutants, 1)),
                data_kind="observed",
                model_version=None,
                reference_aqi=None,
                baseline_sample_count=0,
            )
            for record in selected
        ]

        first_projected = max(start_date, records[-1].date + timedelta(days=1))
        projected_dates: list[date] = []
        if first_projected <= end_date:
            projected_dates = [
                first_projected + timedelta(days=offset)
                for offset in range((end_date - first_projected).days + 1)
            ]
        profiles = [self.data.seasonal_profile(location_id, day) for day in projected_dates]
        if projected_dates and self.binding.status != "ready":
            return TimelineResponse(
                location_id=location_id,
                start_date=start_date,
                end_date=end_date,
                data_version=self.data.manifest.version,
                projection_status="unavailable",
                warnings=["The A2 model provider is not ready; projected rows were not generated."],
                items=timeline_items,
            )
        if self.historical_aqi_regression is not None:
            prediction_dates: list[AQIPredictionDate] = [
                (location_id, day) for day in projected_dates
            ]
            regression = self.historical_aqi_regression
            with self.binding.lock:
                try:
                    raw_estimates = regression.predict_many(prediction_dates)
                except Exception:
                    raise AppError(500, "prediction_failed", "Model inference failed.") from None
                try:
                    estimates = AQIEstimateList.validate_python(raw_estimates)
                    if len(estimates) != len(prediction_dates):
                        raise ValueError("The model returned an unexpected number of predictions.")
                except (ValidationError, TypeError, ValueError):
                    raise AppError(
                        500,
                        "invalid_model_output",
                        "The model provider returned an invalid result.",
                    ) from None
            expected_model_version = AQI_HISTORY_MODEL_VERSION
        else:
            environments = [
                self._environment_from_profile(location_id, day, profile)
                for day, profile in zip(projected_dates, profiles, strict=True)
            ]
            estimates = self._invoke_many(environments) if environments else []
            expected_model_version = self.binding.metadata.aqi_model_version
        for day, profile, estimate in zip(projected_dates, profiles, estimates, strict=True):
            if estimate.model_version != expected_model_version:
                raise AppError(
                    500, "invalid_model_output", "The model result version is inconsistent."
                )
            _, category = categorize_aqi(estimate.estimated_aqi)
            timeline_items.append(
                TimelineRecord(
                    location_id=location_id,
                    date=day,
                    aqi=estimate.estimated_aqi,
                    category=category,
                    high_aqi_alert=estimate.estimated_aqi > 100,
                    pollutants=self._pollutants(profile),
                    data_kind="seasonal_projection",
                    model_version=estimate.model_version,
                    baseline_sample_count=profile.sample_count,
                )
            )
        return TimelineResponse(
            location_id=location_id,
            start_date=start_date,
            end_date=end_date,
            data_version=self.data.manifest.version,
            projection_status="ready" if projected_dates else "not_requested",
            items=timeline_items,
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
        # Model 2 derives AQI; Models 1/3 assess the profile against that same estimate.
        selection = AQIPredictionRequest(location_id=request.location_id, date=request.date)
        estimate = self.predict_aqi(selection)
        guidance = build_guidance(estimate.estimated_aqi, request.profile)
        assessment = self.assess_exposure(request.profile, estimate.estimated_aqi)
        return AdvisoryResponse(
            **guidance.model_dump(),
            location_id=estimate.location_id,
            date=estimate.date,
            data_version=estimate.data_version,
            data_kind=estimate.data_kind,
            prediction_kind=(
                "seasonal_projection_advisory"
                if estimate.data_kind == "seasonal_projection"
                else "historical_advisory_scenario"
            ),
            estimated_aqi=estimate.estimated_aqi,
            pollutants=estimate.pollutants,
            baseline_sample_count=estimate.baseline_sample_count,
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

"""Fit an AQI-only regression model from approved historical daily AQI targets."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date
from functools import lru_cache
from math import cos, pi, sin
from typing import TYPE_CHECKING

from app.schemas.prediction import AQIEstimate

if TYPE_CHECKING:
    from sklearn.ensemble import RandomForestRegressor

AQI_HISTORY_MODEL_VERSION = "aqi-history-rf-2021-2026-v3"
AQI_HISTORY_PROJECTION_WARNING = (
    "This estimate comes from a regression trained on 2021–2026 daily AQI values and "
    "location/calendar patterns; it is not a live reading or validated forecast and does not "
    "use current pollutant or weather measurements."
)
HARMONICS = 4
STATE_BY_LOCATION = {
    "california": "California",
    "illinois": "Illinois",
    "new-york": "New York",
    "texas": "Texas",
}
AQIObservation = tuple[str, date, int]
AQIPredictionDate = tuple[str, date]


def build_aqi_history_features(location_id: str, day: date) -> list[float]:
    """Encode state and repeating calendar patterns without pollutant inputs."""
    if location_id not in STATE_BY_LOCATION:
        raise ValueError("Unsupported location for AQI history prediction.")

    day_of_year = day.timetuple().tm_yday
    phase = 2 * pi * day_of_year / 365.25
    weekday_phase = 2 * pi * day.weekday() / 7
    state_features = [
        float(STATE_BY_LOCATION[location_id] == state)
        for state in ("Illinois", "New York", "Texas")
    ]
    seasonal_features = [
        value
        for harmonic in range(1, HARMONICS + 1)
        for value in (sin(harmonic * phase), cos(harmonic * phase))
    ]
    weekday_features = (sin(weekday_phase), cos(weekday_phase))
    return [*state_features, *seasonal_features, *weekday_features]


@lru_cache(maxsize=4)
def _fit_cached_estimator(
    observations: tuple[AQIObservation, ...],
) -> RandomForestRegressor:
    """Fit and cache the Random Forest estimator keyed by the immutable observation tuple."""
    import numpy as np
    from sklearn.ensemble import RandomForestRegressor

    features = np.asarray(
        [build_aqi_history_features(location_id, day) for location_id, day, _ in observations],
        dtype=float,
    )
    targets = np.asarray([aqi for _, _, aqi in observations], dtype=float)
    estimator = RandomForestRegressor(
        n_estimators=300,
        min_samples_leaf=20,
        max_features=1.0,
        random_state=42,
        n_jobs=-1,
    )
    estimator.fit(features, targets)
    # Use single-threaded online inference to avoid thread-pool dispatch overhead on 1-row calls.
    estimator.n_jobs = 1
    return estimator


class HistoricalAQIRegression:
    """Random Forest AQI regression fitted only to location and calendar patterns."""

    def __init__(self, estimator: RandomForestRegressor, training_sample_count: int) -> None:
        self._estimator = estimator
        self.training_sample_count = training_sample_count

    @classmethod
    def fit(cls, observations: Sequence[AQIObservation]) -> HistoricalAQIRegression:
        if not observations:
            raise ValueError("AQI history is required to fit the regression model.")

        observation_tuple = tuple(observations)
        estimator = _fit_cached_estimator(observation_tuple)
        return cls(estimator, len(observation_tuple))

    def predict_many(self, prediction_dates: Sequence[AQIPredictionDate]) -> list[AQIEstimate]:
        if not prediction_dates:
            return []

        import numpy as np

        features = np.asarray(
            [build_aqi_history_features(location_id, day) for location_id, day in prediction_dates],
            dtype=float,
        )
        predictions = self._estimator.predict(features)
        if predictions.shape != (len(prediction_dates),):
            raise ValueError("AQI history regression returned an unexpected output shape.")
        return [
            AQIEstimate(
                estimated_aqi=float(value),
                model_version=AQI_HISTORY_MODEL_VERSION,
            )
            for value in predictions
        ]

    def predict(self, location_id: str, day: date) -> AQIEstimate:
        return self.predict_many([(location_id, day)])[0]

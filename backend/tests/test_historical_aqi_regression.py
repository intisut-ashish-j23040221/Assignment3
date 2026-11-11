"""Temporal validation for the AQI-only projection model."""

from datetime import date

import pytest

pytest.importorskip("numpy", reason="Install requirements-model.lock for AQI regression tests")
pytest.importorskip("sklearn", reason="Install requirements-model.lock for AQI regression tests")

from app.core.config import BACKEND_DIR
from app.services.historical_aqi_regression import (
    AQI_HISTORY_MODEL_VERSION,
    HistoricalAQIRegression,
    build_aqi_history_features,
)
from app.services.historical_data import HistoricalDataService, load_manifest

CSV = BACKEND_DIR / "assets/data/processed_daily_aqi_2021_2026.csv"


def test_aqi_history_regression_generalizes_to_held_out_2026() -> None:
    from sklearn.metrics import mean_absolute_error

    data = HistoricalDataService.load(CSV, load_manifest())
    observations = [
        (location_id, record.date, record.aqi)
        for location_id, records in data.records.items()
        for record in records
    ]
    train = [row for row in observations if row[1].year < 2026]
    holdout = [row for row in observations if row[1].year == 2026]

    model = HistoricalAQIRegression.fit(train)
    predictions = model.predict_many([(location_id, day) for location_id, day, _ in holdout])
    model_mae = mean_absolute_error(
        [aqi for _, _, aqi in holdout],
        [estimate.estimated_aqi for estimate in predictions],
    )
    baseline_values: dict[tuple[str, int], list[int]] = {}
    for location_id, day, aqi in train:
        baseline_values.setdefault((location_id, day.timetuple().tm_yday), []).append(aqi)
    baseline_predictions = [
        sum(baseline_values[(location_id, day.timetuple().tm_yday)])
        / len(baseline_values[(location_id, day.timetuple().tm_yday)])
        for location_id, day, _ in holdout
    ]
    baseline_mae = mean_absolute_error([aqi for _, _, aqi in holdout], baseline_predictions)

    assert model.training_sample_count == len(train) == 7304
    assert len(predictions) == len(holdout) == 540
    assert all(0 <= estimate.estimated_aqi <= 500 for estimate in predictions)
    assert all(estimate.model_version == AQI_HISTORY_MODEL_VERSION for estimate in predictions)
    assert model_mae < baseline_mae


def test_aqi_history_regression_validates_inputs_and_empty_batches() -> None:
    day = date(2026, 11, 1)
    features = build_aqi_history_features("california", day)
    model = HistoricalAQIRegression.fit([("california", date(2021, 1, 1), 62)])

    assert len(features) == 13
    assert model.predict_many([]) == []
    with pytest.raises(ValueError, match="Unsupported location"):
        build_aqi_history_features("unknown", day)
    with pytest.raises(ValueError, match="AQI history is required"):
        HistoricalAQIRegression.fit([])

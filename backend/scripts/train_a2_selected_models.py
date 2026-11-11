"""Retrain the AQI regressor and exposure clusters from the packaged 2021–2026 data.

The health-vulnerability classifier is intentionally retained: it uses separately labeled
health-survey records and cannot be trained from pollutant/AQI rows.
"""

import argparse
import hashlib
import json
import warnings
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.cluster import AgglomerativeClustering
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.metrics import (
    calinski_harabasz_score,
    davies_bouldin_score,
    mean_absolute_error,
    mean_squared_error,
    r2_score,
    silhouette_score,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from app.core.config import BACKEND_DIR
from app.inference.a2_aqi import FEATURES as AQI_FEATURES
from app.inference.a2_aqi import PERSONA_FEATURES, RUNTIME_VERSIONS

RANDOM_STATE = 42
CLUSTER_ZONES = ("Green Zone", "Yellow Zone", "Orange Zone", "Red Zone")
DEFAULT_AQI_DATA = BACKEND_DIR / "assets/data/processed_daily_aqi_2021_2026.csv"
DEFAULT_OUTPUT_DIR = BACKEND_DIR / ".cache/trained_2021_2026"
AQI_DATA_SHA256 = "ce2791851b01ea9e5528d3c936e0791109c5995b30c7c391a4a2d127a21edcca"
AQI_MODEL_PATH = DEFAULT_OUTPUT_DIR / "daily_aqi_regressor.joblib"
CLASSIFIER_PATH = BACKEND_DIR / "assets/models/model1_vulnerability_gbc.joblib"


def _aqi_features(path: Path) -> tuple[pd.DataFrame, pd.Series, pd.Series]:
    frame = pd.read_csv(path)
    if "DATE" not in frame or "STATE" not in frame or "DAILY_AQI" not in frame:
        raise ValueError("The AQI dataset must contain DATE, STATE and DAILY_AQI columns.")
    frame["DATE"] = pd.to_datetime(frame["DATE"], errors="raise")
    frame["MONTH"] = frame["DATE"].dt.month
    frame["DAY_OF_WEEK"] = frame["DATE"].dt.dayofweek
    frame["DAY_OF_YEAR"] = frame["DATE"].dt.dayofyear
    frame["IS_WEEKEND"] = (frame["DAY_OF_WEEK"] >= 5).astype(int)
    encoded = pd.get_dummies(frame, columns=["STATE"], drop_first=True, dtype=int)
    missing = set(AQI_FEATURES) - set(encoded.columns)
    if missing:
        raise ValueError("The AQI dataset is missing required model features.")
    features = encoded.loc[:, list(AQI_FEATURES)]
    target = pd.to_numeric(encoded["DAILY_AQI"], errors="raise")
    dates = frame["DATE"]
    if (
        features.isna().any().any()
        or target.isna().any()
        or not np.isfinite(features.to_numpy(dtype=float)).all()
        or not target.between(0, 500).all()
    ):
        raise ValueError("The AQI dataset contains invalid model values.")
    return features, target, dates


def _new_regressor() -> Pipeline:
    return Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "gb",
                GradientBoostingRegressor(
                    learning_rate=0.1,
                    max_depth=5,
                    n_estimators=150,
                    random_state=RANDOM_STATE,
                ),
            ),
        ]
    )


def _build_persona_artifact(model: Pipeline, aqi_features: pd.DataFrame) -> tuple[dict, dict]:
    predicted_aqi_pool = np.clip(model.predict(aqi_features), 0.0, 500.0)
    rng = np.random.RandomState(RANDOM_STATE)
    probability_pool = rng.beta(a=2.0, b=5.0, size=25_000)
    sampled_aqi = rng.choice(predicted_aqi_pool, size=25_000, replace=True)
    cohort = pd.DataFrame(
        {
            PERSONA_FEATURES[0]: probability_pool,
            PERSONA_FEATURES[1]: sampled_aqi,
        }
    )
    cohort[PERSONA_FEATURES[2]] = cohort[PERSONA_FEATURES[0]] * cohort[PERSONA_FEATURES[1]]
    training = cohort.sample(n=5_000, random_state=RANDOM_STATE).reset_index(drop=True)

    scaler = StandardScaler()
    scaled = scaler.fit_transform(training.loc[:, list(PERSONA_FEATURES)])
    estimator = AgglomerativeClustering(n_clusters=4, linkage="average")
    labels = estimator.fit_predict(scaled)
    centroids = np.stack([scaled[labels == cluster_id].mean(axis=0) for cluster_id in range(4)])
    cluster_order = sorted(
        range(4),
        key=lambda cluster_id: float(
            training.loc[labels == cluster_id, PERSONA_FEATURES[2]].mean()
        ),
    )
    zone_by_cluster = {
        cluster_id: {"severity_rank": rank, "zone": CLUSTER_ZONES[rank - 1]}
        for rank, cluster_id in enumerate(cluster_order, start=1)
    }
    metrics = {
        "silhouette": float(silhouette_score(scaled, labels)),
        "davies_bouldin": float(davies_bouldin_score(scaled, labels)),
        "calinski_harabasz": float(calinski_harabasz_score(scaled, labels)),
    }
    return (
        {
            "scaler": scaler,
            "estimator": estimator,
            "centroids_scaled": centroids,
            "zone_by_cluster": zone_by_cluster,
            "features": PERSONA_FEATURES,
            "metrics": metrics,
        },
        metrics,
    )


def train(aqi_data: Path, output_dir: Path) -> dict:
    from importlib.metadata import version

    for package, expected in RUNTIME_VERSIONS.items():
        if version(package) != expected:
            raise RuntimeError(f"Unexpected {package} runtime version.")

    data_bytes = aqi_data.read_bytes()
    if hashlib.sha256(data_bytes).hexdigest() != AQI_DATA_SHA256:
        raise ValueError("The AQI dataset checksum does not match the approved 2021–2026 data.")
    features, target, dates = _aqi_features(aqi_data)
    test_year = int(dates.dt.year.max())
    train_mask = dates.dt.year < test_year
    test_mask = dates.dt.year == test_year
    if not train_mask.any() or not test_mask.any():
        raise ValueError("At least two years of AQI history are required for temporal validation.")

    validation_model = _new_regressor()
    validation_model.fit(features.loc[train_mask], target.loc[train_mask])
    validation_predictions = validation_model.predict(features.loc[test_mask])
    validation_metrics = {
        "test_year": test_year,
        "test_rows": int(test_mask.sum()),
        "mae": float(mean_absolute_error(target.loc[test_mask], validation_predictions)),
        "rmse": float(np.sqrt(mean_squared_error(target.loc[test_mask], validation_predictions))),
        "r2": float(r2_score(target.loc[test_mask], validation_predictions)),
    }

    model = _new_regressor()
    model.fit(features, target)
    persona, persona_metrics = _build_persona_artifact(model, features)

    if not CLASSIFIER_PATH.is_file():
        raise FileNotFoundError("The existing health-vulnerability classifier is unavailable.")
    classifier_bytes = CLASSIFIER_PATH.read_bytes()
    from app.inference.a2_aqi import VULNERABILITY_ARTIFACT_SHA256

    if hashlib.sha256(classifier_bytes).hexdigest() != VULNERABILITY_ARTIFACT_SHA256:
        raise RuntimeError("The health-vulnerability classifier checksum does not match.")

    output_dir.mkdir(parents=True, exist_ok=True)
    regressor_path = output_dir / "daily_aqi_regressor.joblib"
    persona_path = output_dir / "multimodal_agglomerative.joblib"
    output_classifier_path = output_dir / "model1_vulnerability_gbc.joblib"
    if output_classifier_path.resolve() != CLASSIFIER_PATH.resolve():
        output_classifier_path.write_bytes(classifier_bytes)
    joblib.dump(model, regressor_path)
    joblib.dump(persona, persona_path)
    return {
        "dataset_sha256": hashlib.sha256(data_bytes).hexdigest(),
        "dataset_rows": int(len(target)),
        "dataset_start_date": dates.min().date().isoformat(),
        "dataset_end_date": dates.max().date().isoformat(),
        "features": list(AQI_FEATURES),
        "temporal_validation": validation_metrics,
        "regressor_training_rows": int(len(target)),
        "persona_training_rows": 5_000,
        "persona_generated_rows": 25_000,
        "persona_metrics": persona_metrics,
        "regressor_sha256": hashlib.sha256(regressor_path.read_bytes()).hexdigest(),
        "persona_sha256": hashlib.sha256(persona_path.read_bytes()).hexdigest(),
        "health_classifier_sha256": hashlib.sha256(classifier_bytes).hexdigest(),
        "health_classifier_retrained": False,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--aqi-data", type=Path, default=DEFAULT_AQI_DATA)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    args = parser.parse_args()
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        print(json.dumps(train(args.aqi_data, args.output_dir), indent=2))


if __name__ == "__main__":
    main()

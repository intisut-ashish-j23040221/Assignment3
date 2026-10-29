"""Rebuild selected A2 models 1 and 3 from processed A2 data.

The AQI regressor remains the verified packaged artifact. Supply the processed health CSV
from Assignment 2; no source datasets are copied into this repository.
"""

import argparse
import hashlib
import io
import json
import warnings
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.cluster import AgglomerativeClustering
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    calinski_harabasz_score,
    davies_bouldin_score,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
    silhouette_score,
)
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

from app.core.config import BACKEND_DIR
from app.inference.a2_aqi import (
    ARTIFACT_PATH,
    ARTIFACT_SHA256,
    RUNTIME_VERSIONS,
)
from app.inference.a2_aqi import (
    FEATURES as AQI_FEATURES,
)

HEALTH_FEATURES = (
    "AGE_YEARS",
    "IS_FEMALE",
    "IS_OBESE",
    "HAS_ASTHMA",
    "HAS_COPD",
    "HAS_HEART_DISEASE",
    "HAS_HYPERTENSION",
    "HAS_DIABETES",
    "IS_CURRENT_SMOKER",
)
PERSONA_FEATURES = (
    "Vulnerability_p_hat",
    "Predicted_DAILY_AQI",
    "Interaction_Risk_Index",
)
RANDOM_STATE = 42
VULNERABILITY_THRESHOLD = 0.20
CLUSTER_ZONES = ("Green Zone", "Yellow Zone", "Orange Zone", "Red Zone")
DEFAULT_HEALTH_DATA = Path("processed_health_data_2021_2023.csv")
DEFAULT_AQI_DATA = BACKEND_DIR / "assets/data/processed_daily_aqi_2021_2023.csv"
DEFAULT_OUTPUT_DIR = BACKEND_DIR / "assets/models"


def _read_verified_regressor():
    data = ARTIFACT_PATH.read_bytes()
    if hashlib.sha256(data).hexdigest() != ARTIFACT_SHA256:
        raise RuntimeError("The packaged AQI regressor checksum does not match.")
    for package, expected in RUNTIME_VERSIONS.items():
        from importlib.metadata import version

        if version(package) != expected:
            raise RuntimeError(f"Unexpected {package} runtime version.")
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        model = joblib.load(io.BytesIO(data))
    return model


def _aqi_features(path: Path) -> tuple[pd.DataFrame, pd.Series]:
    frame = pd.read_csv(path)
    if "DATE" not in frame or "STATE" not in frame:
        raise ValueError("The AQI dataset must contain DATE and STATE columns.")
    frame["DATE"] = pd.to_datetime(frame["DATE"], errors="raise")
    frame["MONTH"] = frame["DATE"].dt.month
    frame["DAY_OF_WEEK"] = frame["DATE"].dt.dayofweek
    frame["DAY_OF_YEAR"] = frame["DATE"].dt.dayofyear
    frame["IS_WEEKEND"] = (frame["DAY_OF_WEEK"] >= 5).astype(int)
    encoded = pd.get_dummies(frame, columns=["STATE"], drop_first=True, dtype=int)
    features = encoded.loc[:, list(AQI_FEATURES)]
    target = encoded["DAILY_AQI"]
    if features.isna().any().any() or target.isna().any():
        raise ValueError("The AQI dataset contains missing model values.")
    return features, target


def _build_persona_artifact(model2, aqi_data: Path) -> tuple[dict, dict]:
    aqi_features, _ = _aqi_features(aqi_data)
    predicted_aqi_pool = np.clip(model2.predict(aqi_features), 0.0, 500.0)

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
    artifact = {
        "scaler": scaler,
        "estimator": estimator,
        "centroids_scaled": centroids,
        "zone_by_cluster": zone_by_cluster,
        "features": PERSONA_FEATURES,
        "metrics": metrics,
    }
    return artifact, metrics


def train(health_data: Path, aqi_data: Path, output_dir: Path) -> dict:
    health_bytes = health_data.read_bytes()
    health = pd.read_csv(io.BytesIO(health_bytes))
    missing_columns = set(HEALTH_FEATURES + ("VULNERABLE_HEALTH",)) - set(health.columns)
    if missing_columns:
        raise ValueError("The health dataset is missing required model columns.")
    x = health.loc[:, list(HEALTH_FEATURES)]
    y = health["VULNERABLE_HEALTH"].astype(int)
    if x.isna().any().any() or y.isna().any() or not set(y.unique()).issubset({0, 1}):
        raise ValueError("The health dataset contains invalid model values.")

    x_train, x_temp, y_train, y_temp = train_test_split(
        x,
        y,
        test_size=0.30,
        random_state=RANDOM_STATE,
        stratify=y,
    )
    x_val, x_test, y_val, y_test = train_test_split(
        x_temp,
        y_temp,
        test_size=0.50,
        random_state=RANDOM_STATE,
        stratify=y_temp,
    )
    base = GradientBoostingClassifier(
        learning_rate=0.1,
        max_depth=2,
        n_estimators=150,
        min_samples_leaf=20,
        random_state=RANDOM_STATE,
    )
    classifier = CalibratedClassifierCV(estimator=base, method="isotonic", cv=5)
    classifier.fit(x_train, y_train)
    probabilities = classifier.predict_proba(x_test)[:, list(classifier.classes_).index(1)]
    binary = probabilities >= VULNERABILITY_THRESHOLD
    health_metrics = {
        "test_rows": int(len(y_test)),
        "roc_auc": float(roc_auc_score(y_test, probabilities)),
        "brier": float(brier_score_loss(y_test, probabilities)),
        "pr_auc": float(average_precision_score(y_test, probabilities)),
        "precision_at_0_20": float(precision_score(y_test, binary, zero_division=0)),
        "recall_at_0_20": float(recall_score(y_test, binary, zero_division=0)),
        "f1_at_0_20": float(f1_score(y_test, binary, zero_division=0)),
        "validation_rows": int(len(y_val)),
        "validation_roc_auc": float(
            roc_auc_score(
                y_val,
                classifier.predict_proba(x_val)[:, list(classifier.classes_).index(1)],
            )
        ),
    }

    model2 = _read_verified_regressor()
    aqi_features, aqi_target = _aqi_features(aqi_data)
    _, aqi_temp, _, target_temp = train_test_split(
        aqi_features, aqi_target, test_size=0.30, random_state=RANDOM_STATE
    )
    _, aqi_test, _, target_test = train_test_split(
        aqi_temp, target_temp, test_size=0.50, random_state=RANDOM_STATE
    )
    aqi_prediction = model2.predict(aqi_test)
    aqi_metrics = {
        "test_rows": int(len(target_test)),
        "mae": float(np.mean(np.abs(target_test - aqi_prediction))),
        "rmse": float(np.sqrt(np.mean(np.square(target_test - aqi_prediction)))),
        "r2": float(model2.score(aqi_test, target_test)),
    }

    persona, persona_metrics = _build_persona_artifact(model2, aqi_data)
    output_dir.mkdir(parents=True, exist_ok=True)
    classifier_path = output_dir / "model1_vulnerability_gbc.joblib"
    persona_path = output_dir / "multimodal_agglomerative.joblib"
    joblib.dump(classifier, classifier_path)
    joblib.dump(persona, persona_path)
    report = {
        "health_data_sha256": hashlib.sha256(health_bytes).hexdigest(),
        "health_rows": int(len(health)),
        "health_classifier_test": health_metrics,
        "aqi_data_sha256": hashlib.sha256(aqi_data.read_bytes()).hexdigest(),
        "aqi_regressor_test": aqi_metrics,
        "persona_training_rows": 5_000,
        "persona_generated_rows": 25_000,
        "persona_metrics": persona_metrics,
        "classifier_sha256": hashlib.sha256(classifier_path.read_bytes()).hexdigest(),
        "persona_sha256": hashlib.sha256(persona_path.read_bytes()).hexdigest(),
    }
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--health-data", type=Path, default=DEFAULT_HEALTH_DATA)
    parser.add_argument("--aqi-data", type=Path, default=DEFAULT_AQI_DATA)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    args = parser.parse_args()
    print(json.dumps(train(args.health_data, args.aqi_data, args.output_dir), indent=2))


if __name__ == "__main__":
    main()

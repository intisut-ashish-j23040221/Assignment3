"""Reproduce numerical evidence from the hash-identified A2 archive, without training.

Run with .venv-model Python. This script does not import FastAPI/provider feature helpers,
so its vectorized feature reconstruction independently checks the integration implementation.
Only test fixtures supply synthetic health profiles; no submitted profiles are accepted or stored.
"""

import argparse
import hashlib
import io
import json
import platform
import warnings
from importlib.metadata import version
from pathlib import Path
from zipfile import ZipFile

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import (
    brier_score_loss,
    mean_absolute_error,
    mean_squared_error,
    r2_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parents[1]


def audit(archive: Path) -> dict:
    manifest = json.loads((ROOT / "assets/models/provenance.json").read_text())
    content = archive.read_bytes()
    if hashlib.sha256(content).hexdigest() != manifest["archive_sha256"]:
        raise ValueError("Archive checksum differs from the investigated A2 baseline.")
    with ZipFile(io.BytesIO(content)) as source:
        members = {}
        for name, checksum in manifest["members"].items():
            data = source.read(manifest["archive_prefix"] + name)
            if hashlib.sha256(data).hexdigest() != checksum:
                raise ValueError("Source member checksum differs.")
            members[name] = data
    # Fixed, verified bytes only. Never deserialize an uploaded/client-selected pickle.
    reg = joblib.load(io.BytesIO(members["models/daily_aqi_regressor.joblib"]))
    clf = joblib.load(io.BytesIO(members["models/model1_vulnerability.joblib"]))
    pkg = joblib.load(io.BytesIO(members["models/multimodal_kmeans.joblib"]))
    df = pd.read_csv(io.BytesIO(members["processed_data/processed_daily_aqi_2021_2023.csv"]))
    health = pd.read_csv(io.BytesIO(members["processed_data/processed_health_data_2021_2023.csv"]))
    # Original 02_AQI_regression.ipynb feature engineering, with no fabricated inputs.
    df["DATE"] = pd.to_datetime(df.DATE)
    df["MONTH"] = df.DATE.dt.month
    df["DAY_OF_WEEK"] = df.DATE.dt.dayofweek
    df["DAY_OF_YEAR"] = df.DATE.dt.dayofyear
    df["IS_WEEKEND"] = (df.DAY_OF_WEEK >= 5).astype(int)
    encoded = pd.get_dummies(df, columns=["STATE"], drop_first=True, dtype=int)
    excluded = {"DATE", "DAILY_AQI", "AQI_CATEGORY", "HIGH_AQI_ALERT", "STIEB_AQHI"}
    columns = [column for column in encoded if column not in excluded]
    assert columns == reg.feature_names_in_.tolist()
    x = encoded[columns]
    all_predictions = reg.predict(x)
    assert np.isfinite(all_predictions).all()
    assert ((all_predictions >= 0) & (all_predictions <= 500)).all()
    np.testing.assert_array_equal(all_predictions, reg.predict(x))
    anchors = json.loads((ROOT / "tests/fixtures/a2_aqi_reference.json").read_text())
    for case in anchors["cases"]:
        mask = (df.STATE == case["state"]) & (df.DATE == pd.Timestamp(case["date"]))
        assert mask.sum() == 1
        value = float(reg.predict(x.loc[mask])[0])
        assert abs(value - case["prediction"]) <= anchors["absolute_tolerance"]
    _, temp, _, target = train_test_split(x, df.DAILY_AQI, test_size=0.30, random_state=42)
    _, test, _, truth = train_test_split(temp, target, test_size=0.50, random_state=42)
    predicted = reg.predict(test)
    report = {
        "environment": {
            "python": platform.python_version(),
            **{
                name: version(name)
                for name in ["scikit-learn", "numpy", "pandas", "scipy", "joblib"]
            },
        },
        "classes": {
            "aqi_pipeline": [type(step).__name__ for _, step in reg.steps],
            "classifier": type(clf).__name__,
            "health_estimator": type(clf.estimator).__name__,
            "calibration_method": clf.method,
            "health_classes": clf.classes_.tolist(),
            "clustering": type(pkg["kmeans"]).__name__,
        },
        "aqi_features": columns,
        "aqi_all_rows": {
            "count": len(x),
            "min": float(all_predictions.min()),
            "max": float(all_predictions.max()),
            "repeat_max_difference": 0.0,
        },
        "aqi_reconstructed_test_split": {
            "count": len(truth),
            "mae": mean_absolute_error(truth, predicted),
            "rmse": float(np.sqrt(mean_squared_error(truth, predicted))),
            "r2": r2_score(truth, predicted),
        },
    }
    assert clf.classes_.tolist() == [0, 1]
    positive_column = list(clf.classes_).index(1)
    xh = health[clf.feature_names_in_]
    yh = health.VULNERABLE_HEALTH.astype(int)
    _, temp, _, target = train_test_split(xh, yh, test_size=0.30, random_state=42, stratify=yh)
    _, test, _, truth = train_test_split(
        temp, target, test_size=0.50, random_state=42, stratify=target
    )
    probabilities = clf.predict_proba(test)[:, positive_column]
    assert np.isfinite(probabilities).all() and ((probabilities >= 0) & (probabilities <= 1)).all()
    np.testing.assert_array_equal(probabilities, clf.predict_proba(test)[:, positive_column])
    report["classifier_reconstructed_test_split"] = {
        "count": len(truth),
        "auc": roc_auc_score(truth, probabilities),
        "brier": brier_score_loss(truth, probabilities),
        "min": float(probabilities.min()),
        "max": float(probabilities.max()),
    }
    test_cases = json.loads((ROOT / "tests/fixtures/a2_health_cluster_reference.json").read_text())
    for case in test_cases["cases"]:
        profile = pd.DataFrame([case["profile"]], columns=clf.feature_names_in_)
        probability = float(clf.predict_proba(profile)[0, positive_column])
        mask = (df.STATE == case["historical_state"]) & (
            df.DATE == pd.Timestamp(case["historical_date"])
        )
        aqi = float(reg.predict(x.loc[mask])[0])
        assert abs(aqi - case["aqi"]) <= 1e-9
        assert abs(probability - case["probability"]) <= 1e-12
        vector = pd.DataFrame([[probability, aqi, probability * aqi]], columns=pkg["features"])
        cluster = int(pkg["kmeans"].predict(pkg["scaler"].transform(vector))[0])
        assert cluster == case["cluster_id"]
    report["synthetic_health_reference_cases_passed"] = len(test_cases["cases"])
    centers = pkg["scaler"].inverse_transform(pkg["kmeans"].cluster_centers_)
    mapping = json.loads(members["models/exposure_group_map.json"])
    for cid, center in enumerate(centers):
        entry = mapping[str(cid)]
        expected = [
            entry[k]
            for k in ["Mean_Vulnerability_pHat", "Mean_Predicted_AQI", "Mean_Interaction_Index"]
        ]
        assert all(
            abs(a - b) <= tol
            for a, b, tol in zip(center, expected, [0.00005, 0.05, 0.005], strict=True)
        )
    report["cluster_centroids"] = centers.tolist()
    report["advisory_status"] = "unavailable: source labels contradict centroid interpretation"
    report["limitations"] = [
        "Original random splits reconstructed; not a new independent accuracy evaluation.",
        "AQI metrics do not reproduce the stronger recorded notebook numbers.",
        "Cluster training used Beta(2,5) vulnerability draws, not linked health outcomes.",
        "Numerical repeatability does not validate personalized advice or future forecasts.",
    ]
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, required=True)
    arguments = parser.parse_args()
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        print(json.dumps(audit(arguments.archive), indent=2))

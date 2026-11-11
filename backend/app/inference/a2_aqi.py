"""Checked runtime for the three selected Assignment 2 model families.

Model 3 is average-linkage Agglomerative clustering; new samples use the documented
nearest-cluster-centroid extension because sklearn's estimator has no predict method.
"""

import hashlib
import io
import warnings
from datetime import date, timedelta
from importlib.metadata import version
from pathlib import Path

from app.core.config import BACKEND_DIR
from app.inference.contracts import EnvironmentInput, ModelUnavailableError, ProviderMetadata
from app.schemas.prediction import (
    AQIEstimate,
    ExposurePersonaEstimate,
    HealthProfile,
    HealthVulnerabilityEstimate,
    ModelAssessment,
)

ARTIFACT_SHA256 = "eaee2e56effc3b312ce0ca75b55f35aca6c661975da29648fc247cedb736612e"
MODEL_VERSION = "a2-gb-eaee2e56effc3b3"
BUNDLE_VERSION = "a2-latest-2021-2026-three-models-v2"
ARTIFACT_PATH = BACKEND_DIR / "assets/models/daily_aqi_regressor.joblib"
VULNERABILITY_ARTIFACT_SHA256 = "9a84107e8c739dbd0a2a6db2917849129f785adaaad1f3dc558fc9e22df843bb"
VULNERABILITY_MODEL_VERSION = "a2-gbc-isotonic-9a84107e8c73"
VULNERABILITY_ARTIFACT_PATH = BACKEND_DIR / "assets/models/model1_vulnerability_gbc.joblib"
PERSONA_ARTIFACT_SHA256 = "77dcd2138c63ecdad9e4012f2fe3de86169373be0995ec85d2d44213925835b7"
PERSONA_MODEL_VERSION = "a2-agglomerative-77dcd2138c63"
PERSONA_ARTIFACT_PATH = BACKEND_DIR / "assets/models/multimodal_agglomerative.joblib"
RUNTIME_VERSIONS = {
    "scikit-learn": "1.9.1",
    "numpy": "2.4.6",
    "pandas": "3.0.3",
    "scipy": "1.18.1",
    "joblib": "1.6.0",
}
POLLUTANT_FEATURES = (
    "NO2_CONC_PPB",
    "OZONE_CONC_PPM",
    "PM10_CONC_UGM3",
    "PM25_CONC_UGM3",
    "SO2_CONC_PPB",
    "NO2_MAX_PPB",
    "OZONE_MAX_PPM",
    "PM10_MAX_UGM3",
    "PM25_MAX_UGM3",
    "SO2_MAX_PPB",
)
FEATURES = POLLUTANT_FEATURES + (
    "MONTH",
    "DAY_OF_WEEK",
    "DAY_OF_YEAR",
    "IS_WEEKEND",
    "STATE_Illinois",
    "STATE_New York",
    "STATE_Texas",
)
STATES = {
    "california": "California",
    "illinois": "Illinois",
    "new-york": "New York",
    "texas": "Texas",
}
LIMITATIONS = (
    "The AQI index is project-derived from processed pollutant measurements and is not an official "
    "EPA AQI value.",
    "Model 1 predicts VULNERABLE_HEALTH, a self-reported fair/poor general-health target; it does "
    "not predict pollution-caused harm or diagnose a condition. It uses separate health-survey "
    "training data and is not retrained from the AQI dataset.",
    "Model 3 was refitted using the 2021–2026 AQI model outputs and simulated vulnerability "
    "probabilities. New samples are assigned to the nearest fitted cluster centroid; personas are "
    "descriptive, not clinically validated.",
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
VULNERABILITY_THRESHOLD = 0.20


class ModelArtifactError(ModelUnavailableError):
    """Missing or changed artifact; never substitute another file."""


class ModelCompatibilityError(ModelUnavailableError):
    """Runtime or serialized feature/class contract differs from the verified baseline."""


def build_features(environment: EnvironmentInput) -> dict[str, float | int]:
    """Use native units and selected historical state/date, preserving training column order."""
    if (
        STATES[environment.location_id] != environment.state
        or environment.date < date(2021, 1, 1)
        or environment.date > date.today() + timedelta(days=1)
    ):
        raise ValueError("Environment is outside the supported location/date domain.")
    features = {name: getattr(environment, name) for name in POLLUTANT_FEATURES}
    for mean, peak in zip(POLLUTANT_FEATURES[:5], POLLUTANT_FEATURES[5:], strict=True):
        if features[mean] > features[peak]:
            raise ValueError("Pollutant mean exceeds its historical maximum.")
    day = environment.date
    features.update(
        MONTH=day.month,
        DAY_OF_WEEK=day.weekday(),
        DAY_OF_YEAR=day.timetuple().tm_yday,
        IS_WEEKEND=int(day.weekday() >= 5),
    )
    # California is the dropped baseline in pandas.get_dummies(..., drop_first=True).
    features.update(
        {
            f"STATE_{state}": int(environment.state == state)
            for state in ("Illinois", "New York", "Texas")
        }
    )
    return features


class A2AQIProvider:
    def __init__(
        self,
        artifact_path: Path = ARTIFACT_PATH,
        vulnerability_artifact_path: Path = VULNERABILITY_ARTIFACT_PATH,
        persona_artifact_path: Path = PERSONA_ARTIFACT_PATH,
    ) -> None:
        self.artifact_path = artifact_path
        self.vulnerability_artifact_path = vulnerability_artifact_path
        self.persona_artifact_path = persona_artifact_path
        self._model = None
        self._vulnerability_model = None
        self._persona_model = None

    def load(self) -> None:
        if (
            self._model is not None
            and self._vulnerability_model is not None
            and self._persona_model is not None
        ):
            return
        artifacts = (
            (self.artifact_path, ARTIFACT_SHA256),
            (self.vulnerability_artifact_path, VULNERABILITY_ARTIFACT_SHA256),
            (self.persona_artifact_path, PERSONA_ARTIFACT_SHA256),
        )
        artifact_bytes = []
        for path, expected_hash in artifacts:
            try:
                data = path.read_bytes()
            except OSError:
                raise ModelArtifactError("A required A2 model artifact is unavailable.") from None
            if hashlib.sha256(data).hexdigest() != expected_hash:
                raise ModelArtifactError("An A2 model artifact checksum does not match.")
            artifact_bytes.append(data)

        # Verify every hash before deserializing any packaged model.
        for package, expected in RUNTIME_VERSIONS.items():
            if version(package) != expected:
                raise ModelCompatibilityError("Install requirements-model.lock in Python 3.13.")
        import joblib
        import numpy as np
        from sklearn.calibration import CalibratedClassifierCV
        from sklearn.cluster import AgglomerativeClustering
        from sklearn.ensemble import GradientBoostingClassifier, GradientBoostingRegressor
        from sklearn.pipeline import Pipeline
        from sklearn.preprocessing import StandardScaler
        from sklearn.utils.validation import check_is_fitted

        with warnings.catch_warnings():
            warnings.simplefilter("error")
            model = joblib.load(io.BytesIO(artifact_bytes[0]))
            vulnerability_model = joblib.load(io.BytesIO(artifact_bytes[1]))
            persona_model = joblib.load(io.BytesIO(artifact_bytes[2]))
        if (
            type(model) is not Pipeline
            or [(name, type(step)) for name, step in model.steps]
            != [("scaler", StandardScaler), ("gb", GradientBoostingRegressor)]
            or tuple(model.feature_names_in_) != FEATURES
            or model.n_features_in_ != len(FEATURES)
        ):
            raise ModelCompatibilityError("Serialized A2 pipeline schema differs.")
        if (
            type(vulnerability_model) is not CalibratedClassifierCV
            or vulnerability_model.method != "isotonic"
            or vulnerability_model.cv != 5
            or tuple(vulnerability_model.classes_) != (0, 1)
            or tuple(vulnerability_model.feature_names_in_) != HEALTH_FEATURES
            or vulnerability_model.n_features_in_ != len(HEALTH_FEATURES)
            or type(vulnerability_model.estimator) is not GradientBoostingClassifier
            or {
                name: vulnerability_model.estimator.get_params()[name]
                for name in ("learning_rate", "max_depth", "min_samples_leaf", "n_estimators")
            }
            != {
                "learning_rate": 0.1,
                "max_depth": 2,
                "min_samples_leaf": 20,
                "n_estimators": 150,
            }
            or any(
                type(item.estimator) is not GradientBoostingClassifier
                for item in vulnerability_model.calibrated_classifiers_
            )
        ):
            raise ModelCompatibilityError("Serialized A2 health-classifier schema differs.")
        if (
            type(persona_model) is not dict
            or set(persona_model)
            != {
                "scaler",
                "estimator",
                "centroids_scaled",
                "zone_by_cluster",
                "features",
                "metrics",
            }
            or type(persona_model["scaler"]) is not StandardScaler
            or type(persona_model["estimator"]) is not AgglomerativeClustering
            or persona_model["estimator"].n_clusters != 4
            or persona_model["estimator"].linkage != "average"
            or persona_model["estimator"].n_features_in_ != len(PERSONA_FEATURES)
            or set(persona_model["metrics"])
            != {"silhouette", "davies_bouldin", "calinski_harabasz"}
            or tuple(persona_model["features"]) != PERSONA_FEATURES
            or np.asarray(persona_model["centroids_scaled"]).shape != (4, 3)
            or set(persona_model["zone_by_cluster"]) != {0, 1, 2, 3}
            or {zone["severity_rank"] for zone in persona_model["zone_by_cluster"].values()}
            != {1, 2, 3, 4}
        ):
            raise ModelCompatibilityError("Serialized A2 persona-cluster schema differs.")
        for _, step in model.steps:
            check_is_fitted(step)
        check_is_fitted(vulnerability_model)
        check_is_fitted(persona_model["scaler"])
        check_is_fitted(persona_model["estimator"])
        if not np.isfinite(persona_model["centroids_scaled"]).all():
            raise ModelCompatibilityError("Serialized A2 persona centroids are invalid.")
        self._model = model
        self._vulnerability_model = vulnerability_model
        self._persona_model = persona_model

    def metadata(self) -> ProviderMetadata:
        return ProviderMetadata(
            ready=(
                self._model is not None
                and self._vulnerability_model is not None
                and self._persona_model is not None
            ),
            aqi_model_version=MODEL_VERSION,
            vulnerability_model_version=(
                VULNERABILITY_MODEL_VERSION if self._vulnerability_model is not None else None
            ),
            persona_model_version=(
                PERSONA_MODEL_VERSION if self._persona_model is not None else None
            ),
            bundle_version=BUNDLE_VERSION,
            limitations=LIMITATIONS,
        )

    def predict_aqi(self, environment: EnvironmentInput) -> AQIEstimate:
        return self.predict_aqi_batch([environment])[0]

    def predict_aqi_batch(self, environments: list[EnvironmentInput]) -> list[AQIEstimate]:
        if self._model is None:
            raise ModelUnavailableError("A2 AQI model is not loaded.")
        if not environments:
            return []
        import pandas as pd

        frame = pd.DataFrame(
            [build_features(environment) for environment in environments], columns=list(FEATURES)
        )
        values = self._model.predict(frame)
        if values.shape != (len(environments),):
            raise ValueError("AQI model returned an unexpected output shape.")
        return [
            AQIEstimate(estimated_aqi=float(value), model_version=MODEL_VERSION) for value in values
        ]

    def assess_exposure(self, profile: HealthProfile, estimated_aqi: float) -> ModelAssessment:
        if self._vulnerability_model is None or self._persona_model is None:
            raise ModelUnavailableError("A2 health and persona models are not loaded.")
        import numpy as np
        import pandas as pd

        profile_features = pd.DataFrame(
            [
                {
                    "AGE_YEARS": profile.age_years,
                    "IS_FEMALE": int(profile.is_female),
                    "IS_OBESE": int(profile.is_obese),
                    "HAS_ASTHMA": int(profile.has_asthma),
                    "HAS_COPD": int(profile.has_copd),
                    "HAS_HEART_DISEASE": int(profile.has_heart_disease),
                    "HAS_HYPERTENSION": int(profile.has_hypertension),
                    "HAS_DIABETES": int(profile.has_diabetes),
                    "IS_CURRENT_SMOKER": int(profile.is_current_smoker),
                }
            ],
            columns=list(HEALTH_FEATURES),
        )
        probabilities = self._vulnerability_model.predict_proba(profile_features)
        positive_index = list(self._vulnerability_model.classes_).index(1)
        probability = float(probabilities[0, positive_index])
        aqi = float(estimated_aqi)
        interaction = probability * aqi
        persona_features = pd.DataFrame(
            [
                {
                    PERSONA_FEATURES[0]: probability,
                    PERSONA_FEATURES[1]: aqi,
                    PERSONA_FEATURES[2]: interaction,
                }
            ],
            columns=list(PERSONA_FEATURES),
        )
        scaler = self._persona_model["scaler"]
        centroids = np.asarray(self._persona_model["centroids_scaled"])
        scaled_features = scaler.transform(persona_features)
        cluster_id = int(np.square(centroids - scaled_features).sum(axis=1).argmin())
        zone = self._persona_model["zone_by_cluster"][cluster_id]
        return ModelAssessment(
            health_vulnerability=HealthVulnerabilityEstimate(
                probability=probability,
                threshold=VULNERABILITY_THRESHOLD,
                above_threshold=probability >= VULNERABILITY_THRESHOLD,
                model_version=VULNERABILITY_MODEL_VERSION,
            ),
            exposure_persona=ExposurePersonaEstimate(
                cluster_id=cluster_id,
                severity_rank=zone["severity_rank"],
                zone=zone["zone"],
                interaction_index=interaction,
                model_version=PERSONA_MODEL_VERSION,
            ),
        )

    def close(self) -> None:
        self._model = None
        self._vulnerability_model = None
        self._persona_model = None

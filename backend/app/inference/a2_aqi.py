"""Historical A2 regression only; no invented health advice or replacement model.

The artifact is unchanged. Features reproduce 02_AQI_regression.ipynb cell 2.
Heavy dependencies load during lifespan, so missing model extras do not break liveness.
"""

import hashlib
import io
import warnings
from datetime import date
from importlib.metadata import version
from pathlib import Path

from app.core.config import BACKEND_DIR
from app.inference.contracts import EnvironmentInput, ModelUnavailableError, ProviderMetadata
from app.schemas.prediction import AdvisoryResult, AQIEstimate, HealthProfile

ARTIFACT_SHA256 = "40efcfb95ec28a468086a5b5f694377c1e5d391aa4df8e6c9d20f65542cfa6ff"
MODEL_VERSION = "a2-gb-40efcfb95ec28a468"
BUNDLE_VERSION = "a2-historical-aqi-v1"
ARTIFACT_PATH = BACKEND_DIR / "assets/models/daily_aqi_regressor.joblib"
RUNTIME_VERSIONS = {
    "scikit-learn": "1.9.0",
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
    "AQI reconstructs a project-derived historical index from same-day processed pollutants; "
    "it is not a validated future forecast.",
    "Personalized advisories are unavailable: A2 exposure advice conflicts with cluster "
    "centroids, and clustering used simulated vulnerability scores rather than linked outcomes.",
)


class ModelArtifactError(ModelUnavailableError):
    """Missing or changed artifact; never substitute another file."""


class ModelCompatibilityError(ModelUnavailableError):
    """Runtime or serialized feature/class contract differs from the verified baseline."""


def build_features(environment: EnvironmentInput) -> dict[str, float | int]:
    """Use native units and selected historical state/date, preserving training column order."""
    if STATES[environment.location_id] != environment.state or not date(
        2021, 1, 1
    ) <= environment.date <= date(2023, 12, 31):
        raise ValueError("Environment is outside the verified historical domain.")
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
    def __init__(self, artifact_path: Path = ARTIFACT_PATH) -> None:
        self.artifact_path = artifact_path
        self._model = None

    def load(self) -> None:
        if self._model is not None:
            return
        try:
            data = self.artifact_path.read_bytes()
        except OSError:
            raise ModelArtifactError("A2 AQI artifact is unavailable.") from None
        if hashlib.sha256(data).hexdigest() != ARTIFACT_SHA256:
            raise ModelArtifactError("A2 AQI artifact checksum does not match.")
        # Verify before unpickling. Only the packaged, hash-identified artifact is accepted.
        for package, expected in RUNTIME_VERSIONS.items():
            if version(package) != expected:
                raise ModelCompatibilityError("Install requirements-model.lock in Python 3.13.")
        import joblib
        from sklearn.ensemble import GradientBoostingRegressor
        from sklearn.pipeline import Pipeline
        from sklearn.preprocessing import StandardScaler
        from sklearn.utils.validation import check_is_fitted

        with warnings.catch_warnings():
            warnings.simplefilter("error")
            model = joblib.load(io.BytesIO(data))
        if (
            type(model) is not Pipeline
            or [(name, type(step)) for name, step in model.steps]
            != [("scaler", StandardScaler), ("gb", GradientBoostingRegressor)]
            or tuple(model.feature_names_in_) != FEATURES
            or model.n_features_in_ != len(FEATURES)
        ):
            raise ModelCompatibilityError("Serialized A2 pipeline schema differs.")
        for _, step in model.steps:
            check_is_fitted(step)
        self._model = model

    def metadata(self) -> ProviderMetadata:
        return ProviderMetadata(
            ready=self._model is not None,
            aqi_model_version=MODEL_VERSION,
            bundle_version=BUNDLE_VERSION,
            supports_advisories=False,
            limitations=LIMITATIONS,
        )

    def predict_aqi(self, environment: EnvironmentInput) -> AQIEstimate:
        if self._model is None:
            raise ModelUnavailableError("A2 AQI model is not loaded.")
        import pandas as pd

        frame = pd.DataFrame([build_features(environment)], columns=list(FEATURES))
        values = self._model.predict(frame)
        if values.shape != (1,):
            raise ValueError("AQI model returned an unexpected output shape.")
        # No clipping or rounding: the strict result contract rejects nonfinite/out-of-range output.
        return AQIEstimate(estimated_aqi=float(values[0]), model_version=MODEL_VERSION)

    def predict_advisory(
        self, profile: HealthProfile, environment: EnvironmentInput
    ) -> AdvisoryResult:
        # Do not process or retain the profile when the advice mapping is not defensible.
        raise ModelUnavailableError("A2 personalized advisory mapping is unresolved.")

    def close(self) -> None:
        self._model = None

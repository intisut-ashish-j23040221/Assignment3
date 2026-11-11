# Backend architecture and review guide

The backend has three main jobs: serve genuine historical data, run the trained AQI regressor,
and give React predictable JSON responses. Each layer has one responsibility so model work can
change without rewriting HTTP routes.

```text
React / Swagger
    -> routers and Pydantic input validation
    -> historical data service (verified CSV snapshot)
    -> prediction service (explicit feature selection)
    -> model provider (saved scaler + trained regressor)
    -> optional downstream guidance rules (profile stays here, outside the model)
    -> validated response + provenance + historical labels
```

## Startup and shared services

`create_app()` in `app/main.py` applies validated settings, registers routers and installs error,
request-ID and CORS handling. A small ASGI body limiter sits inside request-ID/CORS handling,
so early 413 failures retain the same headers and safe error format. It counts actual bytes on
both prediction POST routes before JSON decoding and permits at most 64 KiB. It holds only the
accepted body during that request, handles disconnects, and never calls a model for rejected input.
The lifespan function loads the dataset and provider once per process.
The server closes the provider during shutdown. Heavy model imports happen during loading, so
missing optional libraries do not prevent liveness or historical-only operation.

`/health/live` checks the process. `/health/ready` requires both data and model readiness. These are
startup checks, not a guarantee that every later prediction will succeed. Metadata separately reports
available operations. Ready AQI inference enables the separate rule-based guidance service; it does
not imply that the old clustering or any individual clinical-risk model has been validated.

Settings come from process variables, then `backend/.env`, then defaults. Dataset and model paths
are resolved relative to this package. No developer's Downloads folder is needed at runtime.

## Historical data

`HistoricalDataService.load()` verifies the CSV hash, exact 15-column header, types, finite values,
mean/maximum relationships, AQI/category/alert consistency, unique state/date keys and coverage.
It stores records as immutable tuples behind a read-only mapping. Requests do not modify source data.

History filters days first, then groups by calendar day, month or year. Both interval ends are
inclusive. Partial buckets retain their actual counts. Summary means use all selected daily records,
which prevents unequal months from receiving equal weight. Gaps are empty results, never invented zeros.
The current verified dataset has two missing Texas dates in April 2026; those gaps are not
imputed. Standard-library processing is sufficient for 7,844 rows; a database or extra dataframe
layer would add complexity without a demonstrated need.

## AQI model inputs and outputs

`PredictionService` fetches the exact selected state/date and passes an `EnvironmentInput` to the
provider. It deliberately leaves out `DAILY_AQI`, `AQI_CATEGORY`, `HIGH_AQI_ALERT` and the reference
AQI. A client cannot supply manual pollutant values or choose an artifact path.

The saved pipeline is `StandardScaler` followed by `GradientBoostingRegressor`. The adapter verifies
its hash before deserializing, checks installed core versions, saved class types, fitted state and
feature names. It reuses the fitted scaler and never trains, clips or rounds a prediction.

The 17 features, in training order, are:

```text
NO2_CONC_PPB, OZONE_CONC_PPM, PM10_CONC_UGM3, PM25_CONC_UGM3, SO2_CONC_PPB,
NO2_MAX_PPB, OZONE_MAX_PPM, PM10_MAX_UGM3, PM25_MAX_UGM3, SO2_MAX_PPB,
MONTH, DAY_OF_WEEK, DAY_OF_YEAR, IS_WEEKEND,
STATE_Illinois, STATE_New York, STATE_Texas
```

Use native units: NO2/SO2 in ppb, ozone in ppm, PM10/PM2.5 in ug/m3. No gas conversion or invented
maximum is applied. Calendar features come from the selected historical date; Monday is weekday 0.
The state flags reproduce the original one-hot encoding with California as the omitted baseline.

`ModelProvider` defines `load`, `metadata`, `predict_aqi` and `close`. It receives no profile.
`PredictionService.advisory()` reuses its validated AQI path and then calls `build_guidance()`.
The binding keeps one shared lock around inference and result validation. This avoids overlapping
calls into shared model state. Results must be finite, within 0-500, and use the loaded version.
The response adds the historical reference AQI only after inference, for comparison.

A failed call returns an error, not a fallback number. A later call may recover from a transient
exception. Repairing startup files requires a restart; there is no hot artifact reload. There is
no execution deadline for a stuck estimator or large-deployment capacity guarantee.

## Profile-aware guidance downstream of inference

`app/services/advisory.py` uses the validated continuous estimate to select an AQI category and
AirNow-based recommendations. It uses ceiling only for the guidance category and leaves the actual
estimate unchanged. Asthma, COPD, heart disease and age 65+ select relevant precautions; other
profile fields remain validated but do not add unsupported risk scores. Multiple conditions do not
increase the category. The response has a separate guidance version and source links.

When `PHAS_MODEL_PROVIDER=a2_aqi` is active, `PredictionService.advisory()` also runs the verified
Model 1 vulnerability classifier (`model1_vulnerability_gbc.joblib`) on the nine declared profile
fields and Model 3 multimodal clusterer (`multimodal_agglomerative.joblib`) on the vulnerability
probability, predicted AQI, and their interaction, returning `model_assessment` alongside the
deterministic guidance rules. For today/tomorrow requests and timeline projections,
`HistoricalAQIRegression` provides a cached 300-tree `RandomForestRegressor` fitted on the verified
2021-2026 daily AQI targets. All guidance remains general educational guidance with explicit
pollutant and non-clinical limitations. See [rules and sources](advisory-guidance.md) and
[POST contracts](prediction-api.md).

## Errors, privacy and browser integration

Pydantic validates requests and provider outputs. Expected failures become `AppError` responses;
unexpected failures have a generic message. Errors omit submitted values, unknown key names,
exception text and local paths. Server-generated request IDs connect safe logs to responses.
No production database, profile cache or saved result history exists.

CORS wraps the application error handling. Allowed React origins can read JSON and `X-Request-ID`.
Prediction/advisory responses and redirects use `no-store`. Standard preflight handling remains
outside route JSON handling. Start Uvicorn with `--no-access-log` to avoid logging URL/query content;
the frontend must also keep profile data out of URLs, storage and telemetry.

## Review and dependency maintenance

Follow one request from its schema through its router, service, provider and response. Then read
the tests for a valid request, a boundary case and a failure. Tests use the genuine asset for model
checks; fake providers and synthetic profiles are clearly confined to isolated test fixtures.
Coverage applies to `app/`, not the benchmark/audit tools or frontend. It does not measure scientific validity.
`verify_http.py` provides repeatable real-server acceptance checks; the benchmark now fails when
its privacy probe loses no-store rather than only recording a false result. Both commands use
synthetic verification profiles and preserve the genuine model and dataset.

The body limit is not a public-hosting security boundary: it does not provide authentication, rate
limits, an upload deadline or an inference execution timeout. Keep the documented loopback binding
for local work. Public deployment needs separately reviewed ingress limits, TLS and access controls.

Base/runtime and dev requirements are in `pyproject.toml`. Optional model versions are in
`requirements-model.in`. To intentionally regenerate locks from the model-enabled development environment:

```powershell
.\.venv-model\Scripts\python.exe -m piptools compile --generate-hashes --allow-unsafe --strip-extras --no-build-isolation --output-file requirements.lock pyproject.toml
.\.venv-model\Scripts\python.exe -m piptools compile --generate-hashes --allow-unsafe --strip-extras --no-build-isolation --extra dev --constraint requirements.lock --output-file requirements-dev.lock pyproject.toml
.\.venv-model\Scripts\python.exe -m piptools compile --generate-hashes --output-file requirements-model.lock requirements-model.in
```

Do this only for a reviewed dependency change. Align model version guards with any verified model
runtime update and rerun numerical checks, regression tests and a clean installation. Do not remove
version checks merely to make an incompatible artifact load.

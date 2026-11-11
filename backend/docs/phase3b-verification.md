> Portability note: personal directory prefixes have been replaced with `%USERPROFILE%`.
> This preserves the historical source location without publishing a local username. These are
> historical records; use the current [README](../../README.md) for executable setup commands.
> Recorded results, archive identities and checksums have not been changed.

# PHAS Phase 3B verification - 26 October 2026

## Outcome

Real A2 historical AQI estimation is integrated and verified. Personalized advisory integration
remains incomplete because the existing recommendation mapping is technically inconsistent with
its cluster centroids and unsupported by linked outcomes. No replacement advice was invented.

Repository: %USERPROFILE%\OneDrive\Documents\GitHub\Assignment3
Branch: feature/fastapi-backend (confirmed by reading .git/HEAD after resuming).
The user's independent PowerShell check established the initial clean baseline. The resumed tree
contained our unfinished Phase 3B work; it was preserved, not reset. No Git writes/commits/pushes/merges.
Final hash comparison with the saved pre-Phase-3B snapshot found no deletions or changes outside backend.

## Executed verification

- Model environment: isolated backend/.venv-model, Windows x64 Python 3.13.5.
- Full suite: **319 passed in 59.87 seconds**, no skipped tests, no warnings reported.
- Coverage: **100% application statements and branches** (842 statements,
  114 branches; zero missing). Scope is app/, not sklearn internals or scientific validity.
- Existing 284 tests retained and passing. New model tests add 35 cases.
- Separate historical-only environment: 284 passed, one optional model module skipped because it
  does not have NumPy; this confirms core startup remains independent of the model extras.
- Ruff check and Ruff format --check: passed (50 Python files already formatted).
- pip check: No broken requirements found.
- piptools sync --dry-run requirements-dev.lock requirements-model.lock: Everything up-to-date.
- Installing against both hash-locked files succeeded. The original runtime/development lockfiles
  and .venv packages were not upgraded. Model versions match the generated inference lock.
- Independent scripts/audit_a2_models.py passed in .venv-model using the genuine, checksum-verified A2 ZIP.
- Real Uvicorn loopback tests and a separate urllib HTTP probe passed; temporary servers were stopped.

The only failure encountered in the first new-test run was a test assertion counting its own injected
mock as retained provider state. The assertion was corrected; no production workaround was needed.
The initial broad pandas probe exposed a deprecated API under warnings-as-errors. The tested lock
uses the original notebook's pandas/NumPy versions instead; warnings are not suppressed.

## Real numerical evidence

- Saved AQI model: StandardScaler -> GradientBoostingRegressor (not RandomForestRegressor).
- All 4,380 genuine historical feature rows match independently reconstructed training features
  within float parsing tolerance; resulting predictions match within 1e-9.
- All predictions finite and within 0..500; observed range 23.395372725554193..186.98923163743277.
- Repeated batch predictions match exactly; 12 concurrent real requests returned identical estimates.
- Ten numerical reference cases cover four states, first/last dates and target extrema.
- The regressor uses ten genuine native pollutant values, four historical date features and three
  state indicators. No reference AQI, category, alert flag, invented PM10 or peak multiplier is used.
- The saved scaler is applied once inside the serialized pipeline; no refitting or retraining occurred.
- Missing/corrupt artifacts, incompatible versions, changed feature schemas, unavailable dependencies,
  malformed/nonfinite outputs and lifecycle failures are covered. HTTP errors remain sanitized.

The classifier and exposure calculations were independently validated offline:
- CalibratedClassifierCV with isotonic HistGradientBoostingClassifier, nine ordered features, classes [0,1].
- Class 1 means self-reported fair/poor general health, not acute pollution harm.
- KMeans consumes [probability, estimated AQI, probability * estimated AQI] after its saved scaler.
- All four inverse-transformed centroids match the source JSON; three test-only synthetic health
  profiles have numerical reference outputs using genuine historical air records.
- No submitted health profile is logged, persisted, cached or passed to an unsupported advisory model.

## Metrics discrepancy (do not hide or overclaim)

| Reconstructed original random split | Measured | Notebook claims |
| --- | --- | --- |
| AQI MAE, 657 rows | 0.878819705137198 | 0.2972 |
| AQI RMSE, 657 rows | 2.945295574348844 | 0.6210 |
| AQI R2, 657 rows | 0.9934159256907964 | 0.999710 |
| Classifier ROC-AUC, 12,999 rows | 0.7820525344724676 | 0.7820 |
| Classifier Brier score, 12,999 rows | 0.10919363493256572 | 0.1092 |

These are reproducibility measurements, not a new external or temporal holdout evaluation. The exact
reason for the regressor discrepancy is unresolved. Public evaluation_metrics stays null. Neither
high reconstruction accuracy nor test coverage establishes clinical safety or future forecasting.

## Actual HTTP checks

| Request | Observed result |
| --- | --- |
| GET /health/live | 200 alive |
| GET /health/ready (a2_aqi enabled) | 200; data/models ready |
| GET /docs | 200 Swagger UI HTML |
| GET /openapi.json | 200; eight paths (automated real HTTP test) |
| GET /api/v1/metadata | 200; AQI=true, personalized_advisories=false, future_forecasting=false |
| GET /api/v1/air-quality/california/latest | 200; genuine 2023-12-31 record, AQI 90 |
| POST /api/v1/predictions/aqi | 200 genuine estimate |
| POST /api/v1/advisories (valid test profile) | 503 advisory_unavailable |
| POST AQI with date 2024-01-01 | 422 date_out_of_coverage |

AQI input:
~~~json
{"location_id":"california","date":"2021-01-01"}
~~~
Actual complete AQI body:
~~~json
{
  "location_id": "california",
  "date": "2021-01-01",
  "data_version": "sha256:d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24",
  "data_kind": "processed_historical",
  "is_live": false,
  "warnings": [
    "Historical same-day estimation from processed pollutant measurements; not a live reading or a future forecast.",
    "AQI reconstructs a project-derived historical index from same-day processed pollutants; it is not a validated future forecast.",
    "Personalized advisories are unavailable: A2 exposure advice conflicts with cluster centroids, and clustering used simulated vulnerability scores rather than linked outcomes."
  ],
  "prediction_kind": "historical_same_day_estimate",
  "estimated_aqi": 61.94636884631777,
  "reference_aqi": 62,
  "model_version": "a2-gb-40efcfb95ec28a468"
}
~~~

Actual advisory error body (request ID is generated per request):
~~~json
{
  "error": {
    "code": "advisory_unavailable",
    "message": "Personalized advisories are unavailable: A2 exposure labels and advice are inconsistent with the trained clusters.",
    "details": [],
    "request_id": "146d17ad499f4716983111ac110488d9"
  }
}
~~~

Both POST responses included Cache-Control: no-store and Access-Control-Allow-Origin:
http://localhost:5173. Public schemas are unchanged. The only new error code is advisory_unavailable.
The disabled provider retains the previous model_unavailable behavior. Default configuration remains
unavailable; explicitly enable a2_aqi to run the integrated regressor.

## Concrete advisory blocker and remaining handoff

Raw cluster 2 has mean probability 0.4411 and AQI 54.1, but is labeled environmental warning.
Raw cluster 3 has mean probability 0.1955 and AQI 126.3, but is labeled personal sensitivity.
The source sorts their combined interaction coordinate and assigns fixed labels/advice by rank.
Its training cohort uses 25,000 Beta(2,5) vulnerability draws randomly paired with AQI estimates,
not linked observed health/exposure outcomes. Swapping the middle labels would not validate the
blanket exercise, medication or critical-danger recommendations attached to the groups.

No Cheng Wei approval is required to repeat technical investigation. Remaining technical work is:
1. Establish defensible recommendation semantics and supporting evidence, or deliberately redesign
   the advisory success contract to expose descriptive scores/clusters without pretending to give advice.
2. Resolve artifact/data/evaluation correspondence before claiming the notebook's AQI accuracy.
3. Review population/domain and calibration limits before using these outputs as health guidance.

The current full advisory response requires nonempty recommendations; the existing schema cannot
honestly return a complete advisory success from the available evidence. Classifier/clustering
artifacts therefore remain offline audit components, while the validated AQI endpoint works.

## Dependency setup and independent verification

Verified core inference versions: scikit-learn 1.9.0, numpy 2.4.6, pandas 3.0.3, scipy 1.18.1,
joblib 1.6.0. All eleven inference distributions are pinned and hashed in requirements-model.lock.
Training notebooks print Python 3.13.14 / pandas 3.0.3 / numpy 2.4.6; the tested runtime uses Python
3.13.5. The original scipy/joblib versions are unknown, so this is a verified compatible environment,
not a claim that every original training dependency was recovered.

~~~powershell
Set-Location '%USERPROFILE%\OneDrive\Documents\GitHub\Assignment3\backend'
# Already created here; on another checkout create with its installed Python 3.13:
# & 'C:\path\to\python.exe' -m venv .venv-model
.\.venv-model\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.lock -r requirements-model.lock
.\.venv-model\Scripts\python.exe -m pip check
.\.venv-model\Scripts\python.exe -m pytest --cov=app --cov-report=term-missing
.\.venv-model\Scripts\python.exe -m ruff check .
.\.venv-model\Scripts\python.exe -m ruff format --check .
.\.venv-model\Scripts\python.exe -m piptools sync --dry-run requirements-dev.lock requirements-model.lock
.\.venv-model\Scripts\python.exe scripts/audit_a2_models.py --archive '%USERPROFILE%\Downloads\Assignment-2-BoonPin_DataProcessing (4).zip'
$env:PHAS_MODEL_PROVIDER = 'a2_aqi'
.\.venv-model\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload --reload-dir app
~~~

Use /docs, or in a second PowerShell terminal:
~~~powershell
$aqiBody = '{"location_id":"california","date":"2021-01-01"}'
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/v1/predictions/aqi -ContentType application/json -Body $aqiBody
~~~

Runtime-only installs use requirements.lock + requirements-model.lock. No Gradio or test dependencies
are imported by the running API. Keep environments/caches out of source ZIPs and Git. The original
A2 ZIP is needed only for the optional independent audit; the API uses its packaged regressor.

## Files created (13)

- backend/app/inference/a2_aqi.py
- backend/assets/models/daily_aqi_regressor.joblib
- backend/assets/models/provenance.json
- backend/docs/evidence/a2-model-audit.json
- backend/docs/evidence/phase3b-http.json
- backend/docs/phase3b-model-integration.md
- backend/docs/phase3b-verification.md
- backend/requirements-model.in
- backend/requirements-model.lock
- backend/scripts/audit_a2_models.py
- backend/tests/fixtures/a2_aqi_reference.json
- backend/tests/fixtures/a2_health_cluster_reference.json
- backend/tests/test_a2_aqi.py

## Files changed (13)

- backend/.env.example
- backend/.gitattributes
- backend/README.md
- backend/app/api/routers/health.py
- backend/app/api/routers/metadata.py
- backend/app/api/routers/predictions.py
- backend/app/core/config.py
- backend/app/inference/contracts.py
- backend/app/main.py
- backend/app/services/prediction.py
- backend/docs/model-handoff.md
- backend/docs/prediction-api.md
- backend/pyproject.toml

Read app/inference/a2_aqi.py for the loader and explicit feature mapping, app/inference/contracts.py
for per-operation capability metadata, app/services/prediction.py for API orchestration and the
advisory guard, and tests/test_a2_aqi.py for real numerical and reliability tests. Setup and interpretation
are explained in docs/phase3b-model-integration.md. Machine-readable provenance and evidence live in
assets/models/provenance.json and docs/evidence/. These are technical review materials; acknowledge
AI assistance and ensure the team understands and can explain the code under the assignment rules.

No frontend files, original historical CSV/provenance, original runtime/development locks or prior
Phase 1/2/3A verification records were changed. No files were deleted. The only copied runtime model
is the genuine, unchanged A2 AQI regressor. No fabricated production predictions or advice exist.

Stopped after Phase 3B verification for review. AQI integration is functional; full personalized
advisory acceptance remains unresolved. No Phase 4/5 work, commits, publishing, pushes or merges.

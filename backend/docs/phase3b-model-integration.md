> Portability note: personal directory prefixes have been replaced with `%USERPROFILE%`.
> This preserves the historical source location without publishing a local username. These are
> historical records; use the current [README](../../README.md) for executable setup commands.
> Recorded results, archive identities and checksums have not been changed.

# Phase 3B: real A2 AQI integration and advisory investigation

## Implemented scope and remaining technical blocker

The user authorized the supplied A2 archive as the existing trained-model baseline. This supersedes
an approval-only stop; it does not assert Cheng Wei approved this revision. The original A2 files
were not edited or retrained. The source app selects the regressor, calibrated health classifier,
and multimodal clustering artifact inspected here. Alternative cascade/older artifacts were not substituted.

A2AQIProvider implements real historical same-day AQI estimation through the existing ModelProvider
interface. Enable it with PHAS_MODEL_PROVIDER=a2_aqi after installing requirements-model.lock.
The default unavailable setting preserves the Phase 3A behavior. Public request/success schemas
and all eight endpoint paths are unchanged. Readiness 200 means the configured data/AQI service
is loaded; metadata separately reports personalized_advisories=false.

POST /api/v1/advisories still returns 503, now with advisory_unavailable when A2 AQI is ready.
This is a concrete semantic blocker, not missing owner approval: the available exposure labels and
advice contradict their saved centroids, and no validated replacement mapping is available.
Returning invented advice or merely swapping labels would not establish that advice is justified.
The classifier and clustering calculations are reproducibly verified offline, not exposed as
personalized medical guidance. Their assets remain in the original archive, not loaded by the API.

## Sources, artifacts and compatibility

Original archive: %USERPROFILE%\Downloads\Assignment-2-BoonPin_DataProcessing (4).zip
Archive SHA-256: 0373f8823a207b7abe5063cea17ddd007558f61be6a57b0bfc25ac24ab570ba9
Prefix: Assignment-2-BoonPin_DataProcessing/

Full artifact, dataset, notebook and app.py checksums: assets/models/provenance.json.
The packaged regressor is an exact byte copy of models/daily_aqi_regressor.joblib:
40efcfb95ec28a468086a5b5f694377c1e5d391aa4df8e6c9d20f65542cfa6ff.
The second A2 copy under Model_Testing/Ang_Version/models/ has the same hash.
Git text conversion is disabled for the binary. The provider verifies the hash BEFORE deserializing
those bytes. Neither clients nor environment variables can select arbitrary model files.
Do not treat a checksum as a general guarantee that arbitrary pickle files are safe.

| Artifact | Actual loaded object | Runtime use |
| --- | --- | --- |
| daily_aqi_regressor.joblib | Pipeline: StandardScaler then GradientBoostingRegressor | AQI API |
| model1_vulnerability.joblib | CalibratedClassifierCV, isotonic, HistGradientBoostingClassifier | Offline investigation |
| multimodal_kmeans.joblib | StandardScaler + KMeans + three feature names | Offline investigation |
| exposure_group_map.json | Original IDs, rounded centroids, labels and advice | Audit only |

Verified on Windows x64 Python 3.13.5: scikit-learn 1.9.0, NumPy 2.4.6, pandas 3.0.3,
SciPy 1.18.1 and joblib 1.6.0. Core versions are checked at model load; all transitive dependencies
are hash-locked. Original notebooks print Python 3.13.14, NumPy 2.4.6 and pandas 3.0.3;
artifact metadata records sklearn 1.9.0. Original SciPy/joblib versions are not documented there.
This establishes a tested compatible runtime, not a claim to reproduce every original package.
An initial pandas 3.1.0 probe rejected the original dayofweek API under warnings-as-errors; the
verified environment uses the notebook's pandas version. No warning filters hide incompatibility.
Only the separate .venv-model environment receives model packages; .venv and the original
requirements.lock/requirements-dev.lock remain unchanged. No Gradio, plotting or training dependency
is needed by the FastAPI runtime.

## Feature mapping and corrected inference mistakes

The saved feature_names_in_ exactly matches 02_AQI_regression.ipynb cell 2:

1. NO2_CONC_PPB, OZONE_CONC_PPM, PM10_CONC_UGM3, PM25_CONC_UGM3, SO2_CONC_PPB.
2. NO2_MAX_PPB, OZONE_MAX_PPM, PM10_MAX_UGM3, PM25_MAX_UGM3, SO2_MAX_PPB.
3. MONTH, DAY_OF_WEEK, DAY_OF_YEAR, IS_WEEKEND.
4. STATE_Illinois, STATE_New York, STATE_Texas (California is the omitted baseline).

The first ten values are the genuine selected historical record: ppb for NO2/SO2, ppm for ozone,
ug/m3 for PM10/PM2.5. No gas conversion, peak multiplier or PM10 approximation is applied.
Dates derive from that record: Monday=0, Sunday=6, ordinal day=1..365 within the 2021-2023 domain.
The matching state controls the one-hot flags. No current date or hard-coded New York is used.
The saved StandardScaler transforms the ordered frame inside the serialized Pipeline; it is never
refitted. The actual estimator is GradientBoostingRegressor, despite app.py's Random Forest comment.
DAILY_AQI, AQI_CATEGORY, HIGH_AQI_ALERT and reference_aqi never enter the model feature frame.
Reference AQI is attached afterwards for comparison. No clipping or rounding conceals invalid output.

Model load rejects a missing/changed file, mismatched dependency version, wrong estimator structure,
feature order or feature count. Inference rejects inconsistent location/state/date or mean > maximum.
The API restricts callers to genuine historical records, not arbitrary feature vectors.

## Numerical evidence and limitations

The independent audit reproduces feature construction directly from the training notebook rather
than importing the new provider helper. All 4,380 historical rows produce finite outputs in 0..500.
Observed range: 23.395372725554193 to 186.98923163743277. Repeated batch outputs match exactly.
Ten independent AQI regression anchors cover all four states, first/last dates and low/high targets.
The response contract exposes the full estimate; display rounding belongs to the frontend.
Examples: California 2021-01-01 = 61.94636884631777 (reference 62); California 2023-12-31 =
90.05388247896745 (reference 90); Texas 2023-12-31 = 55.65535300654671 (reference 56).

| Reconstructed split | This run | Recorded notebook |
| --- | --- | --- |
| AQI MAE, 657 rows | 0.878819705137198 | 0.2972 |
| AQI RMSE, 657 rows | 2.945295574348844 | 0.6210 |
| AQI R2, 657 rows | 0.9934159256907964 | 0.999710 |
| Health ROC-AUC, 12,999 rows | 0.7820525344724676 | 0.7820 |
| Health Brier score, 12,999 rows | 0.10919363493256572 | 0.1092 |

These reconstruct the code's random splits using the available CSV/artifacts. They are NOT a fresh
independent evaluation, nor proof that every saved artifact was trained on exactly those partitions.
The AQI discrepancy remains unresolved: do not copy the stronger notebook numbers into the API/report.
Public evaluation_metrics remains null. The high AQI reconstruction accuracy does not establish
future forecasting skill: target AQI itself was derived from same-day pollutant measurements.
Preprocessing imputations, state aggregation and dataset limitations from docs/data-provenance.md remain.

## Classifier and exposure audit

The classifier uses nine ordered fields: AGE_YEARS, IS_FEMALE, IS_OBESE, HAS_ASTHMA, HAS_COPD,
HAS_HEART_DISEASE, HAS_HYPERTENSION, HAS_DIABETES, IS_CURRENT_SMOKER. Observed processed ages
are 18..85, matching the API. Saved classes_ is [0,1]; the positive column is located by class label 1.
The training target is VULNERABLE_HEALTH (self-reported fair/poor general health), NOT an acute
pollution reaction, a diagnosis or a probability of harm from a particular day's air.
Isotonic calibration is present; the measured Brier score above does not establish calibration in
other populations. Three clearly synthetic health profiles in tests/fixtures verify numerical
classifier/clustering behavior with genuine historical environmental inputs; they are not real patients.

The cluster features are [Vulnerability_p_hat, Predicted_DAILY_AQI, Interaction_Risk_Index], where
interaction = probability * estimated AQI. Its saved scaler and centers work without refitting.
Inverse-transformed centers match the rounded JSON centroids for all four raw cluster IDs.

| Raw cluster ID | Mean probability | Mean estimated AQI | Existing label problem |
| --- | --- | --- | --- |
| 1 | 0.1763 | 52.3 | Low-dual-risk label does not validate a blanket exercise recommendation |
| 2 | 0.4411 | 54.1 | Labeled environmental warning despite higher vulnerability/lower AQI |
| 3 | 0.1955 | 126.3 | Labeled personal sensitivity despite lower vulnerability/higher AQI |
| 0 | 0.4608 | 137.0 | Critical-danger advice is not established by unsupervised membership |

03_unsupervised_clustering.ipynb cell 3 draws 25,000 Beta(2,5) vulnerability values and randomly pairs
them with AQI estimates. It does not use linked real health/exposure outcomes. Cell 9 sorts the
interaction coordinate and assigns fixed zone names/advice by rank, causing the middle-label conflict.
The health classifier is loaded in that notebook, but its real probabilities are not the training pool.
This distinction is preserved; simulated training scores are not presented as real patient evidence.

To unblock advisories, Cheng Wei/team must provide a defensible interpretation/postprocessing
specification with evidence for recommendation text, or agree to an API representing only descriptive
model scores/clusters without pretending these are personalized recommendations. The latter changes
the existing success contract and has not been implemented. Do not silently swap labels or invent a
replacement clinical rule. Resolve the regressor metrics discrepancy separately if claiming accuracy.

## Verification and independent commands

From backend/ in Windows PowerShell (activation is unnecessary):

~~~powershell
& "%USERPROFILE%\AppData\Local\Programs\Python\Python313\python.exe" -m venv .venv-model
.\.venv-model\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.lock -r requirements-model.lock
.\.venv-model\Scripts\python.exe -m pip check
.\.venv-model\Scripts\python.exe -m pytest --cov=app --cov-report=term-missing
.\.venv-model\Scripts\python.exe -m ruff check .
.\.venv-model\Scripts\python.exe -m ruff format --check .
.\.venv-model\Scripts\python.exe scripts/audit_a2_models.py --archive "%USERPROFILE%\Downloads\Assignment-2-BoonPin_DataProcessing (4).zip"
$env:PHAS_MODEL_PROVIDER = "a2_aqi"
.\.venv-model\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload --reload-dir app
~~~

The standalone audit verifies source hashes before loading, checks actual classes/features, numerical
reference cases, repeatability and reconstructed-split metrics. It performs no training, archive edits,
profile storage or API mutations. Missing/wrong archives fail explicitly; API startup needs no archive.
A full model verification must show no skipped model tests. Running the base .venv deliberately skips
the optional real-model test module if NumPy is absent; that is only a foundation regression check.

In a second terminal:

~~~powershell
$aqiBody = '{"location_id":"california","date":"2021-01-01"}'
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/v1/predictions/aqi -ContentType application/json -Body $aqiBody
Invoke-RestMethod http://127.0.0.1:8000/api/v1/metadata
~~~

Swagger UI is at /docs. Valid AQI requests return 200, invalid requests preserve the existing 422/404
conventions, unavailable model/data returns 503, and genuine model exceptions remain sanitized 500s.
Both prediction routes retain no-store and CORS. Health profiles are neither logged nor persisted;
for the AQI-only provider, valid advisory requests are rejected before invoking a health model.

See phase3b-verification.md for the final executed test/HTTP results and exact changed-file inventory.
Review the implementation and explain it in your own words; acknowledge AI assistance under the
assignment rules. Issac owns the API, Cheng Wei the model logic/interpretation, Boon Pin frontend,
and Ashish team integration. No frontend edits, retraining, commits, pushes or merges are included.

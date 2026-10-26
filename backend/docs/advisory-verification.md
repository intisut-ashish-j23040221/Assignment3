# Personalized advisory implementation and verification

Verified 26 October 2026. Stopped for review; no commit, push, publication or merge was performed.

## What now works

`POST /api/v1/advisories` returns 200 when genuine AQI inference is available. It runs the existing
A2 regressor, validates the output and model version, then applies a separate deterministic guidance
service. The response includes the original estimate, its guidance category, applicable audience,
recommendations, model version, guidance version and authoritative source links.

This is **model-estimated AQI plus rule-based guidance**, not an ML-generated medical recommendation.
No health classifier, vulnerability probability or exposure cluster is used. The nine-field request
is unchanged. The previously unused cluster/probability response contract is intentionally replaced;
clients must follow the updated [POST contracts](prediction-api.md).

The user independently confirmed a clean `feature/fastapi-backend` baseline with the prior work
committed. Git status still failed in this execution environment. Branch verification used that
confirmation and the readable HEAD reference; no branch or Git state was changed.

## Verification results

| Check | Result |
| --- | --- |
| Previous baseline | 345 tests |
| Final full model-enabled suite | **418 passed**, no skips or warnings, 72.44 seconds |
| Test changes | Prior 345 cases retained/adapted for the new advisory contract; 73 new cases |
| Application statement coverage | **100%**, 869 statements, zero missed |
| Application branch coverage | **100%**, 120 branches, zero missed/partial |
| Ruff lint and formatting | Passed |
| `pip check` | Passed |
| `piptools sync --dry-run` | Everything up-to-date |
| Dependencies installed or changed | None |
| Real Uvicorn checks | 15 checks passed using the existing `.venv-model` |
| Concurrent real advisory requests | 40 requests, 8 workers, zero failures; numerical anchors within 1e-9 |
| Provider shutdown | Graceful |
| Protected files | All 11 protected files byte-identical to baseline |
| Inference implementation | 13 constants/functions unchanged by AST comparison with a verified source snapshot |

The new rule tests include all six categories, each cutoff and the nearest representable float above
it, invalid/nonfinite values, age 64/65, multiple conditions, ignored fields, source isolation and
6,144 category/profile combinations. Genuine-model checks use all 4,380 rows and the unchanged
numerical reference fixtures. Existing missing/corrupt artifact, unavailable-provider, invalid input,
output-version, privacy, CORS, request-ID, no-store and recovery checks still pass.

Tests that previously expected a loaded model to return advisory 503 now check genuine success.
Old probability/cluster output checks now ensure a provider cannot inject those unsupported fields.
The shared inference-lock and model-output failure tests still exercise both POST paths. Test-only
fake AQI values are used for category extremes; they never enter production assets or providers.

Initial focused runs hit the execution sandbox's default temporary-directory permissions. Using
`.cache/tmp` resolved that test-environment issue. The final complete run above passed. Logs and
coverage JSON are retained under ignored `.cache/`; no failed run is presented as successful evidence.

## Actual HTTP evidence

[Full safe response evidence](evidence/advisory-http.json) was captured from a real Uvicorn process.
All six GET routes, both POST routes, Swagger and OpenAPI were checked, along with invalid age,
boolean, date, unknown location and private extra-field failures. Advisory and AQI responses include
CORS authorization for the configured origin, generated request IDs and `Cache-Control: no-store`.

For California on 2021-01-01 with the synthetic example profile:

```json
{
  "estimated_aqi": 61.94636884631777,
  "category_aqi": 62,
  "aqi_category": "Moderate",
  "category_method": "ceiling",
  "sensitivity_guidance": "sensitive_groups",
  "guidance_kind": "rule_based_airnow",
  "guidance_version": "airnow-scenario-v1",
  "model_version": "a2-gb-40efcfb95ec28a468",
  "is_live": false
}
```

This is an excerpt; complete responses also include recommendations, sources, provenance and warnings.
The AQI endpoint still reports the same estimate and stored reference 62. The Moderate guidance is
conditional on unusual sensitivity; the selected audience is not a diagnosis or risk percentage.
Forty concurrent requests varied profiles and genuine historical cases, verified numerical results,
and had unique request IDs. Submitted profile fields and the private test marker were absent from
server logs. No profile input is recorded in the HTTP evidence file.

A disabled or failed model still produces `503 model_unavailable`; missing data produces
`503 data_unavailable`. Reference AQI is never used as a fallback for failed inference.

## Data-integrity evidence

[Integrity evidence](evidence/advisory-integrity.json) records all protected checksums and the
source comparison. It includes all original assets/provenance, numerical fixtures, three dependency
locks, the model requirements input and `pyproject.toml`.

- CSV SHA-256: `d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24`
- Model SHA-256: `40efcfb95ec28a468086a5b5f694377c1e5d391aa4df8e6c9d20f65542cfa6ff`

The model's `load`, `predict_aqi`, `close`, constructor, `build_features` and inference constants were
compared structurally with the byte-verified original source snapshot. Their logic is unchanged.
Only diagnostic limitations text and the obsolete advisory-method/metadata declarations changed in
the provider. The original scaler, 17-feature order, native units, state/date encoding, artifact hash
and model dependency/version checks remain intact. No training or preprocessing was run.

The tests independently rebuild the training feature matrix for all 4,380 genuine records, verify
finite repeatable inference and check the ten original numerical anchors. No numerical fixture was
updated to make a changed prediction pass. Previous phase reports and machine-readable evidence are
unchanged, including the older unavailable-advisory evidence and evaluation-metric discrepancy.

## Design choices and limitations

- Guidance runs downstream in `app/services/advisory.py`; the provider receives no health profile.
  The service reuses the validated AQI route logic and its shared lock and version checks.
- `ceil(estimated_aqi)` chooses the guidance band while leaving the estimate unchanged. Ceiling is
  an explicit PHAS convention, not an EPA model-rounding rule or a measure of uncertainty.
- Asthma/COPD, heart disease and age 65+ select relevant precautions. Multiple factors do not add
  scores or increase the category. Age 65 is a practical grouping, not a sharp biological boundary.
- Sex, obesity, hypertension, diabetes and smoking remain strictly validated but do not alter these
  limited rules. This does not establish that they have no relationship to pollution risk.
- The model does not identify the dominant pollutant. Guidance is a disclosed general ozone/particle
  historical scenario; it does not claim equal sensitivity to every pollutant or infer local exposure.
- The underlying data remain processed historical state aggregates, not live observations or forecasts.
  General guidance does not validate the index or resolve the earlier model evaluation discrepancy.
- The genuine model output range does not cover all six categories. Extreme-category tests use
  explicit synthetic unit inputs only. They verify rules, not clinical validity at those extremes.
- Profiles/results remain stateless and are not logged or echoed. Derived recommendations can imply
  sensitivity, so React must also keep them out of persistence and telemetry.

[Rules and source mapping](advisory-guidance.md) explains the guidance against the requested
[AirNow AQI basics](https://www.airnow.gov/aqi/aqi-basics/) and
[EPA brochure](https://www.airnow.gov/sites/default/files/2018-04/aqi_brochure_02_14_0.pdf), plus the
2023 activity guides and EPA older-adult evidence. These are guidance references only: nothing was
imported as a replacement dataset or used to alter AQI computation.

## Independent verification

Open PowerShell in `backend/` and use the existing model-enabled environment:

```powershell
.\.venv-model\Scripts\python.exe -m pytest --cov=app --cov-branch --cov-report=term-missing
.\.venv-model\Scripts\python.exe -m ruff check .
.\.venv-model\Scripts\python.exe -m ruff format --check .
.\.venv-model\Scripts\python.exe -m pip check
.\.venv-model\Scripts\python.exe -m piptools sync --dry-run requirements-dev.lock requirements-model.lock
Get-FileHash assets/data/processed_daily_aqi_2021_2023.csv -Algorithm SHA256
Get-FileHash assets/models/daily_aqi_regressor.joblib -Algorithm SHA256
```

If your test runner cannot write its temporary directory:

```powershell
New-Item -ItemType Directory -Force .cache/tmp | Out-Null
$env:TEMP = (Resolve-Path .cache/tmp).Path
$env:TMP = $env:TEMP
```

Start the API:

```powershell
$env:PHAS_MODEL_PROVIDER = 'a2_aqi'
.\.venv-model\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log
```

In another PowerShell window, send this synthetic example:

```powershell
$body = @{
    location_id = 'california'
    date = '2021-01-01'
    profile = @{
        age_years = 42
        is_female = $false
        is_obese = $false
        has_asthma = $true
        has_copd = $false
        has_heart_disease = $false
        has_hypertension = $false
        has_diabetes = $false
        is_current_smoker = $false
    }
} | ConvertTo-Json -Depth 3
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8000/api/v1/advisories' -ContentType application/json -Body $body
```

Swagger is at `/docs`. For the same state/date, changing a selected health factor can change guidance
but must never change the AQI estimate. Choose a genuine record with AQI above 100 to see differing
activity precautions; Good/Moderate activity advice can legitimately be the same across profiles.

## Exact changed files

Created 6 files:

- `backend/app/services/advisory.py`
- `backend/docs/advisory-guidance.md`
- `backend/docs/advisory-verification.md`
- `backend/docs/evidence/advisory-http.json`
- `backend/docs/evidence/advisory-integrity.json`
- `backend/tests/test_advisory_guidance.py`

Modified 23 files:

- `backend/.env.example`
- `backend/README.md`
- `backend/app/api/routers/metadata.py`
- `backend/app/api/routers/predictions.py`
- `backend/app/inference/a2_aqi.py`
- `backend/app/inference/contracts.py`
- `backend/app/inference/unavailable.py`
- `backend/app/main.py`
- `backend/app/schemas/prediction.py`
- `backend/app/services/prediction.py`
- `backend/docs/api-contract.md`
- `backend/docs/architecture.md`
- `backend/docs/assignment-checklist.md`
- `backend/docs/frontend-integration.md`
- `backend/docs/model-handoff.md`
- `backend/docs/prediction-api.md`
- `backend/scripts/benchmark_api.py`
- `backend/tests/provider_fakes.py`
- `backend/tests/test_a2_aqi.py`
- `backend/tests/test_documented_contracts.py`
- `backend/tests/test_prediction_api.py`
- `backend/tests/test_provider_lifecycle.py`
- `backend/tests/test_reliability.py`

Removed files: none. Changes outside `backend/`: none.

Local ignored artifacts include the baseline/change inventories, test logs, coverage JSON and the
one-off HTTP probe. They are not submission source. No environment or dependency lock was changed.

## Team handoff

The [frontend handoff](frontend-integration.md) documents the new fields, sources, privacy rules and
capability flag. Boon Pin must replace the old unsupported probability/cluster display and show
historical, rule-based labeling. No frontend file was changed. Ashish still needs to verify the
connected UI; required D3 charts, advanced features and submission deliverables are not established
by these backend tests. The [assignment checklist](assignment-checklist.md) keeps those gaps explicit.

Review the rule policy and explain it in the report, including the limitations and AI assistance.
Work stops here for independent review without creating a Git commit or changing any remote branch.

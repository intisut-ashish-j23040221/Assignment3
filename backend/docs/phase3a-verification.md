# PHAS Phase 3A verification and review

Verified 25 October 2026. Work stops at Phase 3A.

## Result

Implemented the typed prediction/advisory API bridge only. Default production requests return
503 model_unavailable. No real model was selected, loaded, modified or trained.
Synthetic success outputs and recording providers exist only inside tests.

Final verification: 284 tests passed, comprising the retained 140 Phase 1/2 cases and 144 additional
contract/lifecycle cases. Statement and branch coverage are both 100% for the current app code
(761 statements, 90 branches). Warnings remain errors. Final full-suite duration: 49.51 seconds.
Ruff lint/format checks, pip check and development-lock consistency passed.

The existing runtime-only Python 3.13.5 environment also started real Uvicorn successfully:
both new POST endpoints returned 503 with model_unavailable, Cache-Control: no-store and allowed
CORS headers. Existing historical GET routes, /docs and /openapi.json remained available.
The server shut down after verification. No test dependencies or fake provider were needed at runtime.

## Repository gate and preservation

Repository: C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3
Branch: feature/fastapi-backend, using the user's independent clean PowerShell verification.
The known failing Git command was not retried. No Git commands were run during implementation.

Repository changes are confined to backend/. The frontend and other pre-existing files outside
backend/ remain unchanged. There are no deleted files.
The genuine CSV, provenance manifest, CSV attribute rule and both dependency locks remain unchanged.
No profile database, request/result cache, prediction history or ML artifact was introduced.

CSV SHA-256 remains:
d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24

No commits, publication, push, merge or Phase 3B work was performed.
A user-facing copy of this report is also saved in this chat's outputs directory.

## Files created (14)

- [backend/app/api/routers/predictions.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/api/routers/predictions.py)
- [backend/app/inference/__init__.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/inference/__init__.py)
- [backend/app/inference/contracts.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/inference/contracts.py)
- [backend/app/inference/lifecycle.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/inference/lifecycle.py)
- [backend/app/inference/unavailable.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/inference/unavailable.py)
- [backend/app/schemas/prediction.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/schemas/prediction.py)
- [backend/app/services/prediction.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/services/prediction.py)
- [backend/docs/model-handoff.md](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/docs/model-handoff.md)
- [backend/docs/phase3a-verification.md](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/docs/phase3a-verification.md)
- [backend/docs/prediction-api.md](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/docs/prediction-api.md)
- [backend/tests/__init__.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/tests/__init__.py)
- [backend/tests/provider_fakes.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/tests/provider_fakes.py)
- [backend/tests/test_prediction_api.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/tests/test_prediction_api.py)
- [backend/tests/test_provider_lifecycle.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/tests/test_provider_lifecycle.py)

## Files changed (13)

- [backend/README.md](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/README.md)
- [backend/app/api/dependencies.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/api/dependencies.py)
- [backend/app/api/routers/health.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/api/routers/health.py)
- [backend/app/api/routers/metadata.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/api/routers/metadata.py)
- [backend/app/core/middleware.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/core/middleware.py)
- [backend/app/main.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/main.py)
- [backend/app/schemas/air_quality.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/schemas/air_quality.py)
- [backend/app/services/__init__.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/services/__init__.py)
- [backend/app/services/historical_data.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/services/historical_data.py)
- [backend/docs/api-contract.md](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/docs/api-contract.md)
- [backend/pyproject.toml](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/pyproject.toml)
- [backend/tests/test_historical_api.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/tests/test_historical_api.py)
- [backend/tests/test_server.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/tests/test_server.py)

The two older tests changed only to recognize the expanded OpenAPI surface and verify the default
POST behavior over real HTTP. Existing historical/health behavior and all previous cases remain.
Project version/description changed to 0.3.0; dependency declarations and locks did not change.

## Exact public contracts

### POST /api/v1/predictions/aqi

Content-Type: application/json.

~~~json
{"location_id":"california","date":"2021-01-01"}
~~~

Strict body: location_id is a string of 1-64 characters; date is exactly YYYY-MM-DD.
Unknown fields and manual feature/target injection are rejected.

Future 200 contract:
- location_id, historical date.
- prediction_kind: historical_same_day_estimate.
- estimated_aqi: finite number in [0,500].
- reference_aqi: integer from the genuine record, used only for comparison.
- model_version: provider-declared version, checked for exact consistency.
- data_version: genuine CSV SHA-256 identifier.
- data_kind: processed_historical; is_live: false.
- warnings: historical-estimation limitations.

### POST /api/v1/advisories

Content-Type: application/json. Example input, not a statement about a real person:

~~~json
{
  "location_id": "california",
  "date": "2021-01-01",
  "profile": {
    "age_years": 42,
    "is_female": false,
    "is_obese": false,
    "has_asthma": true,
    "has_copd": false,
    "has_heart_disease": false,
    "has_hypertension": false,
    "has_diabetes": false,
    "is_current_smoker": false
  }
}
~~~

All nine profile fields are required. Age is a strict integer 18-85. All eight flags are strict JSON
booleans, with no missing/null/string/number coercion. Unsupported profile fields are rejected.

Future 200 contract:
- location_id, historical date.
- prediction_kind: historical_advisory_scenario.
- estimated_aqi: finite number in [0,500].
- health_vulnerability: probability in [0,1] and target self_reported_fair_or_poor_general_health.
- exposure_group: registered string ID and its exact reviewed label.
- recommendations: 1-10 nonblank strings, each at most 1,000 characters.
- model_bundle_version: exact initialized provider bundle version.
- data_version, data_kind=processed_historical, is_live=false and warnings.

The response does not echo the submitted profile. Group IDs are 1-64 lowercase letters/digits/
underscores/hyphens; labels are nonblank and at most 120 characters. Version IDs are 1-100 characters,
start with a letter/digit and contain only letters/digits/dots/underscores/hyphens.

### Actual default behavior for both routes

~~~json
{
  "error": {
    "code": "model_unavailable",
    "message": "No ready model provider is integrated.",
    "details": [],
    "request_id": "<server-generated-id>"
  }
}
~~~

Status: 503. X-Request-ID matches the error body. Cache-Control is no-store on success/error responses.
No successful production prediction or recommendation example is fabricated.

Other errors:
415 unsupported_media_type; 422 validation_error/date_out_of_coverage;
404 location_not_found/historical_record_not_found; 503 data_unavailable;
500 prediction_failed/invalid_model_output/data_mapping_error.

For valid-shaped bodies, exact historical lookup precedes inference availability checking.
The selected day is never replaced by a neighboring/latest day or the current date.

## Provider boundary and target isolation

ModelProvider exposes load, metadata, predict_aqi, predict_advisory and close.
load/metadata validation happens once during lifespan; close handles normal or partial startup.
Cheng Wei can supply an instance at create_app(..., model_provider=...) in the approved integration.
The get_model_binding dependency supports isolated contract overrides.

EnvironmentInput contains exactly:
location_id, state, date, NO2_CONC_PPB, OZONE_CONC_PPM, PM10_CONC_UGM3, PM25_CONC_UGM3,
SO2_CONC_PPB, NO2_MAX_PPB, OZONE_MAX_PPM, PM10_MAX_UGM3, PM25_MAX_UGM3, SO2_MAX_PPB.

It contains no DAILY_AQI, AQI_CATEGORY, HIGH_AQI_ALERT or reference_aqi.
Means/maxima retain native source units and values. Cheng Wei owns temporal/state encoding,
training feature order and actual preprocessing/postprocessing.

A single binding lock covers provider execution and result revalidation, preventing a reused mutable
result from changing before a validated copy is taken. Responses reject nonfinite/out-of-range
values, missing/extra fields, wrong versions and unregistered group/label combinations.
Even Pydantic objects created with model_construct are revalidated.

The bridge never logs/persists submitted profiles. It sanitizes provider exceptions and never logs
their arbitrary text or validation context. Test fakes record inputs only inside isolated tests.
Cheng Wei's future implementation must uphold the same privacy contract.

## Meaningful verification cases

- All four historical states and both coverage boundaries mapped against the genuine CSV.
- Target-only changes leave provider features unchanged.
- Explicit target/manual feature injection is rejected.
- Exact missing-day lookup returns 404, without nearest-day substitution.
- Missing dataset prevents provider execution.
- All nine profile fields required; all eight flags reject strings, numbers and null.
- Age boundaries, malformed/non-object bodies and unsupported content types.
- Default unavailability, failed initialization, inference exceptions and safe shutdown failures.
- Strict AQI/probability bounds, invalid groups/versions, blank advice and bypassed model validation.
- Concurrent AQI/advisory calls are serialized; validation holds the same lock.
- OpenAPI exposes both POST schemas, required profile fields and documented status codes.
- Existing health/data functionality and real Uvicorn startup/shutdown remain verified.

## Cheng Wei's handoff requirements

Before Phase 3B, provide:
1. Approved model bundle, exact artifact checksums, model classes and provenance.
2. Exact Python/library versions and reproducible environment instructions.
3. Ordered feature names, units, date/state engineering and preprocessing/postprocessing.
4. Supported population/domain, actual classifier target, positive class and calibration interpretation.
5. Reviewed exposure-group ID/label mapping and actual recommendation text tied to the bundle.
6. At least two contrasting real reference inputs/outputs with tolerances and repeatability evidence.
7. Coherent AQI estimates across standalone/advisory calls for the same environmental input.
8. Genuine evaluation metrics and limitations tied to the exact approved artifacts.

No A2 artifact is assumed authoritative merely because it exists.
Do not import the Gradio app or return HTML. Do not invent peak measurements or use reference AQI
as a feature. Do not claim future forecasting from historical same-day reconstruction.
See backend/docs/model-handoff.md for the full typed interface and integration review checklist.

## Known limitations

The real provider and scientific/clinical output validation remain unimplemented by design.
Production prediction/advisory requests remain 503; default readiness remains 503 with models
not_configured. Metadata truthfully leaves prediction capabilities false.
No real-model performance, latency or forecast validity has been established.
Provider runtime recovery/reload policy belongs to the future integration phase.
The dataset's documented state-level aggregation, capping/imputation and raw-data limitations remain.

## Independent local verification

~~~powershell
Set-Location "C:\Users\ASUS\OneDrive\Documents\GitHub\Assignment3\backend"
.\.venv\Scripts\python.exe -m pytest --cov=app --cov-report=term-missing
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload --reload-dir app
~~~

Use /docs to try both POST operations. Valid examples must return 503 until real integration.
Invalid age/string booleans should return 422; a valid out-of-coverage date returns 422.
All four historical GET APIs should continue returning the same genuine data.

A Windows PowerShell-compatible default check from a second window:
~~~powershell
$phase3Body = '{"location_id":"california","date":"2021-01-01"}'
try {
    Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/v1/predictions/aqi -ContentType application/json -Body $phase3Body
} catch {
    $_.Exception.Response.StatusCode
    $_.ErrorDetails.Message
}
~~~

Review in this order: schema, exact historical lookup, environment mapping, provider lifecycle,
output validation, HTTP router, then tests. Explain why reference AQI cannot reach the provider and
why both call and validation share one lock. Document AI assistance according to the assignment brief.

Issac retains FastAPI ownership; Cheng Wei owns real inference; Boon Pin owns frontend/D3;
Ashish owns team integration. Stop here for review before any local commit or Phase 3B decision.

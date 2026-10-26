> Phase 4 reliability update: unknown extra-field names are omitted from validation errors;
> their details point to the containing body/body.profile object. Values remain private.
> Prediction/advisory redirects also carry no-store. Recommended Uvicorn startup includes
> --no-access-log; see frontend-integration.md and phase4-verification.md for verified behavior.

> Phase 3B update: enable PHAS_MODEL_PROVIDER=a2_aqi for real historical AQI estimates.
> The default unavailable mode retains the Phase 3A behavior described below.
> The A2 provider returns 503 advisory_unavailable for valid advisory requests because source
> group/advice semantics are inconsistent. No success schema has changed. See
> phase3b-model-integration.md for measured results, setup and limitations.

# Phase 3A prediction and advisory API bridge

These are stateless POST contracts. The shipped Phase 3A provider is unavailable.
Valid requests return 503; no production predictions or personalized recommendations are fabricated.
The documented 200 responses are contracts for Cheng Wei's later approved implementation.
Synthetic success results exist only in isolated tests and are not published as production examples.

## Shared request rules

- Content-Type must be application/json; a charset parameter is accepted.
- Bodies are JSON objects. Unknown fields are rejected at every request level.
- location_id is a strict string, 1-64 characters; use an ID from /api/v1/locations.
- date is exactly YYYY-MM-DD and must name an existing historical record.
- Selection uses the requested state/date; it never substitutes today, New York, a nearest day
  or the latest record.
- Bodies do not accept measured features, reference AQI, categories, alerts, model IDs or file paths.
- Responses include X-Request-ID and Cache-Control: no-store, including validation/provider errors.
- All results describe processed historical scenarios, never live observations or future forecasts.

## POST /api/v1/predictions/aqi

Request:
~~~json
{"location_id":"california","date":"2021-01-01"}
~~~

The bridge retrieves the real record and passes only EnvironmentInput to predict_aqi.
Reference AQI is attached after inference for comparison; it never enters predictive features.

Future 200 response contract:

| Field | Required type / value |
| --- | --- |
| location_id | Selected canonical string ID |
| date | Selected historical YYYY-MM-DD |
| prediction_kind | historical_same_day_estimate |
| estimated_aqi | Finite number from 0 through 500 |
| reference_aqi | Integer from the stored record, comparison only |
| model_version | Identifier matching initialized provider metadata |
| data_version | SHA-256 version of the approved CSV |
| data_kind | processed_historical |
| is_live | false |
| warnings | Historical-estimation limitations, supplied by the bridge |

Phase 3A actual 503 response (request ID varies):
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

## POST /api/v1/advisories

Example input exercising validation; it is not a claim about a real person's health:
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

All nine profile fields are required. age_years must be an integer from 18 through 85; strings,
booleans used as ages, fractions and values outside the range are rejected. The eight condition/
demographic flags must be actual JSON true/false values. Missing or null flags are not defaulted
to false. The is_female field represents the approved model's binary training feature.

Activity, allergic rhinitis, height/weight and unsupported extra profile fields are excluded from
this initial contract. The backend does not infer them or independently create health advice.

Future 200 response contract:

| Field | Required type / value |
| --- | --- |
| location_id, date | Selected historical location/date |
| prediction_kind | historical_advisory_scenario |
| estimated_aqi | Finite number from 0 through 500 |
| health_vulnerability.probability | Finite number from 0 through 1 |
| health_vulnerability.target | self_reported_fair_or_poor_general_health |
| exposure_group.id | Registered provider group ID |
| exposure_group.label | Exact reviewed label registered for that ID |
| recommendations | 1-10 nonblank text strings, at most 1,000 characters each |
| model_bundle_version | Identifier matching initialized provider metadata |
| data_version | Approved CSV SHA-256 version |
| data_kind, is_live | processed_historical, false |
| warnings | Historical limitations and non-diagnostic interpretation |

The response never echoes the submitted profile. It contains no reference AQI feature or raw model
arrays. Group IDs use 1-64 lowercase letters/digits/underscores/hyphens; labels are nonblank text,
at most 120 characters. Version identifiers use 1-100 letters/digits/dots/underscores/hyphens and
start with a letter/digit.

The same actual model_unavailable 503 envelope is returned in the default Phase 3A application.
Probability refers to the stated self-reported general-health target, not acute illness probability.
AQI output bounds define the API's numerical domain; they do not establish model validity across it.

## Errors and validation order

| Status / code | Meaning |
| --- | --- |
| 415 unsupported_media_type | Expected application/json |
| 422 validation_error | Missing fields, extra fields, invalid dates, ages or booleans |
| 404 location_not_found | Unknown historical location |
| 422 date_out_of_coverage | Valid date outside selected location's coverage |
| 404 historical_record_not_found | Gap inside coverage; no substitution is made |
| 503 data_unavailable | Approved historical data unavailable |
| 503 model_unavailable | Provider unconfigured, failed initialization or unavailable during a call |
| 500 prediction_failed | ProviderError or unexpected inference exception |
| 500 invalid_model_output | Invalid result fields, nonfinite/out-of-range numbers, wrong version or unregistered group/label |
| 500 data_mapping_error | Defensive check found inconsistent native measurement units |

Malformed JSON is rejected during request parsing. For valid-shaped requests, historical lookup
precedes inference availability checking. Therefore unknown locations/out-of-coverage dates do not
become misleading model-unavailable errors. No endpoint calls a provider when data are missing.

Exception text, profiles and model validation context are not returned or logged.
Logging retains only safe lifecycle exception types; the existing error middleware uses request IDs.
Providers must follow the same privacy rule internally.

## Implementation and review

1. schemas/prediction.py defines strict requests, profiles and results.
2. HistoricalDataService.record_on performs an exact existing-day lookup.
3. PredictionService._environment explicitly maps five means and five maxima in native units.
4. EnvironmentInput has no target/category/alert fields and rejects additional fields.
5. The shared ProviderBinding lock serializes both prediction operations.
6. Results are revalidated even if the provider returns an instance constructed without validation.
7. Version and group checks compare results with metadata validated during startup.
8. FastAPI assembles provenance/warnings and handles HTTP; Cheng Wei owns inference and guidance.

A provider returning an exception or malformed output never triggers a fallback prediction.
The application stores no submitted profiles or per-user result history. Test fakes deliberately
record inputs only to assert the boundary; production code never imports those helpers.

## Existing endpoints and readiness

The six Phase 1/2 GET routes remain available. Default /health/live is 200 and /health/ready is 503,
with data ready and models not_configured. Metadata keeps model and prediction capabilities false.
Only a successfully initialized provider declaring ready metadata can enable them.
There is no environment variable or endpoint that selects a fake provider.

See model-handoff.md for Cheng Wei's implementation boundary and required acceptance evidence.

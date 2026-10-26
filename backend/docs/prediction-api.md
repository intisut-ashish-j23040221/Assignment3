# Prediction and advisory API contracts

Set `PHAS_MODEL_PROVIDER=a2_aqi` to enable real historical AQI inference. The default
`unavailable` setting returns `503 model_unavailable`. Personalized advice remains unavailable
with both shipped providers. A reserved success schema is not a claim of working advice.

## Shared request rules

- Content-Type must be application/json; a charset parameter is accepted.
- Bodies are JSON objects. Unknown fields are rejected at every request level.
- location_id is a strict string, 1-64 characters; use an ID from /api/v1/locations.
- date is exactly YYYY-MM-DD and must name an existing historical record.
- Selection uses the requested state/date; it never substitutes today, New York, a nearest day
  or the latest record.
- Bodies do not accept measured features, reference AQI, categories, alerts, model IDs or file paths.
- Responses include X-Request-ID and Cache-Control: no-store, including validation/provider errors
  and trailing-slash redirects. Use canonical URLs to avoid 307 redirects.
- All results describe processed historical scenarios, never live observations or future forecasts.

## POST /api/v1/predictions/aqi

Request:
~~~json
{"location_id":"california","date":"2021-01-01"}
~~~

The bridge retrieves the real record and passes only EnvironmentInput to predict_aqi.
Reference AQI is attached after inference for comparison; it never enters predictive features.

200 response contract (real AQI provider):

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

With the provider disabled, a valid AQI request returns 503 (request ID varies):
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

Actual 200 AQI example from the genuine regressor:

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

Reserved 200 response contract (not available from the shipped providers):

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

With `a2_aqi`, a valid request returns the following actual 503 response (request ID varies).
With the default disabled provider, it returns `model_unavailable` instead.

~~~json
{
  "error": {
    "code": "advisory_unavailable",
    "message": "Personalized advisories are unavailable: A2 exposure labels and advice are inconsistent with the trained clusters.",
    "details": [],
    "request_id": "<server-generated-id>"
  }
}
~~~

Probability refers to the stated self-reported general-health target, not acute illness probability.
AQI output bounds define the API's numerical domain; they do not establish model validity across it.

## Errors and validation order

| Status / code | Meaning |
| --- | --- |
| 400 http_error | Body cannot be decoded, such as invalid UTF-8 |
| 415 unsupported_media_type | Expected application/json |
| 422 validation_error | Missing fields, extra fields, invalid dates, ages or booleans |
| 404 location_not_found | Unknown historical location |
| 422 date_out_of_coverage | Valid date outside selected location's coverage |
| 404 historical_record_not_found | Gap inside coverage; no substitution is made |
| 503 data_unavailable | Approved historical data unavailable |
| 503 advisory_unavailable | A2 exposure labels and recommendations are unresolved |
| 503 model_unavailable | Provider unconfigured, failed initialization or unavailable during a call |
| 500 prediction_failed | ProviderError or unexpected inference exception |
| 500 invalid_model_output | Invalid result fields, nonfinite/out-of-range numbers, wrong version or unregistered group/label |
| 500 data_mapping_error | Defensive check found inconsistent native measurement units |

Malformed JSON is rejected during request parsing. For valid-shaped requests, historical lookup
precedes inference availability checking. Therefore unknown locations/out-of-coverage dates do not
become misleading model-unavailable errors. No endpoint calls a provider when data are missing.

Unknown extra-field errors point to the containing `body` or `body.profile` object without
echoing the untrusted key. Duplicate container errors are collapsed.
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

The six GET routes remain available. With the default disabled provider, /health/live is 200 and
/health/ready is 503,
with data ready and models not_configured. Metadata keeps model and prediction capabilities false.
With a successfully loaded `a2_aqi` provider and verified data, readiness is 200, historical AQI
estimation is enabled, and personalized_advisories remains false.
There is no environment variable or endpoint that selects a fake provider.

See [architecture](architecture.md) for the current provider boundary and
[model investigation](phase3b-model-integration.md) for remaining advisory requirements.

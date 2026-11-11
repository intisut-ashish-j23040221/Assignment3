# Frontend integration handoff

## Current integration

The React frontend in `frontend/src/` connects to FastAPI through `src/api/client.js` and renders
the five navigation pages. Current Air Quality requests today's regression estimate and recent
daily records. Historical shows actual records from 2021 through each state's latest available
2026 date and AQI-history regression projections after coverage. Tomorrow's Forecast requests an AQI estimate and historical
pollutant context for the selected state.

Post-coverage AQI projections use a Random Forest regressor trained on available daily AQI values
from 2021–2026 and location and calendar features. Same-calendar-day pollutant averages are returned as historical context,
not model inputs. These estimates are not live readings or validated weather-aware forecasts. A
model provider must be enabled for projections; API failures are shown
instead of substituting hardcoded values. Historical rows remain visible if the model provider is
disabled, with an explicit projection-unavailable warning.

Health Profile preserves the age, sex, BMI, and health-condition inputs, and lets the user choose a
benchmark state and today or tomorrow. It previews the AQI from `/api/v1/predictions/aqi`; submission
calls `POST /api/v1/advisories`, which reruns Model 2 and passes that estimate to Models 1 and 3,
then supplies it to documented rule-based guidance. BMI maps to the API's required obesity
boolean. Inputs and profiles are not persisted. The separate
`POST /api/v1/advisories/exposure` route remains available for clients that explicitly submit an
AQI scenario.

## Connect and smoke-test

1. Follow [README setup](../../README.md) and enable `a2_aqi`.
2. Set the frontend API base URL to `http://127.0.0.1:8000` (or the port chosen by Ashish).
3. Fetch locations and metadata. Use returned IDs, coverage and capability flags in the UI.
4. POST `{"location_id":"california","date":"2021-01-01"}` to `/api/v1/predictions/aqi`
   with `Content-Type: application/json`. Expect 200 and `estimated_aqi` about 61.98191987741626,
   `reference_aqi` 62, pollutant input values, `prediction_kind` historical_same_day_estimate
   and `is_live` false.
5. POST today's or tomorrow's ISO date to the same endpoint. Expect `prediction_kind` to be
   `aqi_history_regression` with `reference_aqi=null`, historical pollutant context and
   `baseline_sample_count`; the response warns that it is not a live reading or validated forecast.
6. GET `/api/v1/air-quality/california/records?start_date=2021-01-01&end_date=<today>`.
   Expect observed rows through the requested date when within California's coverage, then
   model-projected rows with source labels after coverage.
7. POST a complete strict profile and today's or tomorrow's date to `/api/v1/advisories`.
   Expect 200 with the model-predicted AQI, projection labels, the Model 1/3 assessment,
   recommendations and source links. The same AQI estimate is passed to Models 1 and 3 and the
   rule-based guidance layer. A missing model returns 503.
8. The separate `/api/v1/advisories/exposure` route remains available for clients needing guidance
   from a user-entered AQI scenario.

Full request/response examples: [GET contracts](api-contract.md) and [POST contracts](prediction-api.md).
All seven GET routes and three POST routes are documented. Exact contracts and acceptance cases are
below.

## Frontend behavior and limitations

| Page/input | Actual behavior and limitation |
| --- | --- |
| Current Air Quality | Displays today's AQI-history regression estimate, historical pollutant context and recent actual/projected rows; it is not a live reading. |
| Historical | Displays actual records through each state's latest 2026 coverage date and labeled AQI-history regression projections after coverage. |
| Tomorrow's Forecast | Requests an AQI-history regression estimate and historical pollutant context; it is not a validated forecast. |
| Health Profile | BMI maps to the API's obesity flag; the selected benchmark state/date produce a model-predicted AQI used in the advisory. No health profile is saved. |
| My Advisory | Shows AQI-regression output, Model 1 classification, Model 3 cluster assignment and separate rule-based guidance; outputs are not clinical predictions. |

## Request and display rules

1. Read GET /api/v1/metadata and /api/v1/locations before enabling data/model actions.
2. Use location IDs, ISO YYYY-MM-DD dates and lowercase daily/monthly/yearly values. Both history
   dates are required and inclusive. Always show sample_count for partial aggregated periods.
3. Send POST bodies as JSON with Content-Type: application/json. Dates/location for AQI belong in
   the body. Keep each JSON body within 65,536 bytes; 413 `request_too_large` means the request
   must be made smaller, not retried unchanged. Do not put health information in URLs, query
   strings or client error reports.
4. Render `reference_aqi` only as the historical comparison and `estimated_aqi` as the regressor
   result. Show `data_kind`, baseline sample count and warnings; do not label a projection a live
   reading or validated forecast.
5. Parse response JSON as `payload`, then read `payload.error.code`, `message`, `details` and
   `request_id` inside that error object. Show known-field validation errors beside
   their inputs; unknown-field errors now point to the containing body or body.profile object and
   intentionally omit untrusted field names. Do not expect submitted values to be echoed.
6. Read X-Request-ID from actual endpoint responses for support/debugging. It is exposed by CORS;
   clients do not supply this header. IDs are locally generated and unique per request.
7. Clear loading states on 4xx/5xx/network failures. Do not repeatedly retry failed model/data requests.
   A model/data startup failure needs repair plus server restart, not a client-side fallback value.
8. The server origin allowlist defaults to http://localhost:5173 and http://127.0.0.1:5173.
   If Vite uses another port, configure that exact origin in PHAS_CORS_ORIGINS and restart.
   No wildcard or credentialed-cookie workflow is configured.

The Health Profile sends location_id, daily_aqi_exposure and a strict profile containing age_years,
is_female, is_obese, has_asthma, has_copd, has_heart_disease, has_hypertension, has_diabetes, and
is_current_smoker. The exposure endpoint works without the model provider. Historical advisory
requests additionally require an ISO date and a ready model.

## Concrete team acceptance cases

| Case | Request | Expected result |
| --- | --- | --- |
| Discover | GET /api/v1/locations | Four US state IDs with verified coverage: 1,977 California, 1,946 Illinois, 1,977 New York, 1,944 Texas records |
| Capabilities | GET /api/v1/metadata | user_supplied_aqi_guidance=true always; model-backed capabilities depend on provider readiness |
| Latest | GET /api/v1/air-quality/california/latest | 2026-05-31, aqi=80, historical labels, actual pollutant units |
| Daily chart | GET /api/v1/air-quality/california/history?start_date=2021-01-01&end_date=2026-05-31&granularity=daily | 1,977 points; do not plot period labels as hourly observations |
| Full timeline | GET /api/v1/air-quality/california/records?start_date=2021-01-01&end_date=<today> | Observed values through 2026-05-31, then labeled AQI-history regression projections through today |
| Tomorrow | POST /api/v1/predictions/aqi with tomorrow's date | AQI-history regression estimate and historical pollutant context |
| Monthly chart | Same query with granularity=monthly | 65 points through May 2026; calendar buckets and daily-weighted summary |
| Yearly chart | Same query with granularity=yearly | Six points, one per covered year |
| Partial buckets | start_date=2021-12-30, end_date=2022-01-01, granularity=monthly | Means 45.5 and 55, counts 2 and 1, overall mean 48.666666666666664 |
| Genuine prediction | POST AQI body below | 200, estimate approximately 61.98191987741626, reference 62, is_live=false |
| Malaysian location | POST with location_id=kuala-lumpur | 404 location_not_found; no substitute location |
| Too-far future date | POST with a date after tomorrow | 422 date_out_of_coverage |
| Missing/invalid field | Missing date; string age or numeric boolean | 422 validation_error with safe details |
| Unexpected private key | Extra field anywhere in a submitted profile | 422; field name/value not returned or logged |
| Exposure advisory | Valid profile and user-supplied AQI from 0 to 500 | 200; frontend opts into Models 1/3, Model 2 is not run; omit opt-in to use rules without a model |
| Profile advisory | Valid complete profile and historical/today/tomorrow date with ready model bundle | 200, AQI estimate, Model 1/3 assessment using that estimate, versioned rule-based guidance and source links |
| Broken model | Any configured model artifact unavailable at startup | Model-backed POSTs 503 model_unavailable; historical GET APIs still work |
| Broken dataset | Dataset unavailable at startup | Dependent APIs 503 data_unavailable; liveness still 200 |
| Allowed browser origin | GET/POST from configured Vite origin | Access-Control-Allow-Origin matches and X-Request-ID is readable |
| Wrong browser origin | Unconfigured origin/preflight | Browser cannot read response; correct backend origin configuration |
| Oversized body | More than 65,536 POST body bytes on any of the three routes, including chunked transfer | 413 request_too_large; safe JSON, request ID, CORS and no-store; smaller valid requests still work |
| Canonical URL | POST exact AQI/advisory path | No redirect; use exact documented path |
| Trailing slash | POST any route with a trailing slash | 307 with no-store for normal bodies; oversized bodies return 413; prefer canonical URL |

AQI JSON body:
~~~json
{"location_id":"california","date":"2021-01-01"}
~~~

Use /docs for the complete strict schemas. Test inputs representing health profiles are explicitly
synthetic fixtures in tests/; they are not production patient records or personalized advice.

## Logging, caching and failure boundaries

Start Uvicorn with --no-access-log as shown in the README. Default Uvicorn access logs can include
request URLs/query strings; the application does not log profile bodies. The retained real-HTTP
privacy probe confirms that the recommended configuration does not log its private test marker.
No profile should be stored in frontend persistence or copied into telemetry as part of integration.

Prediction/advisory endpoint responses, errors and trailing-slash redirects use no-store. Standard
CORS preflight responses are handled outside the application routes: success is text OK and rejection
is text 400, with browser permission caching. They do not carry application request IDs/error JSON.
A browser CORS denial therefore presents a network/policy failure, not a readable API error envelope.
This behavior is documented rather than replaced with custom CORS machinery.

Readiness reflects validated startup components, not every future inference result. Loaded data/models
are snapshots. File repair or replacement takes effect on restart; no hot reload/retraining/retry
substitution occurs. A transient model exception produces a sanitized error and a later request can
succeed using the same loaded artifact. Graceful shutdown closes the provider under its shared lock.

## Advisory response migration

Use `estimated_aqi` unchanged, `category_aqi`/`aqi_category` for the documented ceiling-based category,
`recommendations` for display, `model_version` for Model 2 and `guidance_version` for the rules.
Display `guidance_sources` and `warnings`; call the advice historical AirNow-based guidance.
Model results are nested under `model_assessment.health_vulnerability` and
`model_assessment.exposure_persona`; do not treat them as clinical or pollution-harm predictions.
The former top-level `health_vulnerability`, `exposure_group` and `model_bundle_version` fields are
not part of the current contract.
Do not infer or show a risk percentage from `sensitivity_guidance`, which is only a broad audience.
Keep raw profiles and derived guidance out of persistence/telemetry. The same request remains valid.

Full UI acceptance remains with Boon Pin/Ashish after API wiring. Passing backend acceptance cases
does not establish that the current prototype is connected or that guidance is clinically validated.

The reusable `scripts/verify_http.py` checks the backend acceptance flow with genuine inference.
See [final backend review](final-backend-review.md) for results and remaining deployment limits.

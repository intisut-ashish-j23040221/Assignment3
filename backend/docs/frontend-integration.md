# Frontend integration handoff

## Current integration

The React frontend in `fronend/src/` connects to FastAPI through `src/api/client.js` and renders
the five navigation pages. Current AQI and Historical use the processed historical API. The
Tomorrow's Forecast page retains the original illustrative AQI value and hourly chart, explicitly
marked as illustrative because no future-forecast endpoint exists.

Health Profile preserves the original age, sex, BMI, conditions, benchmark-state, and estimated
daily AQI exposure inputs. BMI maps to the API's required obesity boolean. Submission calls
`POST /api/v1/advisories/exposure`; the location is context only, while the entered AQI drives
documented rule-based guidance. The frontend opts into Model 1/3 assessment for this user-entered
scenario; Model 2 is not run. This opt-in requires the configured model provider. Inputs and
profiles are not persisted. The backend route remains rule-based and provider-independent when the
opt-in flag is omitted. Historical advisories run all three models through the separate
`POST /api/v1/advisories` contract.

## Connect and smoke-test

1. Follow [README setup](../README.md) and enable `a2_aqi`.
2. Set the frontend API base URL to `http://127.0.0.1:8000` (or the port chosen by Ashish).
3. Fetch locations and metadata. Use returned IDs, coverage and capability flags in the UI.
4. POST `{"location_id":"california","date":"2021-01-01"}` to `/api/v1/predictions/aqi`
   with `Content-Type: application/json`. Expect 200 and `estimated_aqi` about 61.94636884631777,
   `reference_aqi` 62, `prediction_kind` historical_same_day_estimate and `is_live` false.
5. POST a complete strict profile and user-entered AQI value to `/api/v1/advisories/exposure`.
   Expect 200 with `prediction_kind=user_supplied_aqi_scenario`, `aqi_category`,
   `sensitivity_guidance`, recommendations and source links. The frontend opts into Model 1/3
   assessment and therefore requires a ready provider; without the opt-in flag, this route does not
   require a model. Show that the AQI value is user-entered, not measured or forecast.
6. With the verified provider ready, the historical `/api/v1/advisories` route still returns
   model-backed historical guidance. A missing model returns 503 on that route.

Full request/response examples: [GET contracts](api-contract.md) and [POST contracts](prediction-api.md).
All six GET routes and three POST routes are documented. Exact contracts and acceptance cases are
below.

## Frontend behavior and limitations

| Page/input | Actual behavior and limitation |
| --- | --- |
| Current Air Quality / Historical | Display returned historical observations and dates; they are not current/live readings. |
| Tomorrow's Forecast | AQI 118 and hourly chart are illustrative, not state-specific or model-generated forecasts. |
| Health Profile | BMI maps to the API's obesity flag; benchmark location is contextual; user-entered AQI is validated 0–500. No health profile is saved. |
| My Advisory | Current profile workflow presents rule-based advice for the submitted AQI scenario; it does not produce probabilities, exposure clusters, or medical advice. |

## Request and display rules

1. Read GET /api/v1/metadata and /api/v1/locations before enabling data/model actions.
2. Use location IDs, ISO YYYY-MM-DD dates and lowercase daily/monthly/yearly values. Both history
   dates are required and inclusive. Always show sample_count for partial aggregated periods.
3. Send POST bodies as JSON with Content-Type: application/json. Dates/location for AQI belong in
   the body. Keep each JSON body within 65,536 bytes; 413 `request_too_large` means the request
   must be made smaller, not retried unchanged. Do not put health information in URLs, query
   strings or client error reports.
4. Render reference_aqi as the historical comparison and estimated_aqi as the model estimate.
   data_kind=processed_historical and is_live=false remain meaningful labels. Do not label either
   quantity a verified tomorrow forecast or a live sensor measurement.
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
| Discover | GET /api/v1/locations | Four US state IDs, each 1095 records and verified coverage |
| Capabilities | GET /api/v1/metadata | user_supplied_aqi_guidance=true always; model-backed capabilities depend on provider readiness |
| Latest | GET /api/v1/air-quality/california/latest | 2023-12-31, aqi=90, historical labels, actual pollutant units |
| Daily chart | GET /api/v1/air-quality/california/history?start_date=2021-01-01&end_date=2023-12-31&granularity=daily | 1095 points; do not plot period labels as hourly observations |
| Monthly chart | Same query with granularity=monthly | 36 points; calendar buckets and daily-weighted summary |
| Yearly chart | Same query with granularity=yearly | Three points, one per covered year |
| Partial buckets | start_date=2021-12-30, end_date=2022-01-01, granularity=monthly | Means 45.5 and 55, counts 2 and 1, overall mean 48.666666666666664 |
| Genuine prediction | POST AQI body below | 200, estimate approximately 61.94636884631777, reference 62, is_live=false |
| Malaysian location | POST with location_id=kuala-lumpur | 404 location_not_found; no substitute location |
| Uncovered date | POST with date=2024-01-01 | 422 date_out_of_coverage |
| Missing/invalid field | Missing date; string age or numeric boolean | 422 validation_error with safe details |
| Unexpected private key | Extra field anywhere in a submitted profile | 422; field name/value not returned or logged |
| Exposure advisory | Valid profile and user-supplied AQI from 0 to 500 | 200; frontend opts into Models 1/3, Model 2 is not run; omit opt-in to use rules without a model |
| Historical advisory | Valid complete profile/date and ready model bundle | 200, real historical AQI estimate, Model 1/3 assessment, versioned rule-based guidance and source links |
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

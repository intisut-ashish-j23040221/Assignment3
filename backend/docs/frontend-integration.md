# Frontend integration handoff

## Current evidence and ownership

The inspected frontend is Low-Fidelity Wireframe Prototype/src/App.jsx. It contains static data and
local UI state, with no fetch/axios calls found anywhere in src/. Therefore no existing HTTP request
implementation or live React-to-FastAPI integration can be certified. The backend checks verify
contracts and real HTTP behavior; it does not modify or claim to test the frontend application.

Issac owns these backend contracts. Boon Pin implements React/D3 and input/display mapping.
Cheng Wei owns model interpretation; the new advisory layer uses documented AirNow rules,
not the unresolved A2 cluster semantics. Ashish coordinates the
full workflow and team acceptance. The current backend has eight paths, GET and POST, no profile
storage route and no forecast/live/hourly data route.

## Connect and smoke-test

1. Follow [README setup](../README.md) and enable `a2_aqi`.
2. Set the frontend API base URL to `http://127.0.0.1:8000` (or the port chosen by Ashish).
3. Fetch locations and metadata. Use returned IDs, coverage and capability flags in the UI.
4. POST `{"location_id":"california","date":"2021-01-01"}` to `/api/v1/predictions/aqi`
   with `Content-Type: application/json`. Expect 200 and `estimated_aqi` about 61.94636884631777,
   `reference_aqi` 62, `prediction_kind` historical_same_day_estimate and `is_live` false.
5. With the verified provider ready, POST a complete strict profile to `/api/v1/advisories`.
   Expect 200 with `guidance_kind=rule_based_airnow`, `aqi_category`, `sensitivity_guidance`,
   recommendations and source links. Show the historical/non-clinical warnings. A missing model
   still returns 503; do not replace failures with static advice.

Full request/response examples: [GET contracts](api-contract.md) and [POST contracts](prediction-api.md).
All six GET routes and both POST routes are functional with verified assets. The advisory response
replaces the unused cluster/probability schema; exact contracts and acceptance cases are below.

## Verified mismatches to resolve in the frontend

| Prototype behavior | Actual backend contract | Required acceptance behavior |
| --- | --- | --- |
| Recharts imports in the current prototype | Assignment specifies D3.js charts | Implement and demonstrate the required D3 visualizations; backend checks cannot certify this |
| Kuala Lumpur, Petaling Jaya, Shah Alam | california, illinois, new-york, texas | Populate selectors from locations.items; submit id |
| Live/current and updated-just-now labels | Latest historical record is 2023-12-31 | Show the returned measurement date and historical label |
| 2024 daily/monthly and 2020-2024 yearly samples | Genuine coverage 2021-01-01..2023-12-31 | Restrict date picker to selected location coverage |
| Malaysian five-band API scale | Project-derived EPA-style AQI, six returned categories | Use metadata/categories and returned labels; do not reuse incompatible bands |
| Hourly last-24-hour and tomorrow charts | Daily historical records and same-day reconstruction only | Do not create hourly points or future predictions |
| Chart rows use period/api | History returns items with period_start/end, mean_aqi, min_aqi, max_aqi, sample_count | Map fields explicitly and show units/aggregation |
| Ozone display labeled ppb; CO shown | Ozone ppm; NO2/SO2 ppb; PM10/PM2.5 ug/m3; no CO | Render returned units; do not attach ppb to a ppm number or invent CO |
| Age 1..120; one medical-condition selector and planned activities | Integer age 18..85, eight explicit booleans, no activity predictors | Do not infer missing medical answers or send unsupported fields |
| Profile-saved animation | Backend is stateless; no profile-save endpoint | Do not imply database persistence |
| Personalized advice based on tomorrow's forecast | Historical estimated AQI plus versioned AirNow rules | Use returned guidance, source links and warnings; do not label it ML-generated advice or a future forecast |

The source locations are visible around App.jsx:26 (scale), :64 (hourly samples), :91 (2024 samples),
:527 (pollutant cards), :559 (locations), :981 (age), :1069 (age message), :1170 (forecast-based advice).
These references describe the inspected snapshot; no frontend changes are part of this backend audit.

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

Current advisory input contract (all required) is location_id, date, and profile containing age_years,
is_female, is_obese, has_asthma, has_copd, has_heart_disease, has_hypertension, has_diabetes,
is_current_smoker. All condition flags must be JSON booleans. A valid body returns 503 in the
disabled-provider configuration. With `a2_aqi` and verified assets it returns 200 with rule-based
guidance. Keep profile collection disabled when capability metadata is false; Boon Pin owns the UI.

## Concrete team acceptance cases

| Case | Request | Expected result |
| --- | --- | --- |
| Discover | GET /api/v1/locations | Four US state IDs, each 1095 records and verified coverage |
| Capabilities | GET /api/v1/metadata with a2_aqi enabled | historical_data=true, historical_aqi_estimation=true, personalized_advisories=true, future_forecasting=false |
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
| Current advisory | Valid complete adult profile with ready AQI provider | 200, same real AQI estimate, versioned rule-based guidance and source links; no probabilities or clusters |
| Broken model | Configured artifact unavailable at startup | AQI 503 model_unavailable; historical APIs still work |
| Broken dataset | Dataset unavailable at startup | Dependent APIs 503 data_unavailable; liveness still 200 |
| Allowed browser origin | GET/POST from configured Vite origin | Access-Control-Allow-Origin matches and X-Request-ID is readable |
| Wrong browser origin | Unconfigured origin/preflight | Browser cannot read response; correct backend origin configuration |
| Oversized body | More than 65,536 POST body bytes, including chunked transfer | 413 request_too_large; safe JSON, request ID, CORS and no-store; smaller valid requests still work |
| Canonical URL | POST exact AQI/advisory path | No redirect; use exact documented path |
| Trailing slash | POST .../aqi/ or .../advisories/ | 307 with no-store for normal bodies; oversized bodies return 413; prefer canonical URL |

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
`recommendations` for display, `model_version` for the regressor and `guidance_version` for the rules.
Display `guidance_sources` and `warnings`; call the output historical AirNow-based guidance.
Do not read the removed `health_vulnerability`, `exposure_group` or `model_bundle_version` fields.
Do not infer or show a risk percentage from `sensitivity_guidance`, which is only a broad audience.
Keep raw profiles and derived guidance out of persistence/telemetry. The same request remains valid.

Full UI acceptance remains with Boon Pin/Ashish after API wiring. Passing backend acceptance cases
does not establish that the current prototype is connected or that guidance is clinically validated.

The reusable `scripts/verify_http.py` checks the backend acceptance flow with genuine inference.
See [final backend review](final-backend-review.md) for results and remaining deployment limits.

# Prediction and advisory API contracts

All POST routes require `Content-Type: application/json`. Enable `PHAS_MODEL_PROVIDER=a2_aqi`
with the model lock installed for historical AQI estimates, today/tomorrow AQI-history regression projections,
and historical or today/tomorrow advisories. The user-entered exposure scenario route uses rule-based guidance by
default; its optional Model 1/3 assessment requires the provider.
All responses, including errors and redirects, use `Cache-Control: no-store` and `X-Request-ID`.

## AQI estimate and advisory input rules

- `location_id`: required string, 1â€“64 characters; choose an ID from `/api/v1/locations`.
- `date`: required ISO date. Historical inputs cover each state's available 2021–2026 records.
  Later inputs are limited to today or tomorrow and use a Random Forest AQI-history regression trained on the
  available 2021–2026 daily AQI targets.
- Unknown fields are rejected. Clients cannot supply pollutant values, reference AQI, categories,
  model versions, file paths or a vulnerability score.
- Historical estimates use the exact selected record's pollutant fields. Future AQI estimates use
  location and calendar features with the historical daily AQI targets; they do not use live
  pollutant or weather measurements.
- Future estimates are model projections, not live readings or validated weather-aware forecasts.

## POST /api/v1/predictions/aqi

Request:

```json
{"location_id":"california","date":"2021-01-01"}
```

For dates covered by the processed dataset, the refreshed AQI regressor uses the selected record's
pollutant fields. The
stored reference AQI is attached after inference for comparison and never enters the model. For
today/tomorrow, a separate Random Forest regressor uses location and calendar features and
was trained directly on all available daily AQI targets from 2021–2026. `reference_aqi` is null.

| Field | Meaning |
| --- | --- |
| `estimated_aqi` | Finite model output, 0â€“500; no clipping or rounding |
| `reference_aqi` | Stored integer comparison value for historical dates; null for projections |
| `pollutants` | Historical pollutant context; for future estimates these values are not model inputs |
| `baseline_sample_count` | Historical same-calendar-day rows represented by the pollutant context |
| `model_version` | Refreshed A2 model version for historical estimates; `aqi-history-rf-2021-2026-v3` for projections |
| `location_id`, `date` | Exact selected state and requested date |
| `prediction_kind` | `historical_same_day_estimate` or `aqi_history_regression` |
| `data_version`, `data_kind`, `is_live` | CSV SHA-256, source kind and always `false` |
| `warnings` | Data-source and model limitations |

Actual complete 200 response:

```json
{
  "location_id": "california",
  "date": "2021-01-01",
  "data_version": "sha256:ce2791851b01ea9e5528d3c936e0791109c5995b30c7c391a4a2d127a21edcca",
  "data_kind": "processed_historical",
  "is_live": false,
  "warnings": [
    "Historical same-day estimation from processed pollutant measurements; not a live reading or a future forecast.",
    "AQI is a project-derived index reconstructed from processed pollutants; it is not an official EPA AQI value.",
    "Model 1 predicts VULNERABLE_HEALTH, a self-reported fair/poor general-health target; it does not predict pollution-caused harm or diagnose a condition. It uses separate health-survey training data and is not retrained from the AQI dataset.",
    "Model 3 was refitted using the 2021–2026 AQI model outputs and simulated vulnerability probabilities. New samples are assigned to the nearest fitted cluster centroid; personas are descriptive, not clinically validated."
  ],
  "prediction_kind": "historical_same_day_estimate",
  "estimated_aqi": 61.98191987741626,
  "reference_aqi": 62,
  "pollutants": {
    "pm25": {"mean": 14.94017094017094, "max": 30.9, "unit": "ug/m3"},
    "pm10": {"mean": 18.82051282051282, "max": 54.0, "unit": "ug/m3"},
    "no2": {"mean": 9.602201132653061, "max": 36.6, "unit": "ppb"},
    "o3": {"mean": 0.01983703896103896, "max": 0.044, "unit": "ppm"},
    "so2": {"mean": 0.594173375, "max": 3.0, "unit": "ppb"}
  },
  "baseline_sample_count": 1,
  "model_version": "a2-gb-eaee2e56effc3b3"
}
```

For dates after each state's latest available record, the response uses `data_kind="seasonal_projection"`,
`prediction_kind="aqi_history_regression"`, and `reference_aqi=null`. The pollutant values are
historical context only; the AQI estimate uses daily AQI targets, location, and calendar features.

## POST /api/v1/advisories

Example request using a **synthetic profile**, not a patient record:

```json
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
```

All nine profile fields remain required. Age is an integer from 18 through 85; strings, fractions,
null and boolean ages are rejected. The other fields require actual JSON booleans, not strings,
0/1 or missing answers. There is no activity/height/weight input or profile-storage endpoint.

The backend runs the genuine AQI regressor, then separately runs Model 1 on the nine declared
profile fields and Model 3 on the classifier probability, predicted AQI and their interaction.
Deterministic AirNow-based guidance is a separate rule layer; it is not generated by these models.
Model 1 predicts self-reported fair/poor general health, not pollution-caused harm. Model 3 uses
simulated training combinations and nearest-centroid assignment for new inputs. The result labels
both model versions and the assignment method. See [rules and source mapping](advisory-guidance.md)
for guidance logic, population limits and interpretation.

### Advisory response

The successful `/api/v1/advisories` response includes all guidance fields plus the genuine AQI
estimate and the Model 1/3 assessment. Historical dates use the exact processed pollutant record; today and tomorrow use the AQI-history
regression. Both forms run all three models, passing the same predicted AQI to the classifier,
clusterer and guidance rules.

| Field | Meaning |
| --- | --- |
| `estimated_aqi`, `model_version` | Continuous output and version of the genuine Model 2 regressor |
| `data_kind`, `prediction_kind` | Historical record or seasonal projection advisory |
| `pollutants`, `baseline_sample_count` | Model 2 pollutant inputs and source sample count |
| `model_assessment.health_vulnerability` | Model 1 probability, 0.20 threshold and declared self-reported-health target |
| `model_assessment.exposure_persona` | Model 3 descriptive cluster/zone and nearest-centroid assignment method |
| `category_aqi`, `aqi_category`, `category_method` | Ceiling and resulting guidance category; the estimate itself is unchanged |
| `recommendations`, `guidance_sources`, `guidance_kind`, `guidance_version` | Separate deterministic AirNow-based rules and sources |
| `warnings` | Data-source, model, guidance and non-clinical limitations |

The actual 200 response contains no echoed profile. The `model_assessment` excerpt below shows its
shape; model probabilities and personas are not pollution-harm or clinical predictions:

```json
{
  "estimated_aqi": 61.98191987741626,
  "model_version": "a2-gb-eaee2e56effc3b3",
  "model_assessment": {
    "health_vulnerability": {
      "probability": 0.06713602268263401,
      "threshold": 0.2,
      "above_threshold": false,
      "target": "VULNERABLE_HEALTH",
      "interpretation": "self_reported_fair_or_poor_general_health",
      "model_version": "a2-gbc-isotonic-9a84107e8c73"
    },
    "exposure_persona": {
      "cluster_id": 1,
      "severity_rank": 1,
      "zone": "Green Zone",
      "interaction_index": 4.161219578803422,
      "assignment_method": "nearest_cluster_centroid",
      "model_version": "a2-agglomerative-77dcd2138c63"
    }
  }
}
```

## POST /api/v1/advisories/exposure

The separate exposure endpoint remains available for clients needing guidance for an explicitly
user-entered AQI exposure scenario.
This endpoint uses the same strict profile contract but does not require a historical date:

```json
{
  "location_id": "california",
  "daily_aqi_exposure": 75,
  "include_model_assessment": true,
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
```

`daily_aqi_exposure` must be a strict finite JSON number from 0 to 500. The selected location is
context only; this endpoint does not fetch local measurements. It applies the same deterministic
guidance rules as the historical route. With `include_model_assessment: true`, Models 1 and 3 also
run; Model 2 does not run because the AQI value is user-supplied. If the flag is omitted or false,
the endpoint retains its model-independent rule behavior and `model_assessment` is `null`. The value
is a scenario, not a measured reading or forecast, and profile details are not saved.

### Contract and metadata

The existing nine-field profile request and historical GET contracts remain intact. Historical and
today/tomorrow advisories include validated Model 1/3 assessments, while the user-entered scenario
includes them only when explicitly requested. `/metadata` exposes each model version and its
capabilities. `personalized_advisories=true` means model-enabled historical and seasonal advisories plus separate
rule-based guidance are available; it does not mean the models are clinically validated.

## Errors and failure order

| Status / code | Meaning |
| --- | --- |
| 400 `http_error` | Body cannot be decoded, such as invalid UTF-8 |
| 413 `request_too_large` | POST body exceeds 65,536 bytes (64 KiB), including streamed bodies |
| 415 `unsupported_media_type` | Expected `application/json` |
| 422 `validation_error` | Missing, extra or incorrectly typed fields; invalid date/age/boolean |
| 404 `location_not_found` | Unsupported historical location |
| 422 `date_out_of_coverage` | Date outside the selected location's coverage |
| 404 `historical_record_not_found` | No exact record inside coverage |
| 503 `data_unavailable` | Verified dataset unavailable |
| 503 `model_unavailable` | Model provider disabled, failed startup or unavailable during inference |
| 500 `prediction_failed` | Inference exception; no replacement output |
| 500 `invalid_model_output` | Invalid/nonfinite/out-of-range AQI or mismatched model version |
| 500 `data_mapping_error` | Native measurement-unit mismatch |
| 500 `internal_error` | Unexpected application failure, with a safe generic response |

Actual POST body bytes are limited before JSON parsing, content-type checks, historical lookup or
inference. Bodies above 64 KiB return 413 with the usual error envelope, request ID, CORS and
no-store. No Content-Length header is required; streamed bytes are counted. Oversized bodies also
return 413 before a trailing-slash redirect. Exactly 65,536 bytes are allowed if the JSON is valid.

Malformed JSON within that limit is rejected during parsing. Historical lookup precedes inference. Guidance is never
created without a validated model estimate; reference AQI is not a fallback. A disabled provider still
returns `model_unavailable`; `advisory_unavailable` is no longer the normal loaded-A2 result.

Error JSON has the existing shape:

```json
{"error":{"code":"model_unavailable","message":"No ready model provider is integrated.","details":[],"request_id":"<server-generated-id>"}}
```

The request ID matches the response header. Values, unknown key names, exception text and profile
contents are omitted. Extra-field details identify the containing `body`/`body.profile` object.
Profiles and per-user results are not stored or logged. Derived guidance may imply sensitivity, so
frontend logs, analytics and persistence must not capture it. Use canonical paths to avoid redirects.

## Review and verification

Trace `PredictionService.advisory()` through the validated AQI estimate, profile assessment and
`build_guidance()`. Review [advisory-guidance.md](advisory-guidance.md) and the boundary/combination
tests. The rule engine is deterministic and uses no network call. The shared provider lock, strict
model-version checks, CORS, no-store headers and safe failures apply to all three POST routes.

[Advisory verification](advisory-verification.md) records the executed checks and protected hashes.

# Historical and health API contracts

Historical data resources use GET and are documented at /docs and /openapi.json. They return JSON
and include X-Request-ID. Actual dataset rows and AQI-history regression projections are
distinguished; none represents a live observation.
POST contracts are documented in [prediction-api.md](prediction-api.md). The `a2_aqi` provider
loads the selected three-model A2 bundle; the default `unavailable` setting disables model
operations.

## GET /api/v1/metadata

No parameters. Returns dataset ID/version/status, expected and verified row counts, date coverage,
source and processed-data checksums, columns/types/units, categories, supported granularities, capabilities,
model status, quality results, limitations and warnings.

200 example excerpt with the default disabled model provider (columns/quality/limitations and
other unchanged fields omitted here). With `a2_aqi`, historical AQI, health-vulnerability and
persona-estimation capabilities are true; the refreshed regressor and persona model versions are
`a2-gb-eaee2e56effc3b3` and `a2-agglomerative-77dcd2138c63`, while the retained health classifier
is `a2-gbc-isotonic-9a84107e8c73`. The bundle is
`a2-latest-2021-2026-three-models-v2`. `personalized_advisories` means the model-enabled historical or
today/tomorrow AQI-history assessment and separate rule-based guidance are available. `evaluation_metrics` remains null in
the public response; recomputed values and their limits are documented in the model provenance:

~~~json
{
  "dataset": {
    "id": "phas-processed-daily-aqi-2021-2026",
    "version": "sha256:ce2791851b01ea9e5528d3c936e0791109c5995b30c7c391a4a2d127a21edcca",
    "status": "ready",
    "start_date": "2021-01-01",
    "end_date": "2026-05-31",
    "expected_row_count": 7844,
    "verified_row_count": 7844,
    "source": {
      "source_file": "processed_latest_2021-2026.csv",
      "source_sha256": "d908d616e524e476e51ced6c5ec9354d277c1cf1db12504a704c4cf1e1f6074f",
      "csv_sha256": "ce2791851b01ea9e5528d3c936e0791109c5995b30c7c391a4a2d127a21edcca",
      "processing_notebook": "data_clean/AQI_2021_2023.ipynb"
    }
  },
  "pollutant_units": {
    "pm25": "ug/m3",
    "pm10": "ug/m3",
    "no2": "ppb",
    "o3": "ppm",
    "so2": "ppb"
  },
  "capabilities": {
    "historical_data": true,
    "historical_aqi_estimation": false,
    "health_vulnerability_estimation": false,
    "exposure_persona_assignment": false,
    "personalized_advisories": false,
    "user_supplied_aqi_guidance": true,
    "future_forecasting": false,
    "hourly_data": false,
    "profile_persistence": false
  },
  "models": {
    "status": "not_configured",
    "bundle_version": null,
    "aqi_model_version": null,
    "vulnerability_model_version": null,
    "persona_model_version": null,
    "evaluation_metrics": null
  }
}
~~~

When provenance is readable but the CSV is unavailable/invalid, this endpoint returns 200 with
dataset.status="unavailable", verified_row_count=null, quality=null, historical_data=false and
an explanatory warning. Missing or invalid provenance returns 503. An expected count is not a
claim that unavailable data have been verified.

`user_supplied_aqi_guidance` is always true: it indicates that the user-entered exposure-scenario
guidance endpoint is available without the historical AQI model. `personalized_advisories` indicates model-backed historical and seasonal advisory requests. The exposure route remains
model-independent by default; clients can explicitly request Models 1/3 for an entered-AQI
scenario, in which case the provider must be ready.

`future_forecasting=false` means the project has no validated forecast model. A separate
AQI-history regression projection endpoint is available when the three-model provider is ready; its
limitations and data source are explicit in each response.

## GET /api/v1/locations

No parameters. 200 contains all supported locations, actual record counts and inclusive date coverage:

~~~json
{
  "items": [
    {
      "id": "california",
      "name": "California",
      "start_date": "2021-01-01",
      "end_date": "2026-05-31",
      "record_count": 1977
    },
    {
      "id": "illinois",
      "name": "Illinois",
      "start_date": "2021-01-01",
      "end_date": "2026-04-30",
      "record_count": 1946
    },
    {
      "id": "new-york",
      "name": "New York",
      "start_date": "2021-01-01",
      "end_date": "2026-05-31",
      "record_count": 1977
    },
    {
      "id": "texas",
      "name": "Texas",
      "start_date": "2021-01-01",
      "end_date": "2026-04-30",
      "record_count": 1944
    }
  ]
}
~~~

Returns 503 if the approved dataset cannot be loaded.

## GET /api/v1/air-quality/{location_id}/latest

location_id must be an ID from /api/v1/locations; IDs are case-sensitive.
Returns the last available historical day, not a current measurement.
Pollutants retain the source units and separate mean/maximum values.

200 response for california:

~~~json
{
  "location_id": "california",
  "date": "2026-05-31",
  "aqi": 80,
  "category": "Moderate",
  "high_aqi_alert": false,
  "pollutants": {
    "pm25": {
      "mean": 5.4,
      "max": 5.4,
      "unit": "ug/m3"
    },
    "pm10": {
      "mean": 10.0,
      "max": 10.0,
      "unit": "ug/m3"
    },
    "no2": {
      "mean": 8.662963,
      "max": 29.5,
      "unit": "ppb"
    },
    "o3": {
      "mean": 0.057041999999999995,
      "max": 0.064,
      "unit": "ppm"
    },
    "so2": {
      "mean": 1.5,
      "max": 1.8,
      "unit": "ppb"
    }
  },
  "data_kind": "processed_historical",
  "is_live": false,
  "data_version": "sha256:ce2791851b01ea9e5528d3c936e0791109c5995b30c7c391a4a2d127a21edcca"
}
~~~

Unknown location: 404 location_not_found. Dataset unavailable: 503 data_unavailable.

## GET /api/v1/air-quality/{location_id}/history

| Parameter | Required | Rules |
| --- | --- | --- |
| location_id | yes, path | Canonical ID from locations |
| start_date | yes, query | Valid calendar date, exactly YYYY-MM-DD |
| end_date | yes, query | Valid calendar date, exactly YYYY-MM-DD |
| granularity | no, query | daily (default), monthly or yearly |

Both dates are inclusive and must be inside the selected location's published coverage.
start_date must not exceed end_date. Extra query parameters are rejected.
Date-times, epoch values and compact dates are not accepted as calendar dates.

Request:
GET /api/v1/air-quality/california/history?start_date=2021-01-01&end_date=2021-01-01

Actual 200 response:

~~~json
{
  "location_id": "california",
  "start_date": "2021-01-01",
  "end_date": "2021-01-01",
  "granularity": "daily",
  "items": [
    {
      "period_start": "2021-01-01",
      "period_end": "2021-01-01",
      "mean_aqi": 62,
      "min_aqi": 62,
      "max_aqi": 62,
      "sample_count": 1
    }
  ],
  "summary": {
    "mean_aqi": 62,
    "min_aqi": 62,
    "max_aqi": 62,
    "high_aqi_days": 0,
    "sample_count": 1
  },
  "category_counts": {
    "Good": 0,
    "Moderate": 1,
    "Unhealthy for Sensitive Groups": 0,
    "Unhealthy": 0,
    "Very Unhealthy": 0,
    "Hazardous": 0
  },
  "data_kind": "processed_historical",
  "is_live": false,
  "data_version": "sha256:ce2791851b01ea9e5528d3c936e0791109c5995b30c7c391a4a2d127a21edcca"
}
~~~

### Aggregation rules

- Filter actual dated records first; never impute or generate records.
- Daily points contain one observed processed day.
- Monthly/yearly buckets follow calendar boundaries and are clipped to the requested interval.
- Calculate each bucket's mean/min/max from its daily rows; report sample_count.
- Calculate overall summary directly from all selected daily rows, not the average of bucket means.
- Count categories and high-AQI alerts from daily records.
- Return chronological points. Category counts include all six A2 categories, including zeros.
- Do not classify monthly/yearly means as official daily AQI categories.
- A valid gap returns items=[], null mean/min/max and zero counts.
  It does not fabricate a zero AQI observation. The approved current CSV has no missing dates.

Actual partial-month example:
GET /api/v1/air-quality/california/history?start_date=2021-12-30&end_date=2022-01-01&granularity=monthly

~~~json
{
  "location_id": "california",
  "start_date": "2021-12-30",
  "end_date": "2022-01-01",
  "granularity": "monthly",
  "items": [
    {
      "period_start": "2021-12-30",
      "period_end": "2021-12-31",
      "mean_aqi": 45.5,
      "min_aqi": 42,
      "max_aqi": 49,
      "sample_count": 2
    },
    {
      "period_start": "2022-01-01",
      "period_end": "2022-01-01",
      "mean_aqi": 55,
      "min_aqi": 55,
      "max_aqi": 55,
      "sample_count": 1
    }
  ],
  "summary": {
    "mean_aqi": 48.666666666666664,
    "min_aqi": 42,
    "max_aqi": 55,
    "high_aqi_days": 0,
    "sample_count": 3
  },
  "category_counts": {
    "Good": 2,
    "Moderate": 1,
    "Unhealthy for Sensitive Groups": 0,
    "Unhealthy": 0,
    "Very Unhealthy": 0,
    "Hazardous": 0
  },
  "data_kind": "processed_historical",
  "is_live": false,
  "data_version": "sha256:ce2791851b01ea9e5528d3c936e0791109c5995b30c7c391a4a2d127a21edcca"
}
~~~

The two bucket means are 45.5 and 55, but the overall mean is 48.666666666666664 because the
buckets contain two days and one day. The response retains numeric precision for client formatting.

## GET /api/v1/air-quality/{location_id}/records

This daily-record endpoint supports the History page's full 2021-through-today view:

- `start_date` and `end_date` are required inclusive ISO dates.
- The range must start on or after 2021-01-01 and end no later than today.
- Actual records come directly from the verified CSV through each state's latest available date
  (partial 2026 coverage).
- Later dates are estimated by a Random Forest AQI-history regression when the model provider is ready. It was
  trained directly on all available 2021–2026 daily AQI targets with location and calendar features.
- Projected pollutant means/maxima use the average same-calendar-day profile from available years
  (February 29 uses February 28 and March 1); these values are context, not model inputs.
- Each row identifies `data_kind`, model version, baseline sample count, AQI category, alert state
  and all five pollutant mean/max pairs. It does not claim projected values were observed.
- `projection_status` is `not_requested`, `ready` or `unavailable`. If the provider is unavailable,
  actual rows are still returned with `projection_status="unavailable"` and a warning; projected
  rows are not fabricated. Model execution failures still return a normal error response.

The existing `/history` endpoint remains the actual-only aggregation API and its date range remains
within the CSV coverage. `future_forecasting=false` in metadata is intentional: this historical
projection is not a validated forecast.

### Errors

| Status | Code | Trigger |
| --- | --- | --- |
| 422 | validation_error | Missing/malformed date, reversed dates, unsupported granularity or extra query field |
| 422 | date_out_of_coverage | Valid dates outside the selected location's coverage |
| 404 | location_not_found | Unknown canonical location ID |
| 503 | data_unavailable | Missing/invalid/checksum-mismatched approved CSV |
| 500 | internal_error | Unexpected failure, without raw exception details |

Errors use the shared JSON envelope:

~~~json
{
  "error": {
    "code": "date_out_of_coverage",
    "message": "Requested dates must fall within location coverage.",
    "details": [
      {"field": "query", "message": "Available dates: 2021-01-01 through 2026-05-31."}
    ],
    "request_id": "<server-generated-id>"
  }
}
~~~

The request ID is generated at runtime and matches X-Request-ID.

## GET /health/live

No parameters. Returns 200 `{"status":"alive"}` while the HTTP process is running, even when
startup data/model loading fails. It does not establish that predictions can run.

## GET /health/ready

No parameters. With verified data and the loaded `a2_aqi` provider, returns 200:

~~~json
{"status":"ready","data":"ready","models":"ready"}
~~~

Otherwise returns 503, for example when the default provider is disabled:

~~~json
{"error":{"code":"services_not_ready","message":"Required application components are not ready.","details":[{"field":"models","message":"not_configured"}],"request_id":"<server-generated-id>"}}
~~~

Details list only unready components (`data` or `models`). Readiness reflects startup state;
it is not a continuous inference probe. Check metadata for capabilities: loaded AQI inference also enables the downstream rule-based
advisory layer. This is not evidence of clinical validation. Repair failed assets and restart.

## Review guide and ownership

Trace one history request through HistoryQuery, the router, get_historical_data, the loaded service
and HistoryResponse. Explain where dates are validated, how buckets are formed, why daily weighting
matters and why no response promises current conditions.

Issac owns these FastAPI/data-service components. Boon Pin consumes the JSON in React/D3.
Cheng Wei retains ownership of model preprocessing, inference and postprocessing.
Ashish coordinates full-system integration. Frontend wiring remains a separate team task.

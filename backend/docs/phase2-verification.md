# PHAS Phase 2 verification and review

Verified 25 October 2026. Work stopped after Phase 2.

## Outcome

Implemented the four planned historical-data APIs using only the genuine processed A2 CSV.
All 140 tests passed (58 retained Phase 1 cases plus 82 additional cases), with 100% statement and
branch coverage of the current backend code. Ruff lint/format checks, pip check, and development-lock
consistency checks passed. No dependencies were added or changed.

The app was started with the existing runtime-only Python 3.13.5 environment, without pytest/httpx2.
All four data endpoints, /docs and /openapi.json returned 200 over real loopback HTTP.
Liveness returned 200; readiness returned the expected 503 because only models remain unconfigured.
The Uvicorn server shut down after verification.

The initial sandbox startup probe stalled in Windows asyncio's local socket-pair setup before
application startup. Granting network access for local tests resolved it; the earlier probe was stopped.
This was an execution-environment permission issue, not a data or application fallback.

## Scope and preservation

Repository: C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3
Branch remains feature/fastapi-backend, confirmed by reading .git/HEAD.
The user's independently verified clean Phase 1 baseline was used; the failing Git status command
was not repeated. No Git commands, commits, branch changes, push, publication or merge were performed.

All changes are under backend/. No pre-existing files outside backend/ changed, and none were deleted.
The A2 archive was read only. Its packaged CSV copy remains byte-for-byte identical to the member.
Both dependency lock files and the historical Phase 1 verification document remain unchanged.
The separate generated copy of this report under the chat's outputs folder is a user-facing deliverable,
not an additional repository change.

### Created (12)

- [backend/.gitattributes](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/.gitattributes)
- [backend/app/api/routers/air_quality.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/api/routers/air_quality.py)
- [backend/app/api/routers/metadata.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/api/routers/metadata.py)
- [backend/app/schemas/air_quality.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/schemas/air_quality.py)
- [backend/app/services/historical_data.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/services/historical_data.py)
- [backend/assets/data/processed_daily_aqi_2021_2023.csv](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/assets/data/processed_daily_aqi_2021_2023.csv)
- [backend/assets/data/provenance.json](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/assets/data/provenance.json)
- [backend/docs/api-contract.md](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/docs/api-contract.md)
- [backend/docs/data-provenance.md](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/docs/data-provenance.md)
- [backend/docs/phase2-verification.md](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/docs/phase2-verification.md)
- [backend/tests/test_historical_api.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/tests/test_historical_api.py)
- [backend/tests/test_historical_data.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/tests/test_historical_data.py)

### Changed (12)

- [backend/.env.example](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/.env.example)
- [backend/README.md](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/README.md)
- [backend/app/api/dependencies.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/api/dependencies.py)
- [backend/app/api/routers/health.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/api/routers/health.py)
- [backend/app/core/config.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/core/config.py)
- [backend/app/core/errors.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/core/errors.py)
- [backend/app/main.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/main.py)
- [backend/app/services/__init__.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/app/services/__init__.py)
- [backend/pyproject.toml](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/pyproject.toml)
- [backend/tests/test_config.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/tests/test_config.py)
- [backend/tests/test_health.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/tests/test_health.py)
- [backend/tests/test_server.py](C:/Users/ASUS/OneDrive/Documents/GitHub/Assignment3/backend/tests/test_server.py)

The existing health/server tests remain, with readiness and OpenAPI assertions updated for real
data readiness and the four additional routes. The config tests gained one relative-path case.

## Provenance

Original archive:
C:\Users\ASUS\Downloads\Assignment-2-BoonPin_DataProcessing (4).zip

Original member:
Assignment-2-BoonPin_DataProcessing/processed_data/processed_daily_aqi_2021_2023.csv

Archive SHA-256:
0373f8823a207b7abe5063cea17ddd007558f61be6a57b0bfc25ac24ab570ba9

CSV SHA-256:
d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24

The original 649,401 CSV bytes were copied unchanged into backend/assets/data/.
backend/.gitattributes protects this exact CSV from Windows Git line-ending conversion.

Schema: 15 columns, including STATE/DATE, ten pollutant mean/maximum measurements, DAILY_AQI,
AQI_CATEGORY and HIGH_AQI_ALERT. Mean/max concentrations are parsed as finite nonnegative floats;
AQI/alert are parsed as integers; dates must be ISO calendar dates. Alert is a boolean in JSON.

Coverage: 4,380 rows, four states, 1,095 daily records per state, 2021-01-01 through 2023-12-31.
No missing cells/dates or duplicate state/date keys. Categories/alerts agree with the recorded AQI.
Pollutant means do not exceed their maxima. Observed AQI range: 21 to 187.

Units: PM2.5/PM10 ug/m3, NO2/SO2 ppb, ozone ppm, as recorded in source columns/notebook.
These have not been independently reconciled against absent raw EPA source measurements.

## Endpoints and actual examples

All production endpoints in Phase 2 use GET. No prediction or advisory endpoint is implemented.

| Endpoint | Purpose |
| --- | --- |
| /api/v1/metadata | Coverage, source checksums, 15 columns/types/units, quality and capability flags |
| /api/v1/locations | Four canonical state IDs, 1,095 records each and date coverage |
| /api/v1/air-quality/{location_id}/latest | Last historical daily record and original-unit pollutant values |
| /api/v1/air-quality/{location_id}/history | Inclusive date filter; daily/monthly/yearly calendar aggregation |

Metadata excerpt:
~~~json
{
  "dataset": {
    "status": "ready",
    "verified_row_count": 4380,
    "start_date": "2021-01-01",
    "end_date": "2023-12-31"
  },
  "capabilities": {
    "historical_data": true,
    "historical_aqi_estimation": false,
    "personalized_advisories": false,
    "future_forecasting": false,
    "hourly_data": false,
    "profile_persistence": false
  }
}
~~~

Locations: california, illinois, new-york and texas. Full actual response examples and every parameter
are recorded in backend/docs/api-contract.md.

Latest California response excerpt:
~~~json
{
  "location_id": "california",
  "date": "2023-12-31",
  "aqi": 90,
  "category": "Moderate",
  "high_aqi_alert": false,
  "pollutants": {
    "pm25": {
      "mean": 9.035869565217391,
      "max": 28.5,
      "unit": "ug/m3"
    },
    "pm10": {
      "mean": 14.793103448275861,
      "max": 36,
      "unit": "ug/m3"
    },
    "no2": {
      "mean": 8.50628085106383,
      "max": 36.9,
      "unit": "ppb"
    },
    "o3": {
      "mean": 0.021767083916083917,
      "max": 0.067,
      "unit": "ppm"
    },
    "so2": {
      "mean": 0.2714651904761905,
      "max": 2,
      "unit": "ppb"
    }
  },
  "data_kind": "processed_historical",
  "is_live": false,
  "data_version": "sha256:d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24"
}
~~~

History: california, 2021-01-01 through 2021-01-01, default daily:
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
  "data_version": "sha256:d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24"
}
~~~

For monthly aggregation over 2021-12-30 through 2022-01-01:
- December bucket: mean 45.5 over two days.
- January bucket: mean 55 over one day.
- Overall mean: 48.666666666666664 over three days.

The overall mean comes from the actual daily observations, not an average of the two bucket means.
All points carry sample_count. Missing days are not generated, interpolated or replaced with zero.

## Error cases verified

- Invalid/missing dates, reversed ranges, unsupported granularity and extra query fields: 422.
- Valid dates outside location coverage: 422 date_out_of_coverage.
- Unknown location: 404 location_not_found.
- Missing, malformed or checksum-mismatched CSV: 503 data_unavailable.
- Missing/invalid manifest: metadata returns 503.
- With readable provenance but unavailable CSV, metadata clearly says unavailable, with null verified
  count/quality and historical_data=false. No substitute data are served.
- Existing error/request-ID and CORS conventions remain active.

## Review the implementation

1. main.py loads the manifest/CSV once in lifespan and sets actual data readiness.
2. services/historical_data.py validates bytes, schema, row semantics, counts and coverage.
3. Frozen records and immutable per-state indexes prevent request handling from altering the source.
4. schemas/air_quality.py validates exact ISO query dates, ordering and allowed granularity.
5. Routers use dependency injection; they do not contain data processing.
6. History filters days first, then buckets them by calendar periods clipped to the query.
7. Summaries, category counts and alerts use the underlying selected daily rows.
8. Metadata exposes provenance and limitations without local filesystem paths.

Source processing and raw-data limitations are documented in backend/docs/data-provenance.md.
Synthetic records exist only in explicitly named test helpers and pytest temporary directories.
The packaged production CSV is always checked against its approved hash.

## Remaining limitations

- Data are processed state aggregates for 2021-2023, not live observations or station/city readings.
- The A2 notebook applied outlier capping, aggregation and forward/backward filling.
  Cell-level imputation provenance is absent.
- AQI is project-derived using EPA-style breakpoints; official compliance is not independently certified.
- Raw data are absent, so original units, averaging periods and preprocessing cannot be fully reproduced.
- No hourly, CO, weather, future forecast or model outputs are available.
- Model readiness remains unconfigured, so overall readiness correctly stays 503.
- A browser visual walkthrough of the expanded Swagger operations remains an independent manual check;
  automated tests verified docs HTML, OpenAPI contracts and real HTTP endpoint behavior.

## Independent local verification

From PowerShell:
~~~powershell
Set-Location "C:\Users\ASUS\OneDrive\Documents\GitHub\Assignment3\backend"
.\.venv\Scripts\python.exe -m pytest --cov=app --cov-report=term-missing
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe -m pip check
Get-FileHash .\assets\data\processed_daily_aqi_2021_2023.csv -Algorithm SHA256
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload --reload-dir app
~~~

With the server running, use /docs or a second PowerShell window:
~~~powershell
curl.exe -s http://127.0.0.1:8000/api/v1/metadata
curl.exe -s http://127.0.0.1:8000/api/v1/locations
curl.exe -s http://127.0.0.1:8000/api/v1/air-quality/california/latest
curl.exe -s "http://127.0.0.1:8000/api/v1/air-quality/california/history?start_date=2021-12-30&end_date=2022-01-01&granularity=monthly"
~~~

Optionally verify the Git attribute locally from the repository root:
~~~powershell
git check-attr text -- backend/assets/data/processed_daily_aqi_2021_2023.csv
~~~

Expected attribute value: text: unset, preserving the original bytes.

Issac owns the API/data service, Boon Pin owns React/D3, Cheng Wei owns model inference and
pre/postprocessing, and Ashish owns team integration. No Phase 3 work has begun.

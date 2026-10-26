# PHAS FastAPI backend - Phase 3B (AQI integrated; advisory unresolved)

The backend now serves verified historical air-quality data from the supplied A2 processed CSV.
It includes the Phase 1 application factory, configuration, CORS, safe JSON errors and health checks.
It now includes strict prediction/advisory POST contracts. The default provider is unavailable and
returns 503 unless the verified A2 AQI provider is enabled as described below.
Real AQI estimation is implemented; personalized advisories remain unavailable due to demonstrated
source mapping inconsistencies. There is no future forecast or profile persistence.


## Phase 4 reliability verification

Phase 4 preserves the Phase 3B AQI provider and unavailable-advisory behavior. The model-enabled suite
now has 341 passing tests and 100% measured application statement/branch coverage. New checks cover
mixed concurrent requests, startup failures, restart recovery, safe transient failures and privacy.
Unknown JSON/query field names are redacted from errors; duplicate container errors are collapsed.
Prediction/advisory redirects also use no-store, and generated response request IDs stay unambiguous.

See docs/phase4-verification.md for measured local performance and exact evidence, and
docs/frontend-integration.md for the current prototype mismatches and concrete acceptance cases.
No frontend wiring, model retraining, advisory generation or Phase 5 cleanup is included.

Use --no-access-log in the server commands below so Uvicorn does not log request URLs. The app never
logs profile bodies; the frontend must also keep profiles out of URLs and telemetry.

## Real A2 model setup (separate environment)

Keep the existing .venv for the verified foundation. In backend/, use Python 3.13 (64-bit Windows
3.13.5 verified), create a separate model environment and install both hash-locked dependency sets:

~~~powershell
& "C:\Users\ASUS\AppData\Local\Programs\Python\Python313\python.exe" -m venv .venv-model
.\.venv-model\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.lock -r requirements-model.lock
.\.venv-model\Scripts\python.exe -m pip check
$env:PHAS_MODEL_PROVIDER = "a2_aqi"
.\.venv-model\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload --reload-dir app --no-access-log
~~~

Runtime-only installs combine requirements.lock with requirements-model.lock instead of the dev lock.
No ZIP is required to run the API: the unchanged regressor is packaged in assets/models/.
With a2_aqi and valid assets, /health/ready is 200, AQI POSTs return genuine estimates and metadata
advertises historical_aqi_estimation=true, personalized_advisories=false. Advisory POSTs return
503 advisory_unavailable. Readiness describes the configured AQI service, not unavailable advice.
The default unavailable setting preserves historical-only startup and the previous bridge behavior.
See docs/phase3b-model-integration.md for evidence, limitations and the unresolved advisory mapping.

## Historical-only Windows setup

Use Python 3.13. Python 3.13.5 was verified on this machine. From PowerShell:

~~~powershell
Set-Location "C:\Users\ASUS\OneDrive\Documents\GitHub\Assignment3\backend"
$phase3Python = "C:\Users\ASUS\AppData\Local\Programs\Python\Python313\python.exe"
& $phase3Python --version
& $phase3Python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.lock
.\.venv\Scripts\python.exe -m pip check
~~~

The existing environment can be reused; Phase 3A adds no dependencies.
Runtime-only installations use requirements.lock instead. Development dependencies include runtime
dependencies plus pytest, Ruff and pip-tools. TestClient uses the locked httpx2 version expected by
the installed Starlette. Do not copy virtual environments between machines.

The Python launcher did not list the installed interpreter during verification, so use the full
interpreter path if needed. Teammates should substitute their own repository/interpreter paths.
Calling .venv's Python directly avoids PowerShell activation-policy issues.

If a sandbox denies its default temporary directory, create a task-local temporary directory and retry:

~~~powershell
New-Item -ItemType Directory -Force .cache\tmp | Out-Null
$env:TEMP = (Resolve-Path .cache\tmp).Path
$env:TMP = $env:TEMP
~~~

## Configuration

Defaults work without .env. Copy .env.example to .env only when customization is needed.
Process environment variables override .env, which overrides defaults.

| Setting | Default | Purpose |
| --- | --- | --- |
| PHAS_MODEL_PROVIDER | unavailable | unavailable or a2_aqi; enables only validated historical AQI |
| PHAS_APP_NAME | PHAS API | OpenAPI title |
| PHAS_ENVIRONMENT | development | development/test/production label |
| PHAS_CORS_ORIGINS | localhost:5173 and 127.0.0.1:5173 HTTP origins | Explicit browser allowlist |
| PHAS_DATA_PATH | assets/data/processed_daily_aqi_2021_2023.csv | Approved CSV location |

Relative data paths and .env resolve from backend/, regardless of working directory.
PHAS_CORS_ORIGINS is a JSON array of exact HTTP(S) origins, without paths/trailing slashes.
Invalid settings fail startup. The environment label does not change readiness or enable models.
A custom data path must point to bytes matching the approved provenance checksum.

## Development server

From backend/:

~~~powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload --reload-dir app --no-access-log
~~~

Open http://127.0.0.1:8000/docs or http://127.0.0.1:8000/openapi.json.
Swagger UI uses FastAPI's default CDN and requires browser internet access.
Use Ctrl+C to stop. --reload is for development only; restart after changing dataset assets or .env.
If port 8000 is occupied, choose another port and update the frontend API base URL.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /health/live | HTTP process liveness |
| GET | /health/ready | Data/model readiness |
| GET | /api/v1/metadata | Coverage, columns, provenance, quality and capabilities |
| GET | /api/v1/locations | Supported states and coverage |
| GET | /api/v1/air-quality/{location_id}/latest | Latest available historical daily record |
| GET | /api/v1/air-quality/{location_id}/history | Inclusive date filter; daily/monthly/yearly aggregates |
| POST | /api/v1/predictions/aqi | Historical prediction contract; default 503 |
| POST | /api/v1/advisories | Strict adult-profile advisory contract; default 503 |

Locations: california, illinois, new-york, texas. Coverage: 2021-01-01 to 2023-12-31.

Normal Phase 3A startup gives /health/live 200 and /health/ready 503: data is ready, while models
remain not_configured. This is intentional. If the CSV or provenance fails verification, the server
keeps liveness available, logs a safe failure code and returns 503 from affected data routes.
There is no fallback dataset.

See docs/api-contract.md for historical parameters/examples. See docs/prediction-api.md for exact
POST contracts and docs/model-handoff.md for Cheng Wei's provider interface and acceptance evidence.
See docs/data-provenance.md and assets/data/provenance.json for the exact source/checksums and limitations.
docs/phase1-verification.md preserves the historical Phase 1 record.

## Data logic and review order

1. core/config.py resolves the approved dataset path.
2. main.py lifespan loads provenance and the CSV once; it sets readiness from actual loading results.
3. services/historical_data.py checks the exact checksum, schema, rows, unique keys and coverage.
4. Records are indexed as immutable per-state tuples. API requests never modify source records.
5. schemas/air_quality.py validates query dates/granularity and declares public response types.
6. Routers call the service through api/dependencies.py; no data processing lives in the frontend.
7. History filters real days first, then creates calendar buckets. Summaries use all daily rows.
8. Metadata reports processed-data limitations and leaves model/forecast capabilities false.

The standard library handles this 4,380-row dataset without pandas or new package installations.
There is no new cleaning, AQI calculation, unit conversion, interpolation or forecasting.
The SHA-256 guard prevents an unreviewed CSV from being served.
.gitattributes preserves the CSV's exact bytes across Windows Git checkouts.

The health/router tests were retained, with expected readiness and OpenAPI path assertions updated
for the additional historical routes. Test-only validation/failure probes never enter the production API.

## Validation, errors and CORS

APIModel uses strict fields, rejects extras and disallows NaN/infinity.
History dates accept only valid YYYY-MM-DD calendar dates and must fit location coverage.
Responses use the shared error envelope with X-Request-ID. Input values, exception text and local
paths are not exposed in API error messages.

Allowed origins can use GET/POST with Content-Type and read X-Request-ID; credentials are disabled.
POST preflight permission does not create prediction routes. Disallowed origins receive no CORS
authorization. CORS is not authentication. Starlette handles OPTIONS preflight with its native response.

## Independent verification

~~~powershell
.\.venv\Scripts\python.exe -m pytest --cov=app --cov-report=term-missing
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe -m pip check
Get-FileHash .\assets\data\processed_daily_aqi_2021_2023.csv -Algorithm SHA256
~~~

Expected CSV hash:
d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24

With Uvicorn running:

~~~powershell
curl.exe -i http://127.0.0.1:8000/health/live
curl.exe -i http://127.0.0.1:8000/health/ready
curl.exe -s http://127.0.0.1:8000/api/v1/metadata
curl.exe -s http://127.0.0.1:8000/api/v1/locations
curl.exe -s http://127.0.0.1:8000/api/v1/air-quality/california/latest
curl.exe -s "http://127.0.0.1:8000/api/v1/air-quality/california/history?start_date=2021-12-30&end_date=2022-01-01&granularity=monthly"
~~~

Try date boundaries, another state and an invalid date in /docs.
For the partial-month example, expect bucket means 45.5 and 55 with counts 2 and 1;
the overall mean is approximately 48.6667, based on three daily observations.

Tests use the genuine packaged CSV for records and HTTP behavior. Explicitly synthetic temporary
fixtures are confined to tests for gaps and malformed data. A short-lived Uvicorn server exercises
the same factory over loopback HTTP and shuts down after verification.

## Dependency maintenance

Direct ranges live in pyproject.toml. Keep the reviewed lock files for reproducible installs.
The original runtime/development locks remain unchanged. Optional inference dependencies are
exactly pinned in requirements-model.in and requirements-model.lock.
For an intentional future dependency change:

~~~powershell
.\.venv\Scripts\python.exe -m piptools compile --generate-hashes --allow-unsafe --strip-extras --no-build-isolation --output-file requirements.lock pyproject.toml
.\.venv\Scripts\python.exe -m piptools compile --generate-hashes --allow-unsafe --strip-extras --no-build-isolation --extra dev --constraint requirements.lock --output-file requirements-dev.lock pyproject.toml
~~~

Rerun installation and checks after reviewed updates. The model lock can be regenerated with:

~~~powershell
.\.venv-model\Scripts\python.exe -m piptools compile --generate-hashes --output-file requirements-model.lock requirements-model.in
~~~

Do not casually upgrade model dependencies: artifact loading checks the verified core versions.
See the model integration document for the observed training and runtime versions.

## Team and submission boundaries

Issac owns FastAPI/data APIs and backend tests. Boon Pin owns React/D3. Cheng Wei owns model
loading, preprocessing, inference and postprocessing. Ashish coordinates system integration.

Review and understand each component and acknowledge AI assistance according to the assignment brief.
Use this README for setup, and place substantive system explanations/evidence in the main report.

Keep .venv, .venv-model, .cache, .env and test caches out of Git/submission ZIPs.
Remain on feature/fastapi-backend. Phase 3B includes the user-authorized A2 AQI integration;
personalized advice is unresolved. No commit, push, merge or Phase 4/5 work is included.

## References

- FastAPI lifespan: https://fastapi.tiangolo.com/advanced/events/
- FastAPI query models: https://fastapi.tiangolo.com/tutorial/query-param-models/
- FastAPI errors: https://fastapi.tiangolo.com/tutorial/handling-errors/
- FastAPI testing: https://fastapi.tiangolo.com/tutorial/testing/
- Dataset and preprocessing source: the A2 archive and notebook recorded in docs/data-provenance.md.


## Phase 3A review and default POST check

1. Review schemas/prediction.py: all nine profile fields are required; age is an integer 18-85.
2. Review inference/contracts.py: EnvironmentInput contains only historical geography/date and the
   ten native pollutant measurements. Target AQI/category/alert fields are absent.
3. Review services/prediction.py: exact historical lookup happens before provider invocation.
4. Review inference/lifecycle.py: one validated metadata snapshot and one shared call lock.
5. Review core/middleware.py: prediction/advisory responses, including errors, use no-store.
6. Review tests/provider_fakes.py only as synthetic contract scaffolding, never a runtime provider.

With PHAS_MODEL_PROVIDER=unavailable, a valid AQI request returns 503 model_unavailable.
With a2_aqi, the same command returns a genuine AQI estimate:

~~~powershell
$phase3Body = '{"location_id":"california","date":"2021-01-01"}'
try {
    Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/v1/predictions/aqi -ContentType application/json -Body $phase3Body
} catch {
    $_.Exception.Response.StatusCode
    $_.ErrorDetails.Message
}
~~~

The catch handles a disabled/missing provider in Windows PowerShell and PowerShell 7.
Swagger Try it out is another option. Real numerical tests run in .venv-model; synthetic
providers remain confined to isolated contract tests.

The health profile exists only for request processing; no database, cache or profile/result history
is created. Neither the bridge nor its error handling logs profile values. Cheng Wei's future provider
must follow the same rule. Review/explain the code and document AI assistance under the assignment brief.

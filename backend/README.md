# PHAS FastAPI backend

PHAS serves historical air-quality data and estimates AQI using the trained Assignment 2 model.
It covers **4,380 daily records** for California, Illinois, New York and Texas, from
**1 January 2021 to 31 December 2023**. All readings and estimates describe historical conditions.
There is no live feed or future forecast.

The AQI model works when `PHAS_MODEL_PROVIDER=a2_aqi`. Advisory requests use that genuine estimate
and a separate set of EPA AirNow-based rules to return profile-aware historical guidance. The
recommendations are rule-based, not ML-generated medical advice or individual risk predictions.
The backend does not save health profiles. See [guidance rules and sources](docs/advisory-guidance.md).

## Start here: Windows setup

You need **64-bit Python 3.13** and a copy of this `backend` folder, including `assets/`.
Python 3.13.5 on Windows was tested. Other Python minor versions are outside the verified setup.
The A2 ZIP is not needed to run the server: the genuine CSV and regressor are packaged here.

Open PowerShell in `backend/`. Check your interpreter, then create a virtual environment:

```powershell
py -3.13 --version
py -3.13 -m venv .venv-model
.\.venv-model\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.lock -r requirements-model.lock
.\.venv-model\Scripts\python.exe -m pip check
```

If `py -3.13` cannot find Python, use your installed Python 3.13 executable instead:
`& 'C:\path\to\Python313\python.exe' -m venv .venv-model`.
Use a new environment; do not copy a teammate's virtual environment. Calling its Python directly
avoids PowerShell activation-policy issues. Do not overwrite an existing environment unnecessarily.

For a server without test tools, install `requirements.lock` and `requirements-model.lock`
instead of `requirements-dev.lock` and `requirements-model.lock`.
The dev lock already includes the base runtime dependencies. All locks include exact versions and
package hashes. Keep the model lock: loading deliberately rejects unverified core library versions.

Start the model-enabled server from `backend/`:

```powershell
$env:PHAS_MODEL_PROVIDER = 'a2_aqi'
.\.venv-model\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload --reload-dir app --no-access-log
```

Open [Swagger UI](http://127.0.0.1:8000/docs) or [OpenAPI JSON](http://127.0.0.1:8000/openapi.json).
Swagger's scripts use a CDN, so its page needs browser internet access. Stop with Ctrl+C.
`--reload` is for development; omit it for the demonstration if you do not need automatic code reload.
`--no-access-log` keeps request URLs out of Uvicorn logs. Never send profiles in URLs or telemetry.

With valid assets, both health routes return 200. A quick genuine prediction:

```powershell
$body = @{ location_id = 'california'; date = '2021-01-01' } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8000/api/v1/predictions/aqi' -ContentType 'application/json' -Body $body
```

Expect `estimated_aqi` about **61.94636884631777**, `reference_aqi` **62** and `is_live` **false**.
The reference is the stored comparison value; it is never a model input.

## Configuration

Defaults work without `.env`. Copy `.env.example` to `.env` only if needed and edit it locally.
Process environment variables override `.env`, which overrides defaults. Do not commit `.env`.

| Variable | Default | What it does |
| --- | --- | --- |
| `PHAS_MODEL_PROVIDER` | `unavailable` | Set `a2_aqi` to load the packaged regressor |
| `PHAS_APP_NAME` | `PHAS API` | Title shown in Swagger |
| `PHAS_ENVIRONMENT` | `development` | Label: `development`, `test` or `production`; does not enable features |
| `PHAS_CORS_ORIGINS` | `["http://localhost:5173","http://127.0.0.1:5173"]` | Exact browser origins allowed to read responses |
| `PHAS_DATA_PATH` | `assets/data/processed_daily_aqi_2021_2023.csv` | Location of the identical, checksum-verified CSV |

Relative data paths and `.env` resolve from `backend/`. CORS origins are a JSON array, without
paths, wildcards or trailing slashes. For example, if React runs on port 5174:

```powershell
$env:PHAS_CORS_ORIGINS = '["http://localhost:5174"]'
```

Restart after changing settings or repairing assets. Invalid settings fail startup. Missing or
changed data/model files leave liveness available and return safe 503 errors from affected routes.
There is no substitute dataset or model and no automatic file reload.

For historical data only, install the base lock (or dev lock for tests), omit the model lock,
and use `PHAS_MODEL_PROVIDER=unavailable`. Historical GET routes work, AQI POST returns
`503 model_unavailable`, and readiness returns `503 services_not_ready` because no model is configured.
This default is intentional; it does not mean the historical data failed to load.

## API overview

All eight routes use JSON. Request dates must be `YYYY-MM-DD`; location IDs are case-sensitive.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/health/live` | Process is running |
| GET | `/health/ready` | Both dataset and configured AQI model are ready |
| GET | `/api/v1/metadata` | Coverage, units, provenance, data quality and capabilities |
| GET | `/api/v1/locations` | Supported states and dates |
| GET | `/api/v1/air-quality/{location_id}/latest` | Last available historical record |
| GET | `/api/v1/air-quality/{location_id}/history` | Date-filtered daily/monthly/yearly AQI |
| POST | `/api/v1/predictions/aqi` | Real historical AQI estimate when enabled |
| POST | `/api/v1/advisories` | Profile-aware historical guidance from genuine AQI plus AirNow rules |

History requires `start_date` and `end_date`; `granularity` defaults to `daily`.
Both dates are inclusive. For example:

```text
/api/v1/air-quality/california/history?start_date=2021-12-30&end_date=2022-01-01&granularity=monthly
```

This returns two buckets with means 45.5 and 55, containing two days and one day. The overall
mean is 48.666666666666664, calculated from all three days, not by averaging the two bucket means.
No missing day is replaced with zero or fabricated values.

Read [GET contracts](docs/api-contract.md), [POST contracts](docs/prediction-api.md) and
[frontend handoff](docs/frontend-integration.md) for parameters, complete examples and acceptance cases.

## How the backend is organised

| Location | Responsibility and reason |
| --- | --- |
| `app/main.py` | Builds the app and loads/closes shared services once per server process |
| `app/core/` | Settings, safe JSON errors and request IDs shared by all routes |
| `app/api/routers/` | Defines URLs and HTTP responses; keeps data/model work outside route functions |
| `app/api/dependencies.py` | Gives routes the configured services and checks JSON content type |
| `app/schemas/` | Pydantic request/response contracts; rejects invalid or unexpected input |
| `app/services/historical_data.py` | Verifies the genuine CSV, finds records and aggregates actual days |
| `app/services/prediction.py` | Looks up a record, selects safe features and validates model results |
| `app/services/advisory.py` | Applies documented guidance after inference, without changing data or model inputs |
| `app/inference/` | Typed provider boundary, shared call lock and real A2 AQI adapter |
| `assets/` | Genuine data/model files and their provenance; needed at runtime |
| `tests/` | Regression, privacy, failure and genuine-model checks; synthetic fixtures stay here |
| `scripts/` | Optional numerical audit and local HTTP benchmark tools |
| `docs/` | Contracts, integration guidance and retained verification evidence |

See [architecture and model flow](docs/architecture.md) for the feature order and review guide.

## Validation and privacy

Requests reject extra fields, invalid dates, missing values and incorrect types. The advisory
contract requires integer age 18â€“85 and eight explicit JSON booleans; missing answers never become
`false`. Responses reject nonfinite and out-of-range model values. No result is clipped to hide an error.

Errors use `error.code`, `error.message`, `error.details` and `error.request_id`. The ID matches
`X-Request-ID`. Submitted values, unknown field names and raw exception text are not returned or logged.
Prediction/advisory responses and trailing-slash redirects use `Cache-Control: no-store`.
Both POST routes accept at most **65,536 body bytes (64 KiB)**. Larger bodies return
`413 request_too_large` before JSON parsing or inference, including chunked requests.
This also applies before a trailing-slash redirect; normal small requests are unchanged.
Profiles exist only while processing a request; there is no database or saved prediction history.

CORS allows GET/POST with `Content-Type` from configured origins and exposes `X-Request-ID`.
Credentials are disabled. CORS preflight uses Starlette's standard text 200/400 responses, not the
application JSON error format. CORS is browser access control, not authentication.

## Verification

Use the model-enabled development environment so genuine-model tests run rather than skip:

```powershell
.\.venv-model\Scripts\python.exe -m pytest --cov=app --cov-branch --cov-report=term-missing
.\.venv-model\Scripts\python.exe -m ruff check .
.\.venv-model\Scripts\python.exe -m ruff format --check .
.\.venv-model\Scripts\python.exe -m pip check
.\.venv-model\Scripts\python.exe -m piptools sync --dry-run requirements-dev.lock requirements-model.lock
Get-FileHash .\assets\data\processed_daily_aqi_2021_2023.csv -Algorithm SHA256
Get-FileHash .\assets\models\daily_aqi_regressor.joblib -Algorithm SHA256
```

The data hash is `d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24`.
The model hash is `40efcfb95ec28a468086a5b5f694377c1e5d391aa4df8e6c9d20f65542cfa6ff`.
The latest critical review and fixes are in [final backend review](docs/final-backend-review.md).
The preceding guidance results remain in [advisory verification](docs/advisory-verification.md).
The earlier [backend audit](docs/phase5-verification.md) remains a dated historical record.
Coverage measures executed application code; it does not prove model accuracy or complete UI integration.

Run the reusable HTTP acceptance check (starts and stops its own real model-enabled Uvicorn server):

```powershell
.\.venv-model\Scripts\python.exe scripts/verify_http.py
```

It checks all routes, numerical anchors, guidance, CORS, privacy, oversized bodies, recovery and
80 concurrent requests. It exits with an error if a check fails and writes successful evidence to
`.cache/http-verification.json`. Synthetic profile examples stay out of the saved evidence.

Optional local performance check (starts and stops its own Uvicorn processes):

```powershell
.\.venv-model\Scripts\python.exe scripts/benchmark_api.py --startup-runs 3 --requests 64 --concurrency 1 4 8 16 --output .cache/performance.json
```

This checks real model output, repeatability, headers and concurrent HTTP responses. Local timings
are not public-deployment capacity guarantees. The offline `scripts/audit_a2_models.py --archive
'<path-to-A2-ZIP>'` audit additionally needs the original archive; running the API and tests does not.

## Troubleshooting and dependency updates

- **Readiness 503:** inspect `error.details` and metadata. Set `a2_aqi` for model-enabled operation,
  install its lock, and check the original assets. Repair the cause and restart.
- **Advisory 503:** check the error code: data or the AQI provider is unavailable. Enable `a2_aqi`,
  verify its dependencies/assets and restart. Never replace the failure with invented guidance.
- **Browser CORS error:** match the frontend origin exactly, including port, then restart.
- **Port 8000 busy:** stop the other server or choose a different `--port`; update the frontend base URL.
- **Temporary directory denied:** create `.cache/tmp` and set `$env:TEMP` and `$env:TMP` to its full path.
- **Different dependency versions:** use a fresh environment and the locks. Do not disable compatibility checks.

Direct base/dev requirements are in `pyproject.toml`; exact model requirements are in
`requirements-model.in`. Only regenerate locks for a deliberate dependency update, then repeat
numerical, full regression and clean-install checks. Commands are in [architecture](docs/architecture.md).
No new dependency is needed for this handoff.

## Team handoff and submission

Issac owns FastAPI and backend tests. Boon Pin owns React/D3 and display/input mapping.
Cheng Wei owns model interpretation and preprocessing; the team should review the separate guidance
rules before presenting them. Ashish owns team
integration. The current frontend prototype still needs API wiring and changes to locations, date
ranges, units and historical labels. Backend tests do not certify the completed website.

Keep `.venv*`, `.cache`, `.env`, bytecode, test caches and coverage outputs out of Git and the
submission ZIP. Include `assets/`, locks, source, tests and useful documentation. Do not copy the
whole working directory into a ZIP without checking its contents. No commit or remote action is part
of this audit. Review the [rubric checklist](docs/assignment-checklist.md) before the team submission.

The team must understand and explain its implementation and acknowledge AI assistance as required
by the assignment. Earlier audit records remain in `docs/`; they describe the state at their dates.
Personal machine paths in those records use portable placeholders; evidence and checksums are retained.

## Data and model limitations

The processed dataset was capped, aggregated and filled in A2. Raw observations and per-cell fill
flags are missing, so completeness does not establish scientific accuracy. The regressor reconstructs
a project-derived same-day index; it has not been validated for future prediction or clinical risk.
Guidance applies general public-health precautions to this historical scenario; it is not a diagnosis.
The earlier A2 cluster labels and recommendations remain unused and unvalidated.
Reproduced AQI evaluation scores differ from saved notebook claims. Public `evaluation_metrics` stays
`null`. Read [data provenance](docs/data-provenance.md) and the retained
[model investigation](docs/phase3b-model-integration.md) for the evidence and limitations.

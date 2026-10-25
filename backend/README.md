# PHAS FastAPI backend - Phase 1

This directory contains the HTTP foundation only: application creation, validated settings,
health checks, CORS, safe JSON errors, OpenAPI and automated tests. It loads no datasets or models.

## Windows setup

Use Python 3.13. The verified interpreter on Issac's machine is Python 3.13.5.
The Python launcher may not detect an installed interpreter; the full path below works on this machine.

Run from PowerShell:

~~~powershell
Set-Location "C:\Users\ASUS\OneDrive\Documents\GitHub\Assignment3\backend"
$phase1Python = "C:\Users\ASUS\AppData\Local\Programs\Python\Python313\python.exe"
& $phase1Python --version
& $phase1Python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --require-hashes -r requirements.lock
~~~

Other team members should replace the interpreter and repository paths with their own.
Calling the environment's Python directly avoids PowerShell activation-policy issues.
Do not copy an existing .venv between machines.

For the test and development tools, install the development lock instead:

~~~powershell
.\.venv\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.lock
.\.venv\Scripts\python.exe -m pip check
~~~

The development lock includes the runtime dependencies at the same pinned versions.
pyproject.toml declares direct dependencies; the lock files pin transitive dependencies and hashes.
No global or A2 packages are needed.

If the sandbox rejects temporary-file access during installation, use a writable task-local
temporary directory for that PowerShell session, then retry:

~~~powershell
New-Item -ItemType Directory -Force .cache\tmp | Out-Null
$env:TEMP = (Resolve-Path .cache\tmp).Path
$env:TMP = $env:TEMP
~~~

Normal local installations should not need this workaround. The .cache directory is ignored.

## Configuration

Defaults work without a .env file. To customize them:

~~~powershell
Copy-Item .env.example .env
~~~

| Setting | Default | Purpose |
| --- | --- | --- |
| PHAS_APP_NAME | PHAS API | OpenAPI title |
| PHAS_ENVIRONMENT | development | development, test or production label |
| PHAS_CORS_ORIGINS | localhost:5173 and 127.0.0.1:5173 HTTP origins | Browser origin allowlist |

CORS origins use a JSON array, for example:
PHAS_CORS_ORIGINS='["http://localhost:5173","http://127.0.0.1:5173"]'

Each origin must include its scheme and optional port, without a path or trailing slash.
Process environment values override .env, which overrides defaults.
The .env path is resolved relative to this backend directory, regardless of the launch directory.
Invalid settings fail startup. Debug tracebacks remain disabled in every environment.
The environment label does not select a model, change readiness or provide a deployment configuration.

## Run the development server

From the backend directory:

~~~powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload --reload-dir app
~~~

Open http://127.0.0.1:8000/docs for Swagger UI, or
http://127.0.0.1:8000/openapi.json for the schema.
Swagger UI loads its JavaScript and CSS from FastAPI's default CDN; browser internet access is required.
Use Ctrl+C to stop the server. --reload is for development only.

If port 8000 is occupied, select another port and update the frontend API base URL accordingly.
CORS origins refer to the frontend origin, not the backend port.

## Phase 1 endpoints

### GET /health/live

200 response:

~~~json
{"status":"alive"}
~~~

This reports that the HTTP process is responding.

### GET /health/ready

Phase 1 deliberately returns 503:

~~~json
{
  "error": {
    "code": "services_not_ready",
    "message": "Required application components are not ready.",
    "details": [
      {"field":"data","message":"not_configured"},
      {"field":"models","message":"not_configured"}
    ],
    "request_id": "<server-generated-id>"
  }
}
~~~

This is the expected foundation state. Data and model readiness will be set only when future services
are initialized and verified. There is no environment switch that pretends these services exist.

The documented future-ready 200 response is:

~~~json
{"status":"ready","data":"ready","models":"ready"}
~~~

An application response carries X-Request-ID. Error bodies contain the same ID.
Unknown routes return JSON 404; unsupported route methods return JSON 405 with Allow preserved.
Input failures use 422; unexpected failures use a safe 500 response.
The shared require_json dependency returns 415 when attached to a JSON route with another content type.
There are no production POST, historical-data or prediction routes in Phase 1.

## CORS and validation

Allowed frontend origins can make GET/POST requests using Content-Type and can read X-Request-ID.
Credentials are disabled. POST preflight permission does not create a POST route.
Disallowed origins receive no Access-Control-Allow-Origin authorization; CORS is a browser mechanism,
not authentication. OPTIONS preflight is handled by Starlette and uses its native OK/error response.

APIModel uses strict JSON field types, rejects extra fields and disallows NaN/infinity.
Request validation errors expose field names and safe messages, not input values or validator context.
Unexpected error logs contain only the exception type and request ID. Expected AppError messages
must be reviewed public text; never place user input in them.

## Review the code

| Component | Purpose and review question |
| --- | --- |
| app/main.py | Factory and lifespan. Can you explain initialization, shutdown and middleware order? |
| app/core/config.py | Validates environment settings. Can you explain JSON CORS lists and precedence? |
| app/core/errors.py | Maps expected, HTTP, validation and unexpected failures into the error contract. |
| app/core/middleware.py | Generates request IDs and handles failures without reading profile bodies. |
| app/api/routers/health.py | Small routes delegate readiness decisions instead of loading assets. |
| app/api/dependencies.py | Supplies runtime state and a reusable JSON content-type check. |
| app/schemas/ | Declares strict public response contracts. |
| app/services/readiness.py | Separates responding HTTP from verified application dependencies. |
| tests/ | Exercises lifecycle, configuration, HTTP errors, CORS, docs and actual Uvicorn startup. |

Read the tests alongside each component. In particular, explain why readiness is 503 while liveness
is 200, why string booleans are rejected, and why CORS wraps the request/error middleware.
Test-only input and failure routes are constructed inside tests and never registered by create_app.

Students remain responsible for understanding and reviewing the code and documenting AI assistance
in accordance with the assignment brief. This README is setup documentation, not the submission report.

## Verify

~~~powershell
.\.venv\Scripts\python.exe -m pytest --cov=app --cov-report=term-missing
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe -m pip check
~~~

The suite starts a short-lived real Uvicorn server on a free loopback port and shuts it down.
It uses temporary probe routes for error validation, with no fabricated production data or predictions.
Configuration tests use temporary .env files and do not overwrite the developer's file.

For a manual HTTP check while the development server runs:

~~~powershell
curl.exe -i http://127.0.0.1:8000/health/live
curl.exe -i http://127.0.0.1:8000/health/ready
curl.exe -i -H "Origin: http://localhost:5173" http://127.0.0.1:8000/health/live
~~~

Open /docs, expand both health operations and use Try it out. Expect 200 for live and 503 for ready.
Check that an unsupported POST to /health/live gives 405 rather than creating any data.

## Updating locks deliberately

Only update dependencies when a reviewed change requires it. From this environment:

~~~powershell
.\.venv\Scripts\python.exe -m piptools compile --generate-hashes --allow-unsafe --strip-extras --no-build-isolation --output-file requirements.lock pyproject.toml
.\.venv\Scripts\python.exe -m piptools compile --generate-hashes --allow-unsafe --strip-extras --no-build-isolation --extra dev --constraint requirements.lock --output-file requirements-dev.lock pyproject.toml
~~~

Use --upgrade only for an intentional dependency refresh. Reinstall and rerun checks afterwards.
These locks target the verified Python 3.13 Windows environment. Future model dependencies require
Cheng Wei's separately verified environment and are not installed in Phase 1.

## Team boundaries and next phases

Issac owns FastAPI, validation and backend tests. Boon Pin owns React/D3 and browser behavior.
Cheng Wei owns model loading, inference and preprocessing/postprocessing. Ashish owns team integration.
Later historical services and model providers connect through services/dependencies without changing
the frontend files here. Future resources can use /api/v1; no speculative empty routers are added now.

Keep .venv, .cache, .env and test caches out of Git and submission ZIPs.
Review changes on feature/fastapi-backend. No commit, push or merge is part of this Phase 1 work.

## Technical references

- [FastAPI lifespan](https://fastapi.tiangolo.com/advanced/events/)
- [FastAPI exception handling](https://fastapi.tiangolo.com/tutorial/handling-errors/)
- [FastAPI CORS](https://fastapi.tiangolo.com/tutorial/cors/)
- [FastAPI testing](https://fastapi.tiangolo.com/tutorial/testing/)
- [Pydantic settings](https://docs.pydantic.dev/latest/concepts/pydantic_settings/)

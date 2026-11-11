> Portability note: personal directory prefixes have been replaced with `%USERPROFILE%`.
> This preserves the historical source location without publishing a local username. These are
> historical records; use the current [README](../../README.md) for executable setup commands.
> Recorded results, archive identities and checksums have not been changed.

# Phase 1 verification - 25 October 2026

## Scope

Repository: %USERPROFILE%\OneDrive\Documents\GitHub\Assignment3
Branch at the verification gate: feature/fastapi-backend, confirmed by Issac's successful local
PowerShell status command. The execution-environment Git status failure was not repeated.

Only backend/ was added. Hash comparison confirmed all 22 pre-existing repository files unchanged,
with no added files outside backend/. No Git commands, commits, push or merge were performed
during implementation. No frontend, data processing or prediction functionality was added.

## Environment and dependencies

- Base interpreter: %USERPROFILE%\AppData\Local\Programs\Python\Python313\python.exe
- Python: 3.13.5, 64-bit Windows.
- Main environment: backend/.venv; include-system-site-packages = false.
- Runtime-only verification environment: backend/.cache/runtime-venv.
- Runtime and development locks include exact versions and SHA-256 package hashes.
- Installation used pip --require-hashes.
- Development environment was synchronized to requirements-dev.lock; dry run reported
  "Everything up-to-date".
- pip check passed in both environments.
- No global Python packages were installed.

Verified runtime versions:
FastAPI 0.162.0, Starlette 1.10.0, Uvicorn 0.54.0,
Pydantic 2.14.1 and pydantic-settings 2.16.1.

The current Starlette TestClient expects httpx2; the development lock uses httpx2 2.16.0.
The initial deprecated httpx development dependency was replaced and removed.
No warning suppression was added; pytest treats warnings as errors.

The sandbox initially blocked its default temporary directory. Installation succeeded after
directing TEMP/TMP to backend/.cache/tmp for the installation commands. The README documents
this optional workaround; normal local use should not require it.

## Results

| Verification | Result |
| --- | --- |
| Automated tests | 58 passed |
| Application statement and branch coverage | 100% for the Phase 1 code |
| Ruff lint | Passed |
| Ruff formatting | Passed |
| Development dependency consistency | Passed |
| Runtime-only dependency consistency | Passed |
| Real Uvicorn factory startup/shutdown | Passed |
| GET /health/live | 200, status alive |
| GET /health/ready | 503, services_not_ready |
| GET /docs | 200, Swagger UI HTML |
| GET /openapi.json | 200, exactly the two health paths |
| Allowed GET/POST CORS preflight | Passed |
| Disallowed origins/methods/headers | Passed |
| Strict validation and safe errors | Passed via test-only probe routes |
| Original-file preservation | All 22 original files unchanged |

Readiness 503 is intentional: no data or models have been configured in Phase 1.
There are no fake production predictions or runtime AQI records.

The server test uses an ephemeral loopback port and stops its thread after checking responses.
A separate runtime-only smoke check used the application factory and standard-library HTTP client,
proving startup does not rely on pytest or httpx2.

## Review order

1. app/main.py: explain the factory, lifespan and middleware order.
2. app/core/config.py and .env.example: explain settings validation and precedence.
3. app/api/routers/health.py and app/services/readiness.py: distinguish live from ready.
4. app/core/errors.py and app/core/middleware.py: trace a 422, 503 and unexpected 500.
5. tests/: run the suite and explain why probe routes are absent from the production schema.

The code uses a small service/dependency seam for later integrations. No speculative model provider,
historical endpoint, model artifact or empty dataset directory has been added.

## Manual checks remaining

Start the documented development command from backend/ and open /docs in your browser.
Use Try it out for both health checks. Swagger's CDN scripts need browser internet access;
HTTP tests verified the HTML/schema but did not visually inspect a rendered browser page.

The Python launcher on this machine did not list the installed interpreter. Use the verified
full interpreter path for creating environments; fixing global launcher registration is outside scope.

Review the code and record AI assistance according to the assignment brief. Frontend integration,
real data, actual model compatibility and the second production HTTP method belong to later phases.
No additional phase is authorized by completion of these checks.

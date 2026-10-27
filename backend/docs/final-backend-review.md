# Final backend review and targeted improvements

Verified on 27 October 2026 using the existing Windows Python 3.13.5 `.venv-model` environment.
This review included changes where a concrete reliability or verification weakness was found.
No frontend files, datasets, model artifacts, model inputs, dependency locks or Git state were changed.

## Findings and changes

### 1. Bound request bodies before parsing

**What was wrong:** Pydantic field constraints only run after FastAPI reads and parses the body.
A direct probe sent a valid AQI request padded with one million whitespace bytes. It reached the
provider availability check instead of being rejected for size. Large invalid/private inputs could
therefore consume unnecessary memory and parser work despite otherwise strict field validation.

**Why this change:** Both POST contracts are small JSON objects. A 65,536-byte limit gives ample room
for their legitimate inputs while bounding application buffering and JSON parsing work. No extra
configuration, dependency, profile storage or custom JSON parser is needed.

**Implementation:** `app/core/request_limits.py` counts actual ASGI body bytes before forwarding
accepted input. It handles multiple chunks, missing/misleading Content-Length and client disconnects.
It applies only to the two prediction/advisory POST paths, including their trailing-slash forms.
`main.py` places it inside the request-ID and CORS middleware. Oversized requests return safe
`413 request_too_large` JSON with CORS, request ID and no-store. The OpenAPI router documents 413.
Exactly 65,536 bytes are accepted; larger bodies are rejected even if their JSON is otherwise valid.
For oversized bodies, 413 takes precedence over JSON/content-type validation and slash redirects.
Normal request/response contracts and historical GET behavior are unchanged.

**Verification:** 21 new tests cover both routes, below/at/above the limit, byte rather than character
counting, streamed input, misleading length headers, disconnects, redirects, no provider call for
rejected input, safe errors, recovery and OpenAPI. Real Uvicorn checks exercise both fixed-length
and chunked oversized bodies, then succeed with a normal request on the same connection.

### 2. Make the benchmark enforce its privacy result

**What was wrong:** The existing benchmark wrote `no_store: false` if the advisory error response
lost Cache-Control, but still exited successfully. That could make a failed privacy check look like
a successful verification run.

**Why this change:** A verification command should fail when one of its required checks fails.
The small `check_privacy_probe()` helper in `scripts/benchmark_api.py` now requires status 422,
redacted private text and `Cache-Control: no-store` before reporting success.

**Verification:** Five tests cover each failure and the valid result. The actual benchmark command
also passed with the real model. No production inference or API response was changed by this fix.

### 3. Make real HTTP acceptance checks reproducible

**What was missing:** Earlier advisory HTTP evidence came from a one-off ignored `.cache` script.
Teammates could inspect the result but could not reproduce that exact acceptance flow from the
submission source alone. The existing benchmark intentionally concentrated on AQI timing.

**Why this change:** `scripts/verify_http.py` is a separate, reusable acceptance command using the
standard library and the existing server helper. It starts the genuine model-enabled application,
checks all eight API paths plus Swagger/OpenAPI, verifies reference predictions and advisory
contracts, tests validation/privacy/CORS/body-limit recovery, and sends concurrent AQI/advisory
requests. It exits nonzero on failure, also with Python optimization enabled, and writes evidence
only after successful checks and graceful shutdown. Synthetic Swagger profile inputs and raw logs
are not saved. Existing dated evidence is retained.

**Verification:** The command passed 24 named checks plus 80 concurrent genuine-model requests.
An initial run exposed a context-manager mistake and an escaped-path warning in the new check tool;
both were fixed. The final run used `-W error` and completed successfully. Those initial tool errors
were not API failures and are not included as successful evidence.

### Documentation and integration

README, architecture, POST contracts and the frontend handoff now describe the body limit, 413
handling, verification command and remaining deployment limits. These changes are necessary for
teammates to interpret the new error and reproduce the checks. Normal request schemas, model
versions and successful response formats remain unchanged. No broad renaming or cosmetic refactor
was undertaken.

## Critical review of unchanged areas

| Area reviewed | Finding and decision |
| --- | --- |
| Historical data correctness | Checksum/schema/coverage validation, exact dates, native units, weighted aggregation and missing-day behavior remain appropriate; no reprocessing or extra database is justified for 4,380 rows. |
| Model boundary | Only selected historical pollutant/date/state features reach the regressor; target AQI/category/alert are excluded. Hash/version checks, feature order, frozen validated outputs and the inference lock remain intact. |
| Maintainability | Routers stay thin; services own data/inference/guidance. Retain the small standard-library data service and shared provider interface rather than adding caching, background queues or abstraction without measured need. |
| API and failure handling | Existing safe errors, validation, request IDs, no-store and startup-failure recovery pass. CORS preflight intentionally uses standard text responses and no application request ID. |
| Privacy | No profile persistence or model input. Valid/error responses and recommended server logs omit submitted fields/values; new size errors are generic. Derived guidance can reveal sensitivity, so frontend persistence/telemetry must still avoid it. |
| Advice validity | The source-backed limited rules remain a downstream educational scenario, not a clinical model. The model cannot identify the dominant pollutant; ignored fields do not imply no associated risk. No new medical claims were added. |
| Readiness | Reports startup availability, not a continuous self-test of every inference. A transient provider failure can recover; damaged startup assets need repair and restart. This remains explicit. |
| Frontend | Re-read the prototype source; no fetch/axios calls were found. Static Malaysian/current/future examples still conflict with US historical contracts. The handoff already identifies the mapping work; no connected UI is certified. |
| Dependencies | Existing environment passes pip check and lock dry-run. No install/update/lock regeneration was performed. This is a check of the existing environment, not a new clean-install claim. |

Advisory source review included the EPA [particle guide](https://www.airnow.gov/sites/default/files/2023-03/air-quality-guide-for-particle-pollution_0.pdf),
[ozone guide](https://document.airnow.gov/air-quality-guide-for-ozone.pdf) and
[older-adult context](https://www.epa.gov/pmcourse/particle-pollution-exposure).
The existing ceiling policy and 65+ grouping remain disclosed application conventions; neither
creates a clinically validated risk prediction. Data/model scientific limitations and discrepancies
in the old notebook evaluation remain documented in their original evidence.

## Actual verification results

| Check | Result |
| --- | --- |
| Full regression suite | **444 passed in 91.34 seconds**, no skips or warnings |
| Previous baseline | Original **418 tests unchanged**; 26 added |
| Statement coverage | **100% measured**, 903 statements, zero missed |
| Branch coverage | **100% measured**, 130 branches, zero missed/partial |
| Ruff lint / format | Passed; 67 Python files formatted |
| Dependency validation | `pip check` passed; lock dry-run: everything up-to-date |
| Real HTTP acceptance | 24 named checks plus 80 concurrent requests; zero failures |
| Real benchmark | 64 measured AQI requests plus warmup/GET/privacy probes; zero failures |
| Server lifecycle | Both independent Uvicorn runs shut down gracefully |
| Protected data/model/locks/fixtures | All 11 protected hashes unchanged |
| Inference/data/guidance implementation | Byte-identical to this review's baseline |
| Frontend and existing evidence | Unchanged |

Application coverage is a test execution measure, not proof of complete correctness or scientific
validity. The new middleware's transport behavior is checked both directly and through real HTTP.
Scripts are outside application coverage; their privacy helper has targeted tests and both commands
were executed end to end.

### Measured local performance

| Workload | Requests | Median | p95 |
| --- | ---: | ---: | ---: |
| AQI, one worker, persistent connection | 32 | 4.65 ms | 5.27 ms |
| AQI, eight workers, persistent connections | 32 | 41.59 ms | 56.01 ms |
| Mixed AQI/advisory, eight workers, fresh connections | 80 | 42.44 ms | 48.20 ms |
| Metadata | 20 | 2.58 ms | 3.41 ms |
| Full 1,095-day history | 20 | 10.36 ms | 12.43 ms |

The benchmark's one startup sample was **5.89 seconds**. These are actual local measurements,
including HTTP transfer and JSON parsing, with OS caches not cleared. They are not deployment
capacity guarantees or a controlled before/after speed comparison. The sequential/shared-lock
model execution is adequate for this demonstrated workload; no concurrency redesign was warranted.

Evidence: [HTTP checks](evidence/final-review-http.json),
[performance measurements](evidence/final-review-performance.json),
[integrity hashes](evidence/final-review-integrity.json).
Full regression log and coverage JSON remain under ignored `.cache/final-review-*`.

## Protected behavior and remaining limits

- CSV SHA-256: `d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24`.
- Model SHA-256: `40efcfb95ec28a468086a5b5f694377c1e5d391aa4df8e6c9d20f65542cfa6ff`.
- California 2021-01-01 still gives **61.94636884631777**, reference **62**; advisory category **Moderate**.
- All 4,380 genuine rows still produce finite, repeatable results in the existing regression tests;
  the ten numerical anchors and their original tolerances are unchanged.
- The request body limit does not impose a slow-upload deadline, authentication, request-rate limit
  or estimator execution timeout. It also cannot prevent the ASGI server from receiving an individual
  network chunk before the application counts it. Public deployment requires a separate ingress,
  TLS/access-control and capacity review; retain loopback binding for local demonstration.
- No frontend modifications or browser UI acceptance were performed. Boon Pin/Ashish still need to
  wire the documented fields, clear loading states for 413/errors, and verify the full React/D3 flow.
- Swagger still uses a CDN. Profile fields that do not affect the limited guidance remain in the
  existing request contract; changing that collection should be a deliberate team API/UI decision.
- Git CLI status is not reliable in this execution environment. `.git/HEAD` still identifies
  `feature/fastapi-backend`; a fresh SHA-256 source inventory preserved existing work. No clean-tree
  claim is made after edits. Use PowerShell/GitHub Desktop for independent final diff/status review.

## Independent verification

Open PowerShell in `backend/` and run:

```powershell
.\.venv-model\Scripts\python.exe -m pytest --cov=app --cov-branch --cov-report=term-missing
.\.venv-model\Scripts\python.exe -m ruff check .
.\.venv-model\Scripts\python.exe -m ruff format --check .
.\.venv-model\Scripts\python.exe -m pip check
.\.venv-model\Scripts\python.exe -m piptools sync --dry-run requirements-dev.lock requirements-model.lock
.\.venv-model\Scripts\python.exe -W error scripts/verify_http.py
.\.venv-model\Scripts\python.exe scripts/benchmark_api.py --startup-runs 1 --requests 32 --concurrency 1 8 --output .cache/review-performance.json
Get-FileHash assets/data/processed_daily_aqi_2021_2023.csv -Algorithm SHA256
Get-FileHash assets/models/daily_aqi_regressor.joblib -Algorithm SHA256
```

The verification commands manage their own servers; no separately running server is required.
Use `.cache` output paths for repeat runs so dated evidence is not overwritten. If the environment's
default temporary directory is denied, use the existing `.cache/tmp` directory:

```powershell
$env:TEMP = (Resolve-Path '.cache/tmp').Path
$env:TMP = $env:TEMP
```

## Files changed in this review

Created 8 files:

- `backend/app/core/request_limits.py`
- `backend/docs/evidence/final-review-http.json`
- `backend/docs/evidence/final-review-integrity.json`
- `backend/docs/evidence/final-review-performance.json`
- `backend/docs/final-backend-review.md`
- `backend/scripts/verify_http.py`
- `backend/tests/test_request_limits.py`
- `backend/tests/test_verification_tools.py`

Modified 7 files:

- `backend/README.md`
- `backend/app/api/routers/predictions.py`
- `backend/app/main.py`
- `backend/docs/architecture.md`
- `backend/docs/frontend-integration.md`
- `backend/docs/prediction-api.md`
- `backend/scripts/benchmark_api.py`

No files were deleted and no changes were made outside `backend/`. Older phase/advisory evidence
was retained unchanged. Work stops here for independent verification; no commit, push, publication
or merge was performed.

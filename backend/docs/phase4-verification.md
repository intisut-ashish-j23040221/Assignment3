> Portability note: personal directory prefixes have been replaced with `%USERPROFILE%`.
> This preserves the historical source location without publishing a local username. These are
> historical records; use the current [README](../../README.md) for executable setup commands.
> Recorded results, archive identities and checksums have not been changed.

# PHAS Phase 4 reliability and integration verification - 26 October 2026

## Outcome and baseline

Phase 4 is complete for the verified historical/AQI backend. The existing A2 model and genuine data
were preserved. Personalized advice remains 503 advisory_unavailable. No frontend wiring, new model
selection/retraining, Phase 5 cleanup, commit, publication, push or merge was performed.

Repository: %USERPROFILE%\OneDrive\Documents\GitHub\Assignment3
Branch: feature/fastapi-backend. The user independently supplied clean PowerShell Git output before
Phase 4. A source checksum snapshot was saved before changes; the final comparison found no deleted
files and no changes outside backend/. No reset, checkout, staging or Git writes were used.

| Check | Phase 3B baseline | Phase 4 result |
| --- | --- | --- |
| Automated tests in .venv-model | 319 passed | **341 passed**, no skips, 60.95 seconds |
| Application statement coverage | 100% | **100%**, 850 statements, zero missing |
| Application branch coverage | 100% | **100%**, 118 branches, zero missing/partial |
| Ruff check | Passed | Passed |
| Ruff format --check | Passed | Passed |
| pip check | Passed | Passed in model development and fresh runtime environments |
| Lock consistency | Passed | piptools sync --dry-run: Everything up-to-date |
| Actual AQI HTTP | 200 | 200, genuine numerical values retained |
| Personalized advisory HTTP | 503 advisory_unavailable | Same documented behavior |

All original 319 tests are retained. tests/test_reliability.py adds 22 cases, including a mixed
128-request workload at 16 workers. Synthetic health inputs and fault injection remain test-only.
The coverage scope is app/, not model/library internals, frontend code or scientific validity.

## Defects corrected

1. **Unknown field names leaked through validation errors.** Pydantic error locations included arbitrary
   extra JSON/query keys, even when the values were redacted. A submitted private key appeared in
   details.field. The handler now identifies the containing object (body, body.profile or query),
   omits the untrusted key and deduplicates identical container errors. Known-field errors retain
   useful field paths. Five hundred unknown profile keys produce one safe detail, not repeated output.
   This reduces response expansion; it is not a request-body size limit.
2. **Prediction/advisory redirects lacked no-store.** Middleware matched only canonical paths. The
   framework's trailing-slash 307 response missed the privacy cache policy. Matching now normalizes
   trailing slashes, covering redirects as well as ordinary success/error responses.
3. **Response IDs could be ambiguous when an inner response supplied its own ID.** The middleware
   previously appended its generated X-Request-ID. It now removes preexisting response IDs before
   adding the single local ID. An isolated probe verifies one generated value even when a route and
   client supply another ID. No normal endpoint success schema or status code changed.

The core changes are confined to app/core/errors.py and app/core/middleware.py. No custom CORS
replacement, automatic model reload, new data cache, training pipeline or advisory fallback was added.

## Failure, recovery and privacy evidence

- Missing/corrupt dataset copies: liveness remains 200; readiness/dependent APIs return safe 503.
  Valid restored bytes are picked up on restart, not silently substituted into an active process.
- Missing/corrupt model copies: historical APIs remain functional; AQI returns model_unavailable.
  Restoring the copy alone does not claim recovery; a new lifespan verifies its bytes and succeeds.
- An already-loaded real artifact continues to work if its on-disk test copy changes. Restart then
  rejects the corrupt bytes. This confirms loaded snapshots rather than undocumented hot reload.
- A one-request exception or ModelUnavailableError injected into the real estimator produces a
  sanitized 500/503; the next call uses the original estimator and succeeds. No fake numeric result
  is used for recovery. The model is not retrained or replaced.
- Unsupported PHAS_MODEL_PROVIDER values are rejected by Settings rather than silently falling back.
  Invalid configuration prevents server construction; it is distinct from an asset load failure.
- Invalid UTF-8 request bytes receive safe JSON 400 responses with CORS, no-store and correlated IDs.
- Repeated/mixed calls verify real AQI anchors, history, locations, metadata, liveness, advisory
  unavailability and validation errors without cross-request IDs or private text escaping.
- Submitted profiles are absent from provider/application retained state, responses and captured
  logs. Valid advisory inputs never invoke unsupported health advice. Unknown field names/values
  and exception sentinel text are redacted.
- The clean-runtime HTTP probe confirmed no private test marker in server logs with access logging
  disabled. Startup examples now include --no-access-log because default Uvicorn access logs can
  include URL/query strings. Frontend requests must keep profiles in POST bodies, out of URLs and telemetry.

The original generated request IDs are still untrusted-input independent. Both actual POST paths
keep no-store on success/errors/redirects, with Access-Control-Allow-Origin and exposed X-Request-ID.
Standard CORS preflight remains framework behavior: text OK/400 and permission caching, without
application request IDs/JSON envelopes. Browser CORS denials therefore require network/origin
handling rather than assuming a readable JSON API error. This is documented, not misreported as a
JSON endpoint response. OpenAPI schemas, required fields, response references and current capability
flags were checked; eight paths and GET/POST remain unchanged.

## Measured local performance

The benchmark ran AFTER the full tests and dependency installation finished. It used actual HTTP,
the genuine packaged regressor and native historical records in a fresh runtime-only environment.
The child application used one Uvicorn process, access logging off, the existing shared inference
lock and no coverage instrumentation. Workloads checked numerical values, no-store, CORS and unique IDs.

Test host: Windows-11-10.0.26200-SP0, AMD64, 16 logical CPUs.
Python 3.13.5. OS file caches were not cleared; these are fresh interpreter starts, not a cold machine.

Observed time from fresh Python/Uvicorn-factory process launch to first successful readiness HTTP:
**4.790 seconds median**, range
4.775..4.820 seconds across three starts.
The startup probe has a 1-second connection timeout plus a 50-ms retry delay. Thus the measured
observation includes client polling/connection overhead and can lag the instant readiness became true.
All three measured children shut down gracefully with exit code 0; their private-test log checks passed.

Each AQI scenario sent 64 requests after a 16-request warmup. Clients were closed-loop workers with
one persistent connection per worker. Latency includes HTTP transfer, server queue/inference time
and JSON parsing, but not time waiting for a client worker to start. Empirical p95 values below are
sample percentiles, not future latency guarantees.

| Concurrent clients | Requests | Median ms | p95 ms | Requests/second | Failures |
| --- | --- | --- | --- | --- | --- |
| 1 | 64 | 3.75 | 4.45 | 256.96 | 0 |
| 4 | 64 | 13.72 | 24.75 | 271.29 | 0 |
| 8 | 64 | 27.01 | 31.04 | 283.13 | 0 |
| 16 | 64 | 53.07 | 60.54 | 289.03 | 0 |

All **256 measured AQI requests** passed numerical and HTTP checks across genuine reference cases
from all four states. Repeated estimates matched within 1e-9. Higher concurrency increases latency
while throughput improves only modestly, consistent with the deliberately serialized provider lock.
Do not remove that lock solely to chase this benchmark's throughput.

Additional GET measurements (20 sequential requests each):
- Metadata: median 2.10 ms, p95 2.74 ms.
- Full California daily history, 1,095 points: median 8.62 ms,
  p95 10.95 ms, 127,741 response bytes.

This is a short local loopback experiment at up to 16 concurrent clients. It does not measure a
long soak, remote/mobile networking, TLS, browser rendering, multiple workers, peak capacity or
hanging inference. Measurements are recorded without extrapolation in docs/evidence/phase4-performance.json.

A diagnostic benchmark run initially failed because its Windows stdin control thread stalled HTTP.
The runner now polls an empty shutdown marker, which also permits graceful cleanup without changing
application routes. Failed-run diagnostics remain in ignored .cache logs and were not counted as
valid performance samples. This was a measurement-runner issue; normal Uvicorn and the backend tests
were functional. No benchmark failure was hidden as a successful sample.

## Fresh dependency reproduction

A new .cache/phase4-clean-venv was created from the installed Python 3.13.5 and installed using:
~~~powershell
.\.cache\phase4-clean-venv\Scripts\python.exe -m pip install --only-binary=:all: --require-hashes -r requirements.lock -r requirements-model.lock --report .cache\phase4-clean-install.json
~~~

All 27 runtime distributions installed successfully. pip check passed. pytest and httpx2
are absent. This environment served the actual measured HTTP workloads and separate smoke probe.
No runtime/development/model lock file, requirements input, global Python installation or existing
.venv/.venv-model dependency set was changed. Core verified versions remain FastAPI 0.162.0,
Uvicorn 0.54.0, Pydantic 2.14.1, scikit-learn 1.9.0, NumPy 2.4.6, pandas 3.0.3, SciPy 1.18.1,
joblib 1.6.0. Curated installed versions/download hashes and lock hashes are recorded in
docs/evidence/phase4-environment.json. The full pip report/log remains in ignored .cache.

## Actual clean-runtime HTTP smoke results

| Case | Status / outcome |
| --- | --- |
| /health/live | 200 alive |
| /health/ready | 200, data/models ready |
| AQI, California 2021-01-01 | 200, estimate 61.94636884631777; reference 62 |
| Valid complete advisory test profile | 503 advisory_unavailable |
| Extra private profile key/value | 422; safe body.profile detail; no submitted text |
| Advisory trailing slash | 307 with no-store and locally generated request ID |
| Unsupported Kuala Lumpur location | 404 location_not_found |
| Uncovered 2024-01-01 date | 422 date_out_of_coverage |
| CORS preflight from allowed origin | 200 and appropriate allow headers |
| /docs and /openapi.json | 200; OpenAPI has eight paths |

Actual AQI body:
~~~json
{
  "location_id": "california",
  "date": "2021-01-01",
  "data_version": "sha256:d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24",
  "data_kind": "processed_historical",
  "is_live": false,
  "warnings": [
    "Historical same-day estimation from processed pollutant measurements; not a live reading or a future forecast.",
    "AQI reconstructs a project-derived historical index from same-day processed pollutants; it is not a validated future forecast.",
    "Personalized advisories are unavailable: A2 exposure advice conflicts with cluster centroids, and clustering used simulated vulnerability scores rather than linked outcomes."
  ],
  "prediction_kind": "historical_same_day_estimate",
  "estimated_aqi": 61.94636884631777,
  "reference_aqi": 62,
  "model_version": "a2-gb-40efcfb95ec28a468"
}
~~~

Actual private-field validation response (only the safe response is retained):
~~~json
{
  "error": {
    "code": "validation_error",
    "message": "Request validation failed.",
    "details": [
      {
        "field": "body.profile",
        "message": "This field is not allowed."
      }
    ],
    "request_id": "b7cb39fa1f5249d8ae5bf188bb6c01b4"
  }
}
~~~

Full sampled responses/selected headers are preserved in docs/evidence/phase4-http.json. All private
profile inputs in verification were clearly synthetic test fixtures; no production health profiles
or fake production predictions/advice were created.

## Frontend integration limits and acceptance

The inspected frontend remains a static prototype with no fetch/axios call found in src/. It has
Malaysian locations/scale, live/hourly/tomorrow labels, 2024 samples, age 1..120, a single medical
condition selector, planned activities and static advice. These do not match genuine four-state
2021-2023 data, six AQI categories, native pollutant units or the strict adult-profile contract.
No running React-to-FastAPI workflow can be certified from that code.

See docs/frontend-integration.md for every mismatch, request/display rules and concrete team
acceptance cases, including locations discovery, full/partial history buckets, true model estimates,
CORS/error handling and unavailable advice. Boon Pin owns frontend changes; Ashish coordinates end-to-end
acceptance. The backend was not changed to simulate unsupported frontend content.

## Remaining reliability/maintainability findings

- Advisories still lack a defensible source mapping. Phase 4 does not change that model validity
  limitation or the previously reproduced AQI metric discrepancy. Genuine provenance remains intact.
- Readiness reflects validated startup snapshots. It is not continuous inference validation or an
  automatic circuit breaker. A persistent runtime model failure can keep returning sanitized errors;
  monitoring/repair and restart remain operational responsibilities.
- The shared inference lock serializes calls. There is no application execution deadline/admission
  queue bound for a hypothetical hanging estimator. The actual tested estimator completed all workloads.
- Validation error deduplication is not an input/body-size cap. The experiment was not a volumetric
  denial-of-service or long-duration memory test. Configure deployment limits after the target is known.
- Historical lookup scans at most 1,095 rows per state, and metadata quality is recomputed. Measured
  performance does not justify new caches/indexes now. Consider indexing/precomputed immutable quality
  only if the dataset grows and profiling identifies a bottleneck.
- Core model version pins appear in the loader and model requirements by design: one guards runtime
  compatibility, the other reproduces installation. Future updates must keep them aligned and rerun
  numerical references. No automatic upgrade/generator abstraction was introduced.
- Request correlation applies to actual application responses. Framework CORS preflight and empty
  redirect bodies have intentionally different protocol semantics, documented for the frontend.

## Every source/documentation file created (7)

- backend/docs/evidence/phase4-environment.json
- backend/docs/evidence/phase4-http.json
- backend/docs/evidence/phase4-performance.json
- backend/docs/frontend-integration.md
- backend/docs/phase4-verification.md
- backend/scripts/benchmark_api.py
- backend/tests/test_reliability.py

## Every source/documentation file changed (4)

- backend/README.md
- backend/app/core/errors.py
- backend/app/core/middleware.py
- backend/docs/prediction-api.md

Generated ignored artifacts include .cache/phase4-clean-venv/, install/test/benchmark logs, pip and
HTTP reports, .coverage, test caches and Python bytecode. These are local verification artifacts,
not source/submission deliverables. No files were deleted. Prior Phase 1/2/3A/3B verification and
provenance documents, all original tests, CSV/model bytes and all three locks remain unchanged.

## Independent verification commands

From Windows PowerShell:
~~~powershell
Set-Location '%USERPROFILE%\OneDrive\Documents\GitHub\Assignment3\backend'
.\.venv-model\Scripts\python.exe -m pytest --cov=app --cov-report=term-missing
.\.venv-model\Scripts\python.exe -m ruff check .
.\.venv-model\Scripts\python.exe -m ruff format --check .
.\.venv-model\Scripts\python.exe -m pip check
.\.venv-model\Scripts\python.exe -m piptools sync --dry-run requirements-dev.lock requirements-model.lock
.\.venv-model\Scripts\python.exe scripts/benchmark_api.py --python .cache/phase4-clean-venv/Scripts/python.exe --startup-runs 3 --requests 64 --concurrency 1 4 8 16 --output .cache/phase4-independent-performance.json
$env:PHAS_MODEL_PROVIDER = 'a2_aqi'
.\.venv-model\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload --reload-dir app --no-access-log
~~~

The benchmark is standalone standard-library code and starts/stops its own local child processes.
Its --python argument chooses the actual runtime interpreter. Exact timings vary across runs;
compare correctness/failures and the stated method, not a fixed milliseconds threshold.

For a separate clean installation, choose a new directory if the example already exists:
~~~powershell
& '%USERPROFILE%\AppData\Local\Programs\Python\Python313\python.exe' -m venv .cache/phase4-independent-venv
.\.cache\phase4-independent-venv\Scripts\python.exe -m pip install --only-binary=:all: --require-hashes -r requirements.lock -r requirements-model.lock
.\.cache\phase4-independent-venv\Scripts\python.exe -m pip check
.\.cache\phase4-independent-venv\Scripts\python.exe scripts/benchmark_api.py --startup-runs 3 --requests 64 --concurrency 1 4 8 16 --output .cache/phase4-clean-performance.json
~~~

Swagger UI is at http://127.0.0.1:8000/docs. In another terminal:
~~~powershell
$aqiBody = '{"location_id":"california","date":"2021-01-01"}'
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/v1/predictions/aqi -ContentType application/json -Body $aqiBody
Invoke-RestMethod http://127.0.0.1:8000/api/v1/metadata
~~~

Review the small middleware/error changes first, then tests/test_reliability.py and the frontend
acceptance document. Review/explain the code and acknowledge AI assistance under the assignment rules.
Work stops after Phase 4 for independent user review. No Phase 5 cleanup or Git commit/push/merge.

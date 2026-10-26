# PHAS final backend audit and handoff

Verified on 26 October 2026. Work stops here for Issac's independent review.

## Readiness assessment

The backend is ready for team integration of historical data and genuine same-day AQI estimation.
It is not a complete PHAS website or a working personalized advisory system. Valid advisory requests
still return `503 advisory_unavailable`. React wiring, required D3 visualizations and full-site
acceptance remain team tasks. No frontend files, branches, commits or remote repository state were changed.

The user independently confirmed a clean `feature/fastapi-backend` baseline after committing the
previous work. Git CLI access remained blocked in this execution environment. The audit read `.git/HEAD`
and the Git index without modifying them, and compared before/after file checksums. It did not reset,
stage, commit, push or merge. Final working-tree review remains available in PowerShell/GitHub Desktop.

## Final verification results

| Check | Result |
| --- | --- |
| Previous verified regression baseline | 341 tests |
| Final full model-enabled suite | **345 passed**, no skips or warnings, 80.32 seconds |
| New checks | Four documentation-contract cases; all original 341 cases retained |
| Application statement coverage | **100%**, 853 statements, zero missed |
| Application branch coverage | **100%**, 118 branches, zero missed/partial |
| Ruff lint | Passed |
| Ruff formatting | Passed, 58 Python files checked |
| Existing model environment `pip check` | Passed |
| Locked development/model environment consistency | `piptools sync --dry-run`: everything up-to-date |
| Fresh runtime-only installation | 27 runtime distributions installed from hash-locked base/model requirements |
| Fresh runtime `pip check` | Passed |
| Fresh copied-package HTTP checks | 16 checks passed; no pytest/httpx2 or original A2 ZIP needed |
| Concurrent genuine AQI HTTP requests | 40 requests across 8 workers; zero failures; ten numerical anchors within 1e-9 |
| Shutdown and privacy | Uvicorn stopped gracefully; private test marker absent from responses/logs |
| Dataset and regressor | Original SHA-256 values unchanged |

The final suite was run after source edits stopped. An earlier run passed all 345 tests, but source
formatting during that run invalidated its coverage line mapping; its coverage is superseded by the
final run above. Full logs and coverage JSON are retained in ignored `.cache/`.
Coverage measures `app/`, not scientific accuracy, frontend code or every audit-tool path.

## Changes and code review findings

The service structure remains appropriate: short routes, strict schemas, one verified historical
service and a separate model-provider interface. No additional database, service layer, background
job, cache or dependency was needed. No new production inference or data-processing defect was
established in this audit. Existing validation, privacy and recovery behavior remains covered.

The concrete fixes were:

- Replaced stale and contradictory phase instructions with a single Windows setup and API guide.
  The README now distinguishes enabled AQI inference, the disabled default and unavailable advice.
- Added usable historical location/date examples and a genuine AQI response example in OpenAPI.
  Added the existing invalid-body 400 response to POST documentation. The advisory 200 schema is
  explicitly reserved for a future validated provider; Swagger initially shows schemas rather than
  suggesting generated placeholder values are real responses.
- Added tests that execute the published request examples and compare published GET/AQI responses
  with real data and the actual loaded model.
- Fixed the benchmark's fresh-copy assumption: it now creates `.cache/` before opening its log file.
  The runtime-only HTTP probe exercised that path with no pre-existing cache directory.
- Replaced personal directory prefixes with `%USERPROFILE%` in provenance and older audit documents.
  This is a portable description of the original Downloads location, not a runtime dependency.
  Archive names, member paths, hashes, measured results and earlier conclusions are preserved.
  Old audit links now resolve within the backend folder. Their notes point to the current README.

Request fields, output fields, endpoint paths, validation rules and inference behavior are unchanged.
The model/data bytes, model provenance and all dependency locks remain unchanged. The only existing
test assertion changed was the expected portable archive-path string; its checksum assertions remain.

## Real HTTP results

These results came from Uvicorn running the copied backend in the fresh runtime-only environment.
The process imported the copied package, not the original checkout. Responses are retained in
[evidence/phase5-http.json](evidence/phase5-http.json).

| Method and path | Verified result |
| --- | --- |
| GET `/health/live` | 200, alive |
| GET `/health/ready` | 200, data/model ready with `a2_aqi` |
| GET `/api/v1/metadata` | 200; 4,380 verified records; AQI enabled, advice/forecast disabled |
| GET `/api/v1/locations` | 200; four US states |
| GET `/api/v1/air-quality/california/latest` | 200; 2023-12-31, AQI 90, genuine pollutant units |
| GET `/api/v1/air-quality/california/history` | 200; partial monthly means 45.5 and 55, counts 2 and 1 |
| POST `/api/v1/predictions/aqi` | 200; estimate 61.94636884631777, reference 62 for California 2021-01-01 |
| POST `/api/v1/advisories` | 503 `advisory_unavailable` for a complete valid synthetic test profile |
| GET `/docs` and `/openapi.json` | 200; eight documented API paths |
| Invalid date / missing date / unknown state | Safe 422 / 422 / 404 JSON errors |
| Extra private profile key | 422; key/value omitted, detail points to `body.profile` |
| Allowed/disallowed browser preflight | Standard text 200/400 responses |

Actual endpoint responses have CORS headers for the allowed origin and a server-generated request ID.
POST responses have `no-store`. Error body IDs match their headers. The default unavailable provider,
trailing-slash redirects, malformed JSON/UTF-8, strict booleans/ages, failed artifacts, restart recovery
and safe transient failures remain covered by the full suite.

One fresh-runtime startup observation was 13.280 seconds to ready HTTP. This was a smoke check during
other verification work, not a controlled performance benchmark; it should not be compared directly
with the earlier local timing series. The retained [performance evidence](evidence/phase4-performance.json)
describes its own workload and limitations. No new deployment capacity claim is made.

## Model and data checks

The regression suite reconstructs the original training features independently for all 4,380 rows,
checks exact feature order against the saved pipeline, excludes target AQI/category/alert fields,
checks native units and state/date encoding, and verifies finite, repeatable predictions. It also
checks ten genuine numerical anchors, output bounds, corrupt/missing files and incompatible versions.

- CSV SHA-256: `d0a763def0b9493b912bb8de4f70963c7aa429d8948a97843cca18193144ca24`
- Regressor SHA-256: `40efcfb95ec28a468086a5b5f694377c1e5d391aa4df8e6c9d20f65542cfa6ff`
- Original archive SHA-256: `0373f8823a207b7abe5063cea17ddd007558f61be6a57b0bfc25ac24ab570ba9`

The existing reconstructed AQI test-split results remain MAE 0.878819705137198,
RMSE 2.945295574348844 and R² 0.9934159256907964 over 657 records. They differ from the notebook's
stronger saved claims (about 0.2972, 0.6210 and 0.999710). This audit preserves the earlier investigation;
it does not present those reconstructed splits as new independent validation. Public model metrics
remain null. See [model evidence](evidence/a2-model-audit.json) and
[model investigation](phase3b-model-integration.md).

## Fresh setup and reproducibility

The verified setup used Windows AMD64 and Python 3.13.5. A new backend-only copy contained source,
assets, locks, tests and docs, with no virtual environment, `.env` or cache. A separate new environment
installed only `requirements.lock` and `requirements-model.lock` using `--require-hashes`.
It served the genuine model without development libraries or access to the A2 archive.
Package versions, downloaded wheel hashes and lock hashes are recorded in
[evidence/phase5-environment.json](evidence/phase5-environment.json).

The sandbox initially denied the default temporary directory during `ensurepip`. Using `.cache/tmp`
resolved it; no dependency or lock changes were needed. This was an environment restriction, not an
application failure. The installed interpreter was used directly because the launcher is unreliable
on this machine. Teammates may use `py -3.13` when it resolves the correct interpreter.

For a fresh runtime-only setup, open PowerShell in your copied `backend/`:

```powershell
py -3.13 --version
py -3.13 -m venv .venv-runtime
.\.venv-runtime\Scripts\python.exe -m pip install --require-hashes -r requirements.lock -r requirements-model.lock
.\.venv-runtime\Scripts\python.exe -m pip check
$env:PHAS_MODEL_PROVIDER = 'a2_aqi'
.\.venv-runtime\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log
```

If needed, replace `py -3.13` with `& 'C:\path\to\Python313\python.exe'`.
For development/testing, use a new `.venv-model` and install the dev and model locks as in the README.
If temporary files are denied, set a writable directory before creating the environment:

```powershell
New-Item -ItemType Directory -Force .cache/tmp | Out-Null
$env:TEMP = (Resolve-Path .cache/tmp).Path
$env:TMP = $env:TEMP
```

Independent checks in the existing model-enabled development environment:

```powershell
.\.venv-model\Scripts\python.exe -m pytest --cov=app --cov-branch --cov-report=term-missing
.\.venv-model\Scripts\python.exe -m ruff check .
.\.venv-model\Scripts\python.exe -m ruff format --check .
.\.venv-model\Scripts\python.exe -m pip check
.\.venv-model\Scripts\python.exe -m piptools sync --dry-run requirements-dev.lock requirements-model.lock
.\.venv-model\Scripts\python.exe scripts/benchmark_api.py --startup-runs 3 --requests 64 --concurrency 1 4 8 16 --output .cache/independent-performance.json
```

With the server running in another PowerShell window:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health/ready
Invoke-RestMethod http://127.0.0.1:8000/api/v1/locations
$body = @{ location_id = 'california'; date = '2021-01-01' } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/v1/predictions/aqi -ContentType application/json -Body $body
```

## Submission and file audit

The read-only Git index inventory contained 96 tracked paths, including 74 backend paths. None were
virtual environments, caches, `.env`, bytecode or coverage outputs. Current backend text files were
checked for personal absolute paths and recognizable private-key/token patterns; no matches remain.
`.env.example` contains public defaults. Genuine binary assets were kept byte-for-byte unchanged.
This is an inventory/content review, not a claim that all possible secret formats can be detected.

Personal prefixes were removed from working copies prepared for the next local commit; earlier Git
history was not rewritten. Git remains untouched. Do not copy ignored environment/cache folders into
the submission ZIP. The next commands can be run independently from the repository root:

```powershell
git status --short --branch
git diff --stat
git diff -- backend/
git ls-files backend/
```

Ignored verification artifacts include `.cache/phase5-package/`, `.cache/phase5-runtime/`, bootstrap
and install logs, before/after inventories, the temporary HTTP probe, test logs and coverage JSON.
They are local review evidence and are not submission source files. They were not staged or committed.

## Outstanding work and honest rubric status

Read the [assignment checklist](assignment-checklist.md) for the requirement-by-requirement mapping.
The backend meets the FastAPI/Uvicorn, two-method, strict validation, JSON error, documented-route,
real AQI integration and reproducible-setup requirements within its verified scope.

Full-system AI integration is partial because personalized advice remains unavailable. Frontend
communication and dynamic responsiveness cannot be claimed until React calls these endpoints.
The current prototype uses static data and Recharts, while the specification requires D3.js.
Four interactive charts and three advanced functionalities for HD are not established by this audit.
The report, video, responsive-device demonstration, minutes and contribution form remain team deliverables.

Boon Pin/Ashish should use the [frontend handoff](frontend-integration.md) for exact requests,
responses, CORS setup and acceptance cases. The UI must replace unsupported Malaysian locations,
2024 dates, live/hourly/tomorrow labels, incompatible AQI bands and ozone units. It must show unavailable
advice and must not imply profile storage or publish static advice as a model result.

Cheng Wei still needs to resolve the exposure labels/recommendations and the evaluation discrepancy.
The dataset's imputation, capping and missing raw provenance limit scientific claims. Readiness remains
a startup snapshot, and the model call lock does not impose an execution deadline for a stuck estimator.
No speculative timeout service, automatic reload, new model or medical recommendation was added.

## Exact source/documentation changes

Created 6 files:

- `backend/docs/architecture.md`
- `backend/docs/assignment-checklist.md`
- `backend/docs/evidence/phase5-environment.json`
- `backend/docs/evidence/phase5-http.json`
- `backend/docs/phase5-verification.md`
- `backend/tests/test_documented_contracts.py`

Modified 23 files:

- `backend/README.md`
- `backend/app/__init__.py`
- `backend/app/api/routers/air_quality.py`
- `backend/app/api/routers/health.py`
- `backend/app/api/routers/predictions.py`
- `backend/app/inference/__init__.py`
- `backend/app/inference/unavailable.py`
- `backend/app/main.py`
- `backend/app/schemas/air_quality.py`
- `backend/app/schemas/prediction.py`
- `backend/assets/data/provenance.json`
- `backend/docs/api-contract.md`
- `backend/docs/data-provenance.md`
- `backend/docs/frontend-integration.md`
- `backend/docs/phase1-verification.md`
- `backend/docs/phase2-verification.md`
- `backend/docs/phase3a-verification.md`
- `backend/docs/phase3b-model-integration.md`
- `backend/docs/phase3b-verification.md`
- `backend/docs/phase4-verification.md`
- `backend/docs/prediction-api.md`
- `backend/scripts/benchmark_api.py`
- `backend/tests/test_historical_data.py`

Removed files: **none**. Changes outside `backend/`: **none**.

Earlier audit documents changed only for portable path references, working relative links and an
explicit portability note. Their dated results and conclusions remain intact. No provenance evidence,
model artifact, prior test case or phase history was deleted.

## Suggested local commit summary

`Polish PHAS backend documentation and verify the final integration handoff`

Possible body: clarify setup and API contracts, add verified Swagger examples and documentation tests,
make source references portable, fix fresh-copy benchmark setup, and record final regression/runtime
checks. Keep unavailable advisories and pending frontend work explicit.

This is a suggestion only. No commit, publication, push or merge has been performed. Review and
understand the implementation, record AI assistance under the assignment rules, and independently
verify the results before deciding on your local commit.

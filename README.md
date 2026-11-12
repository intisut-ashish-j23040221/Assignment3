# Personal Health Advisory System (PHAS)

PHAS displays processed air-quality data for California, Illinois, New York, and Texas, and provides
AQI estimates and health-profile guidance. Its active dataset contains 7,844 daily records from
2021 through partial 2026 coverage. See [dataset provenance](backend/docs/data-provenance.md) for
state-specific coverage, data limitations, and checksums.

## Run locally on Windows

### One-time setup

Create the backend Python 3.13 environment and install the locked dependencies:

```powershell
cd .\backend
py -3.13 -m venv .venv-model
.\.venv-model\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.lock -r requirements-model.lock
```

Install the frontend dependencies:

```powershell
cd ..\frontend
npm ci
```

### Start the application

From the repository root, run:

```powershell
.\run.bat
```

The launcher starts the model-enabled FastAPI backend and React/Vite frontend in separate windows.
Open [http://localhost:5173](http://localhost:5173); the API documentation is at
[http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs). Close both terminal windows to stop the
servers. For individual service commands and configuration, see [backend setup and operations](backend/docs/architecture.md).

## Application stack

- **Frontend:** React, Vite, Tailwind CSS, and D3.
- **Backend:** Python FastAPI with Pydantic request/response validation.
- **Data:** checksum-verified processed daily AQI records in `backend/assets/data/`.

## Models and their roles

The model-enabled backend loads the three selected Assignment 2 models:

1. **Historical AQI — StandardScaler + Gradient Boosting Regressor:** estimates the project-derived
   AQI from pollutant measurements, date, and state. It is not an official EPA AQI value.
2. **Health profile — calibrated Gradient Boosting Classifier:** estimates the probability of
   self-reported fair/poor general health from health-profile features. It uses separate survey
   data, not the AQI dataset, and does not diagnose illness or estimate pollution-caused harm.
3. **Exposure persona — average-linkage Agglomerative Clustering:** assigns a descriptive group
   using the health probability and AQI estimate. New cases are assigned to the nearest cluster
   centroid; the personas are not clinically validated.

For dates after a state's latest recorded date, a separate **Random Forest Regressor** estimates AQI
from historical AQI patterns, state, and calendar features. It does not use real-time AQI, weather,
or future pollutant measurements, and cannot anticipate events such as wildfire smoke. Treat these
as projections, not observations or validated forecasts. Rule-based AirNow guidance is separate
from the ML models. Profiles are not persisted.

For model checksums, training details, and validation results, see
[model provenance](backend/assets/models/provenance.json). API details are in the
[GET contracts](backend/docs/api-contract.md), [POST contracts](backend/docs/prediction-api.md),
and [advisory guidance](backend/docs/advisory-guidance.md).

## Backend validation

From `backend/`, run:

```powershell
.\.venv-model\Scripts\python.exe -m pytest -q
.\.venv-model\Scripts\python.exe -m ruff check .
.\.venv-model\Scripts\python.exe -m ruff format --check .
```

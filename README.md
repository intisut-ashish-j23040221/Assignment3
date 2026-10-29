# PHAS Assignment 3

PHAS displays processed historical air-quality data for four US states, estimates same-day AQI
with the packaged Assignment 2 regressor, and presents separate rule-based AirNow guidance.
The Tomorrow's Forecast page is an explicitly illustrative example, not a real forecast. Health
profile guidance can use a user-entered AQI scenario; profiles are not persisted, and the app does
not provide current readings or clinical risk predictions.

## Run locally on Windows

Start the backend in one PowerShell terminal:

```powershell
cd .\backend
py -3.13 -m venv .venv-model
.\.venv-model\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.lock -r requirements-model.lock
$env:PHAS_MODEL_PROVIDER = 'a2_aqi'
.\.venv-model\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload --reload-dir app --no-access-log
```

In another terminal, start the React frontend:

```powershell
cd .\fronend
npm ci
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`). The frontend connects to
`http://127.0.0.1:8000` by default. To use a different backend, set
`VITE_API_BASE_URL` before starting Vite. The API documentation is at
`http://127.0.0.1:8000/docs`.

The backend setup, API contracts, configuration options, and test commands are documented in
[backend/README.md](./backend/README.md).

## Model scope

The Assignment 2 report selects a calibrated Gradient Boosting classifier for Model 1, a
StandardScaler + Gradient Boosting regressor for Model 2, and average-linkage Agglomerative
clustering for Model 3. This project currently packages and verifies only the Model 2 AQI
regressor. Model 1 and Model 3 are not served; their outputs are not simulated. Supplied model
provenance describes a calibrated HistGradientBoosting classifier for Model 1 and a K-Means
artifact for Model 3. Both differ from the report's final selections and neither artifact is
packaged here. Resolve these discrepancies against the original, report-consistent artifacts
before integration.

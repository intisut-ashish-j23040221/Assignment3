@echo off
setlocal
set "ROOT=%~dp0"

if not exist "%ROOT%backend\.venv-model\Scripts\python.exe" (
    echo Backend environment not found.
    echo First set it up using the instructions in README.md.
    pause
    exit /b 1
)

if not exist "%ROOT%frontend\node_modules" (
    echo Frontend dependencies not found.
    echo Run "npm ci" in the frontend folder before starting PHAS.
    pause
    exit /b 1
)

where npm.cmd >nul 2>nul
if errorlevel 1 (
    echo npm was not found. Install Node.js, then try again.
    pause
    exit /b 1
)

pushd "%ROOT%backend"
start "PHAS Backend" "%ComSpec%" /k "set PHAS_MODEL_PROVIDER=a2_aqi&& .venv-model\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload --reload-dir app --no-access-log"
popd

pushd "%ROOT%frontend"
start "PHAS Frontend" "%ComSpec%" /k "npm run dev"
popd

echo PHAS is starting.
echo Frontend: http://localhost:5173
echo Backend:  http://127.0.0.1:8000/docs
echo Close the PHAS Backend and PHAS Frontend windows to stop the servers.

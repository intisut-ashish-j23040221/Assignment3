"""Exercise the actual Uvicorn application factory over loopback HTTP."""

import socket
import threading
import time

import httpx2 as httpx
import uvicorn


def test_uvicorn_startup_http_and_shutdown() -> None:
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    server = uvicorn.Server(
        uvicorn.Config(
            "app.main:create_app",
            factory=True,
            host="127.0.0.1",
            port=port,
            log_level="warning",
            lifespan="on",
            ws="none",
        )
    )
    thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
    thread.start()
    try:
        deadline = time.monotonic() + 10
        while not server.started and thread.is_alive() and time.monotonic() < deadline:
            time.sleep(0.05)
        assert server.started, "Uvicorn did not finish startup."
        with httpx.Client(
            base_url=f"http://127.0.0.1:{port}", trust_env=False, timeout=3
        ) as client:
            live = client.get("/health/live")
            assert live.status_code == 200
            assert live.json() == {"status": "alive"}
            ready = client.get("/health/ready")
            assert ready.status_code == 503
            assert ready.json()["error"]["code"] == "services_not_ready"
            assert client.get("/docs").status_code == 200
            assert set(client.get("/openapi.json").json()["paths"]) == {
                "/health/live",
                "/health/ready",
                "/api/v1/predictions/aqi",
                "/api/v1/advisories",
                "/api/v1/advisories/exposure",
                "/api/v1/metadata",
                "/api/v1/locations",
                "/api/v1/air-quality/{location_id}/latest",
                "/api/v1/air-quality/{location_id}/history",
                "/api/v1/air-quality/{location_id}/records",
            }
            metadata = client.get("/api/v1/metadata").json()
            assert metadata["dataset"]["verified_row_count"] == 7844
            latest = client.get("/api/v1/air-quality/california/latest").json()
            assert latest["date"] == "2026-05-31" and latest["aqi"] == 80
            history = client.get(
                "/api/v1/air-quality/california/history",
                params={"start_date": "2021-01-01", "end_date": "2021-01-01"},
            )
            assert history.status_code == 200
            assert history.json()["summary"]["mean_aqi"] == 62.0
            for path, payload in [
                ("/api/v1/predictions/aqi", {"location_id": "california", "date": "2021-01-01"}),
                (
                    "/api/v1/advisories",
                    {
                        "location_id": "california",
                        "date": "2021-01-01",
                        "profile": {
                            "age_years": 42,
                            "is_female": False,
                            "is_obese": False,
                            "has_asthma": True,
                            "has_copd": False,
                            "has_heart_disease": False,
                            "has_hypertension": False,
                            "has_diabetes": False,
                            "is_current_smoker": False,
                        },
                    },
                ),
            ]:
                response = client.post(path, json=payload)
                assert response.status_code == 503
                assert response.json()["error"]["code"] == "model_unavailable"
                assert response.headers["cache-control"] == "no-store"
            preflight = client.options(
                "/health/live",
                headers={
                    "Origin": "http://localhost:5173",
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": "content-type",
                },
            )
            assert preflight.status_code == 200
            assert preflight.headers["access-control-allow-origin"] == "http://localhost:5173"
    finally:
        server.should_exit = True
        thread.join(timeout=10)
        sock.close()
    assert not thread.is_alive(), "Uvicorn did not shut down."

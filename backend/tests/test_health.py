"""Health checks must distinguish a running process from ready dependencies."""

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.services.readiness import ReadinessState


def test_liveness(client: TestClient) -> None:
    response = client.get("/health/live")
    assert response.status_code == 200
    assert response.json() == {"status": "alive"}
    assert len(response.headers["x-request-id"]) == 32


def test_phase1_is_not_ready(client: TestClient) -> None:
    response = client.get("/health/ready")
    assert response.status_code == 503
    error = response.json()["error"]
    assert error["code"] == "services_not_ready"
    assert error["request_id"] == response.headers["x-request-id"]
    assert error["details"] == [
        {"field": "data", "message": "not_configured"},
        {"field": "models", "message": "not_configured"},
    ]


def test_readiness_requires_both_services(app: FastAPI, client: TestClient) -> None:
    app.state.readiness = ReadinessState(data="ready", models="unavailable")
    response = client.get("/health/ready")
    assert response.status_code == 503
    assert response.json()["error"]["details"] == [{"field": "models", "message": "unavailable"}]

    # This changes only a test instance; no configuration flag can force production readiness.
    app.state.readiness = ReadinessState(data="ready", models="ready")
    response = client.get("/health/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready", "data": "ready", "models": "ready"}


def test_shutdown_marks_services_unavailable(app: FastAPI) -> None:
    with TestClient(app):
        assert app.state.readiness == ReadinessState()
    assert app.state.readiness == ReadinessState(data="unavailable", models="unavailable")


def test_request_ids_are_unique_and_generated_locally(client: TestClient) -> None:
    first = client.get("/health/live", headers={"X-Request-ID": "untrusted"})
    second = client.get("/health/live")
    assert first.headers["x-request-id"] != "untrusted"
    assert first.headers["x-request-id"] != second.headers["x-request-id"]


def test_docs_and_openapi(client: TestClient) -> None:
    docs = client.get("/docs")
    assert docs.status_code == 200
    assert "SwaggerUIBundle" in docs.text
    assert "/openapi.json" in docs.text
    schema = client.get("/openapi.json")
    assert schema.status_code == 200
    body = schema.json()
    assert body["info"]["title"] == "PHAS API"
    assert set(body["paths"]) == {"/health/live", "/health/ready"}
    ready_responses = body["paths"]["/health/ready"]["get"]["responses"]
    assert {"200", "422", "500", "503"} <= ready_responses.keys()
    assert ready_responses["503"]["content"]["application/json"]["schema"]["$ref"].endswith(
        "/ErrorResponse"
    )

"""Browser access must be explicit, including failures and POST preflight."""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


@pytest.mark.parametrize("origin", ["http://localhost:5173", "http://127.0.0.1:5173"])
@pytest.mark.parametrize("path", ["/health/live", "/health/ready", "/missing"])
def test_allowed_origins(client: TestClient, origin: str, path: str) -> None:
    response = client.get(path, headers={"Origin": origin})
    assert response.headers["access-control-allow-origin"] == origin
    assert response.headers["access-control-expose-headers"] == "X-Request-ID"
    assert "access-control-allow-credentials" not in response.headers


def test_unknown_origin_not_authorized(client: TestClient) -> None:
    response = client.get("/health/live", headers={"Origin": "https://untrusted.test"})
    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers


@pytest.mark.parametrize("method", ["GET", "POST"])
def test_allowed_preflight(client: TestClient, method: str) -> None:
    response = client.options(
        "/health/live",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert method in response.headers["access-control-allow-methods"]


@pytest.mark.parametrize(
    "overrides",
    [
        {"Origin": "https://untrusted.test"},
        {"Access-Control-Request-Method": "DELETE"},
        {"Access-Control-Request-Headers": "x-unapproved-header"},
    ],
)
def test_disallowed_preflight(client: TestClient, overrides: dict[str, str]) -> None:
    headers = {
        "Origin": "http://localhost:5173",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
    }
    response = client.options("/health/live", headers={**headers, **overrides})
    assert response.status_code == 400


def test_apps_do_not_share_configuration(app: FastAPI) -> None:
    other = create_app(Settings(_env_file=None, app_name="Other", cors_origins=[]))
    assert app.state.settings.app_name == "PHAS API"
    with TestClient(other) as client:
        response = client.get("/health/live", headers={"Origin": "http://localhost:5173"})
        assert response.status_code == 200
        assert "access-control-allow-origin" not in response.headers

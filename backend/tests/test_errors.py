"""Probe routes exist only in tests to verify shared future-route conventions."""

import asyncio
from typing import Annotated

import pytest
from fastapi import Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import Field
from starlette.types import Message, Receive, Scope, Send

from app.api.dependencies import require_json
from app.core.middleware import RequestContextMiddleware
from app.schemas.common import APIModel
from app.schemas.health import LiveResponse


class ProbeInput(APIModel):
    count: Annotated[int, Field(ge=1, le=10)]
    enabled: bool


@pytest.fixture
def probe_client(app: FastAPI):
    @app.post("/_test/input", dependencies=[Depends(require_json)])
    def probe(payload: ProbeInput) -> ProbeInput:
        return payload

    @app.get("/_test/crash")
    def crash() -> None:
        raise RuntimeError("private-profile-secret")

    @app.get("/_test/bad-output", response_model=LiveResponse)
    def bad_output() -> dict[str, str]:
        return {"status": "private-profile-secret"}

    @app.get("/_test/http-error")
    def http_error() -> None:
        raise HTTPException(418, detail="private-profile-secret", headers={"X-Test": "kept"})

    @app.get("/_test/nonstandard-error")
    def nonstandard_error() -> None:
        raise HTTPException(499, detail="private-profile-secret")

    with TestClient(app) as client:
        yield client


@pytest.mark.parametrize(
    ("path", "method", "status", "code"),
    [
        ("/missing", "GET", 404, "not_found"),
        ("/health/live", "POST", 405, "method_not_allowed"),
    ],
)
def test_http_errors(client: TestClient, path: str, method: str, status: int, code: str) -> None:
    response = client.request(method, path)
    assert response.status_code == status
    assert response.json()["error"]["code"] == code
    assert response.json()["error"]["request_id"] == response.headers["x-request-id"]
    if status == 405:
        assert "GET" in response.headers["allow"]


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"count": "private-profile-secret", "enabled": True},
        {"count": True, "enabled": True},
        {"count": 1.5, "enabled": True},
        {"count": 0, "enabled": True},
        {"count": 11, "enabled": True},
        {"count": 1, "enabled": "true"},
        {"count": 1, "enabled": None},
        {"count": 1, "enabled": True, "unexpected": "private-profile-secret"},
    ],
)
def test_strict_validation(probe_client: TestClient, payload: dict) -> None:
    response = probe_client.post("/_test/input", json=payload)
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "validation_error"
    assert error["details"]
    assert "private-profile-secret" not in response.text
    assert all(set(detail) == {"field", "message"} for detail in error["details"])


def test_valid_json_with_charset(probe_client: TestClient) -> None:
    response = probe_client.post(
        "/_test/input",
        content='{"count":1,"enabled":true}',
        headers={"Content-Type": "application/json; charset=utf-8"},
    )
    assert response.status_code == 200
    assert response.json() == {"count": 1, "enabled": True}


def test_malformed_json(probe_client: TestClient) -> None:
    response = probe_client.post(
        "/_test/input",
        content='{"count":private-profile-secret',
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    assert "private-profile-secret" not in response.text


@pytest.mark.parametrize("content_type", ["text/plain", "application/x-www-form-urlencoded", ""])
def test_unsupported_content_type(probe_client: TestClient, content_type: str) -> None:
    response = probe_client.post(
        "/_test/input",
        content='{"count":1,"enabled":true}',
        headers={"Content-Type": content_type},
    )
    assert response.status_code == 415
    assert response.json()["error"]["code"] == "unsupported_media_type"


@pytest.mark.parametrize("path", ["/_test/crash", "/_test/bad-output"])
def test_internal_errors_are_safe(
    probe_client: TestClient, path: str, caplog: pytest.LogCaptureFixture
) -> None:
    response = probe_client.get(path, headers={"Origin": "http://localhost:5173"})
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert response.json()["error"]["request_id"] == response.headers["x-request-id"]
    assert "private-profile-secret" not in response.text
    assert "private-profile-secret" not in caplog.text
    assert response.headers["x-request-id"] in caplog.text


@pytest.mark.parametrize(
    "path,status", [("/_test/http-error", 418), ("/_test/nonstandard-error", 499)]
)
def test_http_exception_details_are_not_echoed(
    probe_client: TestClient, path: str, status: int
) -> None:
    response = probe_client.get(path)
    assert response.status_code == status
    assert response.json()["error"]["code"] == "http_error"
    assert "private-profile-secret" not in response.text
    if status == 418:
        assert response.headers["x-test"] == "kept"


def test_started_response_is_not_replaced() -> None:
    sent: list[Message] = []

    async def inner(scope: Scope, receive: Receive, send: Send) -> None:
        await send({"type": "http.response.start", "status": 200, "headers": []})
        raise RuntimeError("stream failed")

    async def receive() -> Message:
        return {"type": "http.request", "body": b""}

    async def send(message: Message) -> None:
        sent.append(message)

    with pytest.raises(RuntimeError, match="stream failed"):
        asyncio.run(RequestContextMiddleware(inner)({"type": "http"}, receive, send))
    assert len(sent) == 1
    assert sent[0]["status"] == 200

"""Synthetic transport tests: reject oversized input before decoding or model calls."""

import asyncio
import json

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.middleware import RequestContextMiddleware
from app.core.request_limits import MAX_BODY_BYTES, RequestBodyLimitMiddleware
from app.main import create_app
from tests.provider_fakes import RecordingProvider, profile_payload

PATHS = [
    "/api/v1/predictions/aqi",
    "/api/v1/advisories",
    "/api/v1/advisories/exposure",
]
ORIGIN = "http://localhost:5173"
SECRET = "PRIVATE-LIMIT-TEST"


@pytest.mark.parametrize("path", PATHS)
@pytest.mark.parametrize("size", [MAX_BODY_BYTES - 1, MAX_BODY_BYTES, MAX_BODY_BYTES + 1])
@pytest.mark.parametrize("streamed", [False, True])
def test_body_limit_boundary_and_recovery(path, size, streamed, caplog):
    provider = RecordingProvider()
    payload = {"location_id": "california", "date": "2021-01-01"}
    if path == "/api/v1/advisories":
        payload["profile"] = profile_payload()
    elif path.endswith("/exposure"):
        payload = {
            "location_id": "california",
            "daily_aqi_exposure": 75,
            "profile": profile_payload(),
        }
    encoded = json.dumps(payload).encode()
    body = encoded + b" " * (size - len(encoded))
    content = iter([body[:32000], body[32000:]]) if streamed else body
    with TestClient(create_app(Settings(_env_file=None), model_provider=provider)) as client:
        response = client.post(
            path, content=content, headers={"Content-Type": "application/json", "Origin": ORIGIN}
        )
        assert response.status_code == (413 if size > MAX_BODY_BYTES else 200)
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["access-control-allow-origin"] == ORIGIN
        if size > MAX_BODY_BYTES:
            assert response.json()["error"]["code"] == "request_too_large"
            assert response.json()["error"]["request_id"] == response.headers["x-request-id"]
            assert provider.calls == []
        else:
            expected_calls = 0 if path.endswith("/exposure") else 1
            assert len(provider.calls) == expected_calls
        assert client.post(path, json=payload).status_code == 200
        assert client.get("/health/live").status_code == 200
        assert SECRET not in caplog.text


@pytest.mark.parametrize("path", PATHS)
@pytest.mark.parametrize("suffix", ["", "/"])
def test_oversized_private_invalid_json_rejected_without_echo_or_redirect(
    client, path, suffix, caplog
):
    # Also checks byte counting, not character counting, with a multibyte input.
    body = (SECRET + "é" * MAX_BODY_BYTES).encode()
    response = client.post(
        path + suffix,
        content=body,
        headers={"Content-Type": "application/json", "Origin": ORIGIN},
        follow_redirects=False,
    )
    assert response.status_code == 413
    assert "location" not in response.headers
    assert response.headers["cache-control"] == "no-store"
    assert SECRET not in response.text + caplog.text
    assert len(response.content) < 500


@pytest.mark.parametrize("path", PATHS)
def test_limit_documented_in_openapi(client, path):
    error = client.get("/openapi.json").json()["paths"][path]["post"]["responses"]["413"]
    assert error["content"]["application/json"]["schema"]["$ref"].endswith("ErrorResponse")
    assert "65536" in error["description"]


def run_asgi(messages, inner, headers=()):
    sent = []
    received = []

    async def receive():
        value = messages[len(received)]
        received.append(value)
        return value

    async def send(message):
        sent.append(message)

    scope = {"type": "http", "method": "POST", "path": PATHS[0], "headers": list(headers)}
    app = RequestContextMiddleware(RequestBodyLimitMiddleware(inner))
    asyncio.run(app(scope, receive, send))
    return sent, received


def test_multiple_chunks_are_counted_even_with_a_false_small_content_length():
    async def never_called(scope, receive, send):
        pytest.fail("Oversized bytes must not reach the router")

    messages = [
        {"type": "http.request", "body": b"x" * MAX_BODY_BYTES, "more_body": True},
        {"type": "http.request", "body": b"y", "more_body": True},
        {"type": "http.request", "body": b"not consumed"},
    ]
    sent, received = run_asgi(messages, never_called, [(b"content-length", b"1")])
    assert sent[0]["status"] == 413
    assert len(received) == 2


def test_disconnect_stops_without_inference_or_response():
    async def never_called(scope, receive, send):
        pytest.fail("Disconnected body must not reach the router")

    sent, _ = run_asgi(
        [{"type": "http.request", "body": b"{", "more_body": True}, {"type": "http.disconnect"}],
        never_called,
    )
    assert sent == []


def test_accepted_chunks_replay_once_and_preserve_subsequent_disconnect():
    async def inner(scope, receive, send):
        assert await receive() == {"type": "http.request", "body": b"{}", "more_body": False}
        assert await receive() == {"type": "http.disconnect"}

    run_asgi(
        [
            {"type": "http.request", "body": b"{", "more_body": True},
            {"type": "http.request", "body": b"}"},
            {"type": "http.disconnect"},
        ],
        inner,
    )

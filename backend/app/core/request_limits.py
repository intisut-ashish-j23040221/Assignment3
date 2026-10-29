"""Bound small JSON POST bodies before FastAPI buffers or parses them."""

from fastapi import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.errors import error_response

MAX_BODY_BYTES = 64 * 1024
PREDICTION_PATHS = {
    "/api/v1/predictions/aqi",
    "/api/v1/advisories",
    "/api/v1/advisories/exposure",
}


class RequestBodyLimitMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope.get("method") != "POST"
            or scope.get("path", "").rstrip("/") not in PREDICTION_PATHS
        ):
            await self.app(scope, receive, send)
            return

        # Count actual bytes, not Content-Length: chunked requests have no declared length.
        # Nothing reaches JSON decoding or a provider until the complete body fits the limit.
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > MAX_BODY_BYTES:
                response = error_response(
                    Request(scope),
                    413,
                    "request_too_large",
                    "Request body must not exceed 65536 bytes (64 KiB).",
                )
                await response(scope, receive, send)
                return
            body.extend(chunk)
            if not message.get("more_body", False):
                break

        pending = True

        async def replay() -> Message:
            nonlocal pending
            if pending:
                pending = False
                return {"type": "http.request", "body": bytes(body), "more_body": False}
            return await receive()

        await self.app(scope, replay, send)

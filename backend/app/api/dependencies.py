"""Access runtime services and enforce JSON bodies for future POST routes."""

from fastapi import Request

from app.core.errors import AppError
from app.services.readiness import ReadinessState


def get_readiness(request: Request) -> ReadinessState:
    return request.app.state.readiness


def require_json(request: Request) -> None:
    """Attach to a JSON POST route with Depends; parameters such as charset are allowed."""
    media_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if media_type != "application/json":
        raise AppError(415, "unsupported_media_type", "Content-Type must be application/json.")

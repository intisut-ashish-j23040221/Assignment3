"""Health endpoint response schemas."""

from typing import Literal

from app.schemas.common import APIModel


class LiveResponse(APIModel):
    status: Literal["alive"] = "alive"


class ReadyResponse(APIModel):
    status: Literal["ready"] = "ready"
    data: Literal["ready"] = "ready"
    models: Literal["ready"] = "ready"

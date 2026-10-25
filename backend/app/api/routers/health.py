"""Liveness remains available while future data/model services are unconfigured."""

from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.dependencies import get_readiness
from app.core.errors import AppError
from app.schemas.common import ErrorDetail, ErrorResponse
from app.schemas.health import LiveResponse, ReadyResponse
from app.services.readiness import ReadinessState

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("/live", response_model=LiveResponse, summary="Check HTTP process liveness")
def live() -> LiveResponse:
    return LiveResponse()


@router.get(
    "/ready",
    response_model=ReadyResponse,
    summary="Check application dependency readiness",
    description=(
        "Returns 503 until both data and model dependencies are ready. "
        "Readiness covers configured services; see metadata for per-operation capabilities."
    ),
    responses={503: {"model": ErrorResponse, "description": "Dependencies are not ready"}},
)
def ready(state: Annotated[ReadinessState, Depends(get_readiness)]) -> ReadyResponse:
    if not state.is_ready:
        raise AppError(
            503,
            "services_not_ready",
            "Required application components are not ready.",
            [
                ErrorDetail(field=name, message=status)
                for name, status in (("data", state.data), ("models", state.models))
                if status != "ready"
            ],
        )
    return ReadyResponse()

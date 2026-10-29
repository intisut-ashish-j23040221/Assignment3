"""Expose verified coverage/provenance without exposing local filesystem paths."""

from fastapi import APIRouter, Request

from app.core.errors import AppError
from app.schemas.air_quality import (
    Capabilities,
    DatasetInfo,
    DatasetSource,
    MetadataResponse,
    ModelInfo,
)
from app.schemas.common import ErrorResponse
from app.services.historical_data import CATEGORIES, POLLUTANTS, column_metadata

router = APIRouter(prefix="/api/v1", tags=["Metadata"])


@router.get(
    "/metadata",
    response_model=MetadataResponse,
    summary="Describe coverage, provenance, units and available capabilities",
    description=(
        "If provenance is available but the CSV fails validation, returns 200 with dataset status "
        "unavailable, historical_data=false, null quality and a warning. "
        "Provider status is explicit."
    ),
    responses={503: {"model": ErrorResponse, "description": "Dataset provenance unavailable"}},
)
def metadata(request: Request) -> MetadataResponse:
    manifest = request.app.state.dataset_manifest
    service = request.app.state.historical_data
    if manifest is None:
        raise AppError(503, "data_unavailable", "Dataset provenance is unavailable.")
    failure = request.app.state.data_failure
    binding = request.app.state.model_binding
    prediction_ready = service is not None and binding.status == "ready"
    return MetadataResponse(
        dataset=DatasetInfo(
            id=manifest.dataset_id,
            version=manifest.version,
            status="ready" if service is not None else "unavailable",
            start_date=min(loc.start_date for loc in manifest.locations),
            end_date=max(loc.end_date for loc in manifest.locations),
            expected_row_count=manifest.expected_row_count,
            verified_row_count=service.row_count if service is not None else None,
            source=DatasetSource(
                archive_name=manifest.archive_name,
                archive_sha256=manifest.archive_sha256,
                archive_member=manifest.archive_member,
                csv_sha256=manifest.csv_sha256,
                processing_notebook=manifest.processing_notebook,
            ),
        ),
        columns=column_metadata(),
        pollutant_units={key: values[2] for key, values in POLLUTANTS.items()},
        categories=list(CATEGORIES),
        granularities=["daily", "monthly", "yearly"],
        capabilities=Capabilities(
            historical_data=service is not None,
            historical_aqi_estimation=prediction_ready,
            health_vulnerability_estimation=prediction_ready,
            exposure_persona_assignment=prediction_ready,
            personalized_advisories=prediction_ready,
        ),
        models=ModelInfo(
            status=binding.status,
            bundle_version=binding.metadata.bundle_version if binding.status == "ready" else None,
            aqi_model_version=(
                binding.metadata.aqi_model_version if binding.status == "ready" else None
            ),
            vulnerability_model_version=(
                binding.metadata.vulnerability_model_version if binding.status == "ready" else None
            ),
            persona_model_version=(
                binding.metadata.persona_model_version if binding.status == "ready" else None
            ),
        ),
        quality=service.quality() if service is not None else None,
        limitations=[*manifest.limitations, *binding.metadata.limitations],
        warnings=[failure.public_message] if failure is not None else [],
    )

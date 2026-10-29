"""Exception translation with deliberately safe client messages."""

import logging
from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError, ResponseValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from app.schemas.common import ErrorBody, ErrorDetail, ErrorResponse

logger = logging.getLogger("phas.errors")


class AppError(Exception):
    """An expected application failure with a public-safe message."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: list[ErrorDetail] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details or []


def error_response(
    request: Request,
    status_code: int,
    code: str,
    message: str,
    details: list[ErrorDetail] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    payload = ErrorResponse(
        error=ErrorBody(
            code=code,
            message=message,
            details=details or [],
            request_id=request.state.request_id,
        )
    )
    return JSONResponse(status_code=status_code, content=payload.model_dump(), headers=headers)


def internal_error_response(request: Request, exc: Exception) -> JSONResponse:
    # Exception text and tracebacks may contain health input or filesystem paths.
    logger.error(
        "Unhandled exception type=%s request_id=%s",
        type(exc).__name__,
        request.state.request_id,
    )
    return error_response(request, 500, "internal_error", "An unexpected server error occurred.")


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def application_error(request: Request, exc: AppError) -> JSONResponse:
        return error_response(request, exc.status_code, exc.code, exc.message, exc.details)

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
        codes = {404: "not_found", 405: "method_not_allowed", 415: "unsupported_media_type"}
        try:
            message = HTTPStatus(exc.status_code).phrase
        except ValueError:
            message = "HTTP request failed."
        # Framework detail may contain arbitrary input; AppError supplies reviewed public details.
        return error_response(
            request,
            exc.status_code,
            codes.get(exc.status_code, "http_error"),
            message,
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        messages = {
            "iso_date": "Use a valid calendar date in YYYY-MM-DD format.",
            "date_order": "start_date must not be after end_date.",
            "literal_error": "Use one of the documented options.",
            "missing": "This field is required.",
            "extra_forbidden": "This field is not allowed.",
            "int_type": "Expected an integer.",
            "bool_type": "Expected a boolean.",
            "float_type": "Expected a number.",
            "finite_number": "Expected a finite number.",
            "greater_than_equal": "Value is below the permitted minimum.",
            "less_than_equal": "Value exceeds the permitted maximum.",
            "json_invalid": "Request body is not valid JSON.",
        }
        # Do not echo Pydantic input, context or arbitrary validator messages.
        details = []
        seen = set()
        for error in exc.errors():
            # Extra-field names originate in the payload, and can themselves contain health
            # information. Point at the containing object instead of echoing those names.
            location = error["loc"][:-1] if error["type"] == "extra_forbidden" else error["loc"]
            field = ".".join(str(part) for part in location)
            message = messages.get(error["type"], "Invalid value.")
            # Many unknown keys should produce one useful container error, not repeated details.
            if (field, message) not in seen:
                seen.add((field, message))
                details.append(ErrorDetail(field=field, message=message))
        return error_response(
            request, 422, "validation_error", "Request validation failed.", details
        )

    @app.exception_handler(ResponseValidationError)
    async def response_validation_error(
        request: Request, exc: ResponseValidationError
    ) -> JSONResponse:
        return internal_error_response(request, exc)

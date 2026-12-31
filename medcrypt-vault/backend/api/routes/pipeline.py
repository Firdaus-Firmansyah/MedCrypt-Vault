"""REST API routes for Encode, Extract & Stego Artifact Download (Phase 6 Stages 5–6).

Endpoints implemented:
- ``POST /api/v1/pipeline/encode``: Accepts ``multipart/form-data``
  (``cover_image``, ``ehr_payload``, ``passphrase``, optional ``quantization_step``)
  using zero-tempfile streaming per-part parsing, offloads CPU-bound
  compression/KDF/DWT execution to Starlette's threadpool, and returns
  ``EncodeResponseSchema``.
- ``POST /api/v1/pipeline/extract``: Accepts ``multipart/form-data``
  (``stego_image``, ``passphrase``, optional ``quantization_step``) using
  zero-tempfile streaming parsing, offloads extraction/AES-GCM decryption/SHA-256
  verification to threadpool, sets ``Cache-Control: no-store``, and returns
  ``ExtractResponseSchema`` exclusively on verified authentication.
- ``GET /api/v1/download/{file_id}``: Serves validated lossless PNG stego
  artifacts with strict category enforcement (``stego`` only), path traversal &
  symlink escape protection, TTL expiry rejection, safe ``Content-Disposition``,
  and ``Cache-Control: no-store``.

Local Prototype Access Limitation Note:
    Random synthetic artifact identifiers are NOT a substitute for user
    authentication or authorization. In this local academic PACS workstation
    prototype, ``GET /api/v1/download/{file_id}`` relies on localhost isolation
    and short TTL retention; production deployment would require authenticated
    session binding and RBAC checks per requesting clinician.
"""

from __future__ import annotations

from typing import Any, Dict

from fastapi import APIRouter, Request, Response
from fastapi.exceptions import RequestValidationError
from starlette.concurrency import run_in_threadpool

from backend.api.schemas import (
    EncodeRequestSchema,
    EncodeResponseSchema,
    ExtractRequestSchema,
    ExtractResponseSchema,
    ProblemDetailSchema,
    QUANTIZATION_STEP_DEFAULT,
    QUANTIZATION_STEP_MAX,
    QUANTIZATION_STEP_MIN,
)
from backend.api.services.artifact_store import ArtifactStore
from backend.api.services.multipart_parser import (
    MAX_PASSPHRASE_PART_BYTES,
    MAX_QUANT_STEP_PART_BYTES,
    parse_multipart_in_memory,
)
from backend.api.services.pipeline_service import PipelineService
from backend.api.services.upload_validation import (
    MAX_EHR_PAYLOAD_BYTES,
    MAX_IMAGE_UPLOAD_BYTES,
)

pipeline_router = APIRouter()

ENCODE_PART_LIMITS: Dict[str, int] = {
    "cover_image": MAX_IMAGE_UPLOAD_BYTES,
    "ehr_payload": MAX_EHR_PAYLOAD_BYTES,
    "passphrase": MAX_PASSPHRASE_PART_BYTES,
    "quantization_step": MAX_QUANT_STEP_PART_BYTES,
}
ENCODE_MAX_TOTAL_BYTES: int = (
    MAX_IMAGE_UPLOAD_BYTES
    + MAX_EHR_PAYLOAD_BYTES
    + MAX_PASSPHRASE_PART_BYTES
    + MAX_QUANT_STEP_PART_BYTES
    + 64 * 1024  # multipart boundaries & headers overhead
)

EXTRACT_PART_LIMITS: Dict[str, int] = {
    "stego_image": MAX_IMAGE_UPLOAD_BYTES,
    "passphrase": MAX_PASSPHRASE_PART_BYTES,
    "quantization_step": MAX_QUANT_STEP_PART_BYTES,
}
EXTRACT_MAX_TOTAL_BYTES: int = (
    MAX_IMAGE_UPLOAD_BYTES
    + MAX_PASSPHRASE_PART_BYTES
    + MAX_QUANT_STEP_PART_BYTES
    + 64 * 1024  # multipart boundaries & headers overhead
)

ENCODE_OPENAPI_EXTRA: Dict[str, Any] = {
    "requestBody": {
        "required": True,
        "content": {
            "multipart/form-data": {
                "schema": {
                    "type": "object",
                    "required": ["cover_image", "ehr_payload", "passphrase"],
                    "properties": {
                        "cover_image": {
                            "type": "string",
                            "format": "binary",
                            "description": "Cover medical radiograph (PNG, TIFF, or BMP; max 15 MB).",
                        },
                        "ehr_payload": {
                            "type": "string",
                            "description": (
                                "Patient EHR payload as a UTF-8 JSON string or uploaded JSON file "
                                "(max 1 MiB; any valid non-empty JSON object)."
                            ),
                        },
                        "passphrase": {
                            "type": "string",
                            "format": "password",
                            "minLength": 8,
                            "description": "Doctor authorization passphrase (minimum 8 characters).",
                        },
                        "quantization_step": {
                            "type": "number",
                            "default": QUANTIZATION_STEP_DEFAULT,
                            "minimum": QUANTIZATION_STEP_MIN,
                            "maximum": QUANTIZATION_STEP_MAX,
                            "description": "2D-DWT QIM quantization step delta (default 4.0, range 2.0–6.0).",
                        },
                    },
                }
            }
        },
    }
}

RFC7807_ERROR_RESPONSES: Dict[int | str, Dict[str, Any]] = {
    400: {
        "model": ProblemDetailSchema,
        "description": "Invalid image format or malformed multipart input (RFC 7807).",
    },
    413: {
        "model": ProblemDetailSchema,
        "description": "Upload size or cover image DWT embedding capacity exceeded (RFC 7807).",
    },
    422: {
        "model": ProblemDetailSchema,
        "description": "Request schema validation failed (RFC 7807).",
    },
    500: {
        "model": ProblemDetailSchema,
        "description": "Sanitized internal server or audit database error (RFC 7807).",
    },
}

EXTRACT_OPENAPI_EXTRA: Dict[str, Any] = {
    "requestBody": {
        "required": True,
        "content": {
            "multipart/form-data": {
                "schema": {
                    "type": "object",
                    "required": ["stego_image", "passphrase"],
                    "properties": {
                        "stego_image": {
                            "type": "string",
                            "format": "binary",
                            "description": "Lossless PNG stego radiograph containing an MCVT frame (max 15 MiB).",
                        },
                        "passphrase": {
                            "type": "string",
                            "format": "password",
                            "minLength": 1,
                            "description": "Doctor authorization passphrase used during encoding.",
                        },
                        "quantization_step": {
                            "type": "number",
                            "default": QUANTIZATION_STEP_DEFAULT,
                            "minimum": QUANTIZATION_STEP_MIN,
                            "maximum": QUANTIZATION_STEP_MAX,
                            "description": (
                                "Optional 2D-DWT QIM quantization step delta (default 4.0, range 2.0–6.0); "
                                "must match the step used during encoding."
                            ),
                        },
                    },
                }
            }
        },
    }
}

EXTRACT_ERROR_RESPONSES: Dict[int | str, Dict[str, Any]] = {
    400: {
        "model": ProblemDetailSchema,
        "description": "Invalid stego PNG format or malformed multipart input (RFC 7807).",
    },
    401: {
        "model": ProblemDetailSchema,
        "description": "AES-256-GCM authentication failed: wrong passphrase or tampered image (RFC 7807).",
    },
    413: {
        "model": ProblemDetailSchema,
        "description": "Uploaded request or multipart part exceeded maximum allowed size (RFC 7807).",
    },
    422: {
        "model": ProblemDetailSchema,
        "description": "Validation failed or corrupt/missing MCVT frame header (RFC 7807).",
    },
    500: {
        "model": ProblemDetailSchema,
        "description": "Sanitized internal server or audit database error (RFC 7807).",
    },
}


def _parse_quantization_step_text(raw_text: str | None) -> Any:
    """Converts raw multipart form text for quantization_step into a float."""
    if raw_text is None or not raw_text.strip():
        return QUANTIZATION_STEP_DEFAULT
    stripped = raw_text.strip()
    if stripped.lower() in {"true", "false"}:
        return True  # Handled and rejected by strict schema validator
    try:
        return float(stripped)
    except ValueError:
        return stripped  # Handled and rejected by PydanticValidationError -> 422


@pipeline_router.post(
    "/pipeline/encode",
    response_model=EncodeResponseSchema,
    responses=RFC7807_ERROR_RESPONSES,
    openapi_extra=ENCODE_OPENAPI_EXTRA,
    tags=["Pipeline"],
    summary="Compress, Encrypt & Embed EHR into Medical Radiograph",
)
async def encode_pipeline_endpoint(request: Request) -> EncodeResponseSchema:
    """Compresses, encrypts (AES-256-GCM), and embeds EHR JSON into a cover image."""
    pipeline_service: PipelineService = request.app.state.pipeline_service
    parsed_form = await parse_multipart_in_memory(
        request,
        part_limits=ENCODE_PART_LIMITS,
        max_total_bytes=ENCODE_MAX_TOTAL_BYTES,
    )

    try:
        cover_bytes = parsed_form.get_bytes("cover_image")
        ehr_bytes = parsed_form.get_bytes("ehr_payload")
        passphrase_text = parsed_form.get_text("passphrase")
        quant_step_raw = parsed_form.get_text("quantization_step")

        # Validate non-file fields via EncodeRequestSchema (preserves exact EHR bytes)
        schema_input: Dict[str, Any] = {}
        if ehr_bytes is not None:
            schema_input["ehr_payload"] = ehr_bytes
        if passphrase_text is not None:
            schema_input["passphrase"] = passphrase_text
        if quant_step_raw is not None and quant_step_raw.strip():
            schema_input["quantization_step"] = _parse_quantization_step_text(quant_step_raw)

        encode_request = EncodeRequestSchema(**schema_input)

        if cover_bytes is None:
            raise RequestValidationError(
                [
                    {
                        "type": "missing",
                        "loc": ("body", "cover_image"),
                        "msg": "Field required",
                    }
                ]
            )

        # Offload CPU-bound compression, 600k PBKDF2, 2D-DWT, & metrics to threadpool
        return await run_in_threadpool(
            pipeline_service.encode,
            cover_image_bytes=cover_bytes,
            request=encode_request,
        )
    finally:
        parsed_form.close()


@pipeline_router.post(
    "/pipeline/extract",
    response_model=ExtractResponseSchema,
    responses=EXTRACT_ERROR_RESPONSES,
    openapi_extra=EXTRACT_OPENAPI_EXTRA,
    tags=["Pipeline"],
    summary="Extract, Authenticate & Restore EHR from Stego Radiograph",
)
async def extract_pipeline_endpoint(
    request: Request,
    response: Response,
) -> ExtractResponseSchema:
    """Extracts MCVT frame, authenticates AES-256-GCM, decompresses, and verifies SHA-256."""
    pipeline_service: PipelineService = request.app.state.pipeline_service
    parsed_form = await parse_multipart_in_memory(
        request,
        part_limits=EXTRACT_PART_LIMITS,
        max_total_bytes=EXTRACT_MAX_TOTAL_BYTES,
    )

    try:
        stego_bytes = parsed_form.get_bytes("stego_image")
        passphrase_text = parsed_form.get_text("passphrase")
        quant_step_raw = parsed_form.get_text("quantization_step")

        schema_input: Dict[str, Any] = {}
        if passphrase_text is not None:
            schema_input["passphrase"] = passphrase_text
        if quant_step_raw is not None and quant_step_raw.strip():
            schema_input["quantization_step"] = _parse_quantization_step_text(quant_step_raw)

        extract_request = ExtractRequestSchema(**schema_input)

        if stego_bytes is None:
            raise RequestValidationError(
                [
                    {
                        "type": "missing",
                        "loc": ("body", "stego_image"),
                        "msg": "Field required",
                    }
                ]
            )

        # Offload CPU-bound 2D-DWT extraction, 600k PBKDF2, AES-GCM & decompression
        result = await run_in_threadpool(
            pipeline_service.extract,
            stego_image_bytes=stego_bytes,
            request=extract_request,
        )

        # Extracted EHR JSON is highly sensitive — forbid all HTTP caching
        response.headers["Cache-Control"] = "no-store"
        response.headers["Pragma"] = "no-cache"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return result
    finally:
        parsed_form.close()


@pipeline_router.get(
    "/download/{file_id}",
    tags=["Artifacts"],
    summary="Download Generated Lossless Stego Radiograph PNG",
    responses={
        200: {
            "content": {"image/png": {}},
            "description": "Lossless PNG stego radiograph.",
        },
        400: {
            "model": ProblemDetailSchema,
            "description": "Invalid artifact identifier or disallowed category (RFC 7807).",
        },
        404: {
            "model": ProblemDetailSchema,
            "description": "Stego artifact not found (RFC 7807).",
        },
        410: {
            "model": ProblemDetailSchema,
            "description": "Stego artifact expired and removed (RFC 7807).",
        },
    },
)
async def download_stego_artifact(file_id: str, request: Request) -> Response:
    """Serves a generated lossless PNG stego artifact after strict validation.

    Enforces ``stego`` category, synthetic ID format, path-traversal/symlink
    protection, TTL expiration check, and ``Cache-Control: no-store``.
    """
    artifact_store: ArtifactStore = request.app.state.artifact_store
    png_bytes = await run_in_threadpool(
        artifact_store.read_artifact_bytes,
        file_id,
        expected_category="stego",
        reject_expired=True,
    )
    return Response(
        content=png_bytes,
        media_type="image/png",
        headers={
            "Content-Disposition": f'attachment; filename="{file_id}"',
            "Cache-Control": "no-store",
            "Pragma": "no-cache",
            "X-Content-Type-Options": "nosniff",
        },
    )

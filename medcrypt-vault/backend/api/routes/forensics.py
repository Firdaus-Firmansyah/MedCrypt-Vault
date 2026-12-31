"""REST API routes for Forensics Comparison & Visual Artifacts (Phase 6 Stage 7).

Endpoints implemented:
- ``POST /api/v1/forensics/compare``: Accepts ``multipart/form-data``
  (``cover_image``, ``stego_image``, optional ``amplification``, ``curve_points``,
  ``significance_level``) using zero-tempfile streaming per-part parsing,
  offloads CPU-bound Phase 5 forensic analytics to Starlette's threadpool,
  and returns ``ForensicsCompareResponseSchema``.
- ``GET /api/v1/forensics/{file_id}``: Serves validated forensic PNG visual
  artifacts (strictly ``diff`` and ``dwt`` categories only) inline for frontend
  rendering with path traversal & symlink escape protection, TTL expiration
  rejection, ``Cache-Control: no-store``, and ``X-Content-Type-Options: nosniff``.

Statistical & Access Notes:
- Field ``p_value`` preserves compatibility with Phase 5 ``steganalysis.py``,
  which computes ``chi2.cdf(stat, df)`` as a non-LSB naturalness score (not a
  conventional upper-tail Pearson p-value). The survival function
  ``chi2.sf(stat, df)`` is a frequentist tail metric under the PoV equalization
  null hypothesis, NOT a Bayesian posterior probability of steganography.
- Objective metrics (MSE, PSNR, SSIM, Chi-Square) do not guarantee clinical
  diagnostic safety or universal undetectability.
- Random synthetic artifact IDs are NOT a substitute for user authentication;
  this local prototype relies on localhost isolation and short TTL retention.
"""

from __future__ import annotations

from typing import Any, Dict, FrozenSet, List

from fastapi import APIRouter, Request, Response
from fastapi.exceptions import RequestValidationError
from starlette.concurrency import run_in_threadpool

from backend.api.schemas import (
    ForensicsCompareRequestSchema,
    ForensicsCompareResponseSchema,
    ProblemDetailSchema,
)
from backend.api.services.artifact_store import ArtifactStore
from backend.api.services.forensics_service import ForensicsService
from backend.api.services.multipart_parser import parse_multipart_in_memory
from backend.api.services.upload_validation import MAX_IMAGE_UPLOAD_BYTES

forensics_router = APIRouter()

MAX_NUMERIC_PARAM_BYTES: int = 64
FORENSICS_ALLOWED_ARTIFACT_CATEGORIES: FrozenSet[str] = frozenset({"diff", "dwt"})

FORENSICS_PART_LIMITS: Dict[str, int] = {
    "cover_image": MAX_IMAGE_UPLOAD_BYTES,
    "stego_image": MAX_IMAGE_UPLOAD_BYTES,
    "amplification": MAX_NUMERIC_PARAM_BYTES,
    "curve_points": MAX_NUMERIC_PARAM_BYTES,
    "significance_level": MAX_NUMERIC_PARAM_BYTES,
}
FORENSICS_MAX_TOTAL_BYTES: int = (
    (2 * MAX_IMAGE_UPLOAD_BYTES)
    + (3 * MAX_NUMERIC_PARAM_BYTES)
    + 128 * 1024  # multipart boundaries & headers overhead
)

FORENSICS_COMPARE_OPENAPI_EXTRA: Dict[str, Any] = {
    "requestBody": {
        "required": True,
        "content": {
            "multipart/form-data": {
                "schema": {
                    "type": "object",
                    "required": ["cover_image", "stego_image"],
                    "properties": {
                        "cover_image": {
                            "type": "string",
                            "format": "binary",
                            "description": "Original cover radiograph (PNG, TIFF, or BMP; max 15 MiB).",
                        },
                        "stego_image": {
                            "type": "string",
                            "format": "binary",
                            "description": "Lossless PNG stego radiograph matching cover dimensions (max 15 MiB).",
                        },
                        "amplification": {
                            "type": "number",
                            "default": 20.0,
                            "exclusiveMinimum": 0.0,
                            "maximum": 100.0,
                            "description": "Amplification factor for |I - I'| difference map (default 20.0).",
                        },
                        "curve_points": {
                            "type": "integer",
                            "default": 20,
                            "minimum": 2,
                            "maximum": 100,
                            "description": "Number of cumulative points in progressive Chi-Square curve (default 20).",
                        },
                        "significance_level": {
                            "type": "number",
                            "default": 0.05,
                            "exclusiveMinimum": 0.0,
                            "exclusiveMaximum": 1.0,
                            "description": "Decision threshold alpha for Chi-Square score (default 0.05).",
                        },
                    },
                }
            }
        },
    }
}

FORENSICS_COMPARE_ERROR_RESPONSES: Dict[int | str, Dict[str, Any]] = {
    400: {
        "model": ProblemDetailSchema,
        "description": "Invalid image format, incompatible dimensions/channels, or malformed multipart (RFC 7807).",
    },
    413: {
        "model": ProblemDetailSchema,
        "description": "Upload request or multipart part exceeded maximum allowed size (RFC 7807).",
    },
    422: {
        "model": ProblemDetailSchema,
        "description": "Missing required fields or invalid numeric forensic parameters (RFC 7807).",
    },
    500: {
        "model": ProblemDetailSchema,
        "description": "Sanitized internal server or audit database error (RFC 7807).",
    },
}


def _parse_float_param(raw_text: str) -> Any:
    stripped = raw_text.strip()
    if stripped.lower() in {"true", "false"}:
        return True  # Rejected cleanly by Pydantic strict validator
    try:
        return float(stripped)
    except ValueError:
        return stripped


def _parse_int_param(raw_text: str) -> Any:
    stripped = raw_text.strip()
    if stripped.lower() in {"true", "false"}:
        return True  # Rejected cleanly by Pydantic strict validator
    try:
        return int(stripped)
    except ValueError:
        return stripped


@forensics_router.post(
    "/forensics/compare",
    response_model=ForensicsCompareResponseSchema,
    responses=FORENSICS_COMPARE_ERROR_RESPONSES,
    openapi_extra=FORENSICS_COMPARE_OPENAPI_EXTRA,
    tags=["Forensics"],
    summary="Compare Cover vs Stego Radiograph (MSE, PSNR, SSIM, Chi-Square & Visuals)",
)
async def compare_forensics_endpoint(
    request: Request,
    response: Response,
) -> ForensicsCompareResponseSchema:
    """Computes cover-vs-stego fidelity metrics, Chi-Square curve, 256-bin histograms, and PNG maps."""
    forensics_service: ForensicsService = request.app.state.forensics_service
    parsed_form = await parse_multipart_in_memory(
        request,
        part_limits=FORENSICS_PART_LIMITS,
        max_total_bytes=FORENSICS_MAX_TOTAL_BYTES,
    )

    try:
        cover_bytes = parsed_form.get_bytes("cover_image")
        stego_bytes = parsed_form.get_bytes("stego_image")
        amp_raw = parsed_form.get_text("amplification")
        curve_raw = parsed_form.get_text("curve_points")
        sig_raw = parsed_form.get_text("significance_level")

        schema_input: Dict[str, Any] = {}
        if amp_raw is not None and amp_raw.strip():
            schema_input["amplification"] = _parse_float_param(amp_raw)
        if curve_raw is not None and curve_raw.strip():
            schema_input["curve_points"] = _parse_int_param(curve_raw)
        if sig_raw is not None and sig_raw.strip():
            schema_input["significance_level"] = _parse_float_param(sig_raw)

        compare_request = ForensicsCompareRequestSchema(**schema_input)

        missing_errors: List[Dict[str, Any]] = []
        if cover_bytes is None:
            missing_errors.append(
                {
                    "type": "missing",
                    "loc": ("body", "cover_image"),
                    "msg": "Field required",
                }
            )
        if stego_bytes is None:
            missing_errors.append(
                {
                    "type": "missing",
                    "loc": ("body", "stego_image"),
                    "msg": "Field required",
                }
            )
        if missing_errors:
            raise RequestValidationError(missing_errors)

        assert cover_bytes is not None and stego_bytes is not None
        result = await run_in_threadpool(
            forensics_service.compare,
            cover_image_bytes=cover_bytes,
            stego_image_bytes=stego_bytes,
            request=compare_request,
        )

        response.headers["Cache-Control"] = "no-store"
        response.headers["Pragma"] = "no-cache"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return result
    finally:
        parsed_form.close()


@forensics_router.get(
    "/forensics/{file_id}",
    tags=["Forensics"],
    summary="Serve Generated Forensic Visualization PNG (Difference Map or DWT Sub-bands)",
    responses={
        200: {
            "content": {"image/png": {}},
            "description": "Lossless PNG forensic visualization (diff or dwt category only).",
        },
        400: {
            "model": ProblemDetailSchema,
            "description": "Invalid artifact identifier, symlink, or disallowed category (RFC 7807).",
        },
        404: {
            "model": ProblemDetailSchema,
            "description": "Forensic artifact not found (RFC 7807).",
        },
        410: {
            "model": ProblemDetailSchema,
            "description": "Forensic artifact expired and removed (RFC 7807).",
        },
    },
)
async def get_forensics_artifact(file_id: str, request: Request) -> Response:
    """Serves a forensic PNG visualization inline after strict security & TTL checks."""
    artifact_store: ArtifactStore = request.app.state.artifact_store
    png_bytes = await run_in_threadpool(
        artifact_store.read_artifact_bytes,
        file_id,
        allowed_categories=FORENSICS_ALLOWED_ARTIFACT_CATEGORIES,
        reject_expired=True,
    )
    return Response(
        content=png_bytes,
        media_type="image/png",
        headers={
            "Content-Disposition": f'inline; filename="{file_id}"',
            "Cache-Control": "no-store",
            "Pragma": "no-cache",
            "X-Content-Type-Options": "nosniff",
        },
    )

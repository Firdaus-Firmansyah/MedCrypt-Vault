"""Centralized RFC 7807 Problem Details exception handling (Phase 6).

Maps MedCrypt-Vault domain exceptions, FastAPI/Pydantic validation errors,
HTTP exceptions, and unexpected internal errors to sanitized
``application/problem+json`` responses without leaking stack traces,
passphrases, encryption keys, or plaintext EHR payloads.
"""

from __future__ import annotations

from dataclasses import dataclass
from http import HTTPStatus
import logging
from typing import Any, Dict, List, Sequence, Tuple, Type

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError as PydanticValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from backend.api.config import APISettings, DEFAULT_PROBLEM_TYPE_BASE_URI
from backend.api.schemas.problem import (
    PROBLEM_JSON_MEDIA_TYPE,
    ProblemDetailSchema,
    ValidationIssue,
)
from backend.api.services.artifact_store import (
    ArtifactExpiredError,
    ArtifactNotFoundError,
)
from backend.api.services.database import AuditDatabaseError
from backend.core.exceptions import (
    AuthenticationFailedError,
    CapacityExceededError,
    CompressionError,
    CorruptFrameHeaderError,
    InvalidImageFormatError,
    MedCryptError,
)

logger = logging.getLogger("medcrypt.api.errors")

SENSITIVE_FIELD_MARKERS: Tuple[str, ...] = (
    "passphrase",
    "password",
    "secret",
    "key",
    "token",
    "authorization",
    "ehr",
    "payload",
    "patient",
    "nik",
    "diagnosis",
    "prescription",
    "data",
)


@dataclass(frozen=True)
class ProblemSpec:
    """Mapping specification from an exception category to RFC 7807 fields."""

    status_code: int
    slug: str
    title: str
    detail: str


DOMAIN_EXCEPTION_MAP: Dict[Type[MedCryptError], ProblemSpec] = {
    InvalidImageFormatError: ProblemSpec(
        status_code=400,
        slug="invalid-image-format",
        title="Format Citra Medis Tidak Valid",
        detail=(
            "Format, dimensi, atau struktur berkas citra medis tidak memenuhi "
            "persyaratan pemrosesan."
        ),
    ),
    AuthenticationFailedError: ProblemSpec(
        status_code=401,
        slug="authentication-failed",
        title="Autentikasi Kriptografis Gagal",
        detail=(
            "Tag otentikasi AES-GCM tidak valid. Passphrase dokter salah atau "
            "berkas citra telah mengalami manipulasi bit."
        ),
    ),
    CapacityExceededError: ProblemSpec(
        status_code=413,
        slug="capacity-exceeded",
        title="Kapasitas Penyisipan Citra Terlampaui",
        detail=(
            "Ukuran muatan rekam medis terkompresi melebihi kapasitas maksimum "
            "sub-band DWT (LH + HL) citra medis pembawa."
        ),
    ),
    CorruptFrameHeaderError: ProblemSpec(
        status_code=422,
        slug="corrupt-frame-header",
        title="Header Frame MCVT Tidak Valid atau Rusak",
        detail=(
            "Stream biner yang diekstrak tidak memuat header MCVT yang valid "
            "atau mengalami kerusakan struktur."
        ),
    ),
    CompressionError: ProblemSpec(
        status_code=422,
        slug="compression-error",
        title="Kesalahan Pemrosesan Kompresi",
        detail="Data payload tidak dapat diproses oleh engine kompresi atau dekompresi.",
    ),
    MedCryptError: ProblemSpec(
        status_code=400,
        slug="domain-error",
        title="Kesalahan Domain MedCrypt-Vault",
        detail="Permintaan tidak dapat diproses karena pelanggaran aturan domain.",
    ),
}

HTTP_STATUS_SLUGS: Dict[int, Tuple[str, str]] = {
    400: ("bad-request", "Permintaan Tidak Valid"),
    401: ("unauthorized", "Otorisasi Diperlukan"),
    403: ("forbidden", "Akses Ditolak"),
    404: ("not-found", "Sumber Daya Tidak Ditemukan"),
    405: ("method-not-allowed", "Metode HTTP Tidak Diizinkan"),
    410: ("artifact-expired", "Artefak Sudah Kedaluwarsa"),
    413: ("payload-too-large", "Ukuran Berkas Terlampaui"),
    415: ("unsupported-media-type", "Tipe Media Tidak Didukung"),
    422: ("unprocessable-entity", "Entitas Tidak Dapat Diproses"),
    429: ("too-many-requests", "Terlalu Banyak Permintaan"),
    500: ("internal-server-error", "Kesalahan Internal Server"),
}


def build_problem_response(
    *,
    request: Request,
    status_code: int,
    slug: str,
    title: str,
    detail: str,
    problem_type_base_uri: str = DEFAULT_PROBLEM_TYPE_BASE_URI,
    errors: List[ValidationIssue] | None = None,
    headers: Dict[str, str] | None = None,
) -> JSONResponse:
    """Creates a standardized RFC 7807 ``application/problem+json`` response."""
    problem = ProblemDetailSchema(
        type=f"{problem_type_base_uri.rstrip('/')}/{slug}",
        title=title,
        status=status_code,
        detail=detail,
        instance=request.url.path,
        errors=errors,
    )
    response_headers: Dict[str, str] = {
        "Cache-Control": "no-store",
        "Pragma": "no-cache",
    }
    if headers:
        response_headers.update(headers)

    return JSONResponse(
        status_code=status_code,
        content=problem.model_dump(exclude_none=True),
        media_type=PROBLEM_JSON_MEDIA_TYPE,
        headers=response_headers,
    )


def _is_sensitive_location(loc_parts: Sequence[str]) -> bool:
    """Checks whether a validation error location targets a sensitive field."""
    joined = ".".join(loc_parts).lower()
    return any(marker in joined for marker in SENSITIVE_FIELD_MARKERS)


def sanitize_validation_errors(
    raw_errors: Sequence[Dict[str, Any]],
) -> List[ValidationIssue]:
    """Strips raw input values and masks messages on sensitive request fields."""
    sanitized: List[ValidationIssue] = []
    for err in raw_errors:
        loc_parts = [str(part) for part in err.get("loc", ())]
        err_type = str(err.get("type", "validation_error"))
        raw_msg = str(err.get("msg", "Invalid field value."))

        if _is_sensitive_location(loc_parts):
            safe_msg = "Nilai field sensitif tidak valid atau wajib diisi."
        else:
            # Never echo quoted input payloads or multiline exception text
            safe_msg = raw_msg.splitlines()[0][:200]

        sanitized.append(
            ValidationIssue(
                loc=loc_parts,
                msg=safe_msg,
                type=err_type,
            )
        )
    return sanitized


def _resolve_domain_spec(exc: MedCryptError) -> ProblemSpec:
    """Finds the most specific RFC 7807 mapping for a ``MedCryptError`` subclass."""
    for exc_cls in type(exc).__mro__:
        if exc_cls in DOMAIN_EXCEPTION_MAP:
            return DOMAIN_EXCEPTION_MAP[exc_cls]  # type: ignore[index]
    return DOMAIN_EXCEPTION_MAP[MedCryptError]


def _resolve_http_status_meta(status_code: int) -> Tuple[str, str]:
    """Returns RFC 7807 slug and title for an HTTP status code."""
    if status_code in HTTP_STATUS_SLUGS:
        return HTTP_STATUS_SLUGS[status_code]
    try:
        phrase = HTTPStatus(status_code).phrase
    except ValueError:
        phrase = "Kesalahan HTTP"
    return f"http-{status_code}", phrase


def register_exception_handlers(app: FastAPI, settings: APISettings) -> None:
    """Registers centralized RFC 7807 exception handlers on a FastAPI app."""
    base_uri = settings.problem_type_base_uri

    @app.exception_handler(MedCryptError)
    async def handle_medcrypt_error(
        request: Request,
        exc: MedCryptError,
    ) -> JSONResponse:
        spec = _resolve_domain_spec(exc)
        logger.warning(
            "Domain error handled: type=%s status=%d path=%s",
            type(exc).__name__,
            spec.status_code,
            request.url.path,
        )
        return build_problem_response(
            request=request,
            status_code=spec.status_code,
            slug=spec.slug,
            title=spec.title,
            detail=spec.detail,
            problem_type_base_uri=base_uri,
        )

    @app.exception_handler(ValueError)
    async def handle_value_error(
        request: Request,
        exc: ValueError,
    ) -> JSONResponse:
        logger.warning(
            "Invalid input handled: type=%s status=%d path=%s",
            type(exc).__name__,
            400,
            request.url.path,
        )
        return build_problem_response(
            request=request,
            status_code=400,
            slug="invalid-input",
            title="Input Permintaan Tidak Valid",
            detail=(
                "Salah satu parameter permintaan tidak memenuhi format atau "
                "rentang nilai yang diizinkan."
            ),
            problem_type_base_uri=base_uri,
        )

    @app.exception_handler(RequestValidationError)
    async def handle_request_validation_error(
        request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        sanitized_errors = sanitize_validation_errors(exc.errors())
        logger.warning(
            "Request validation failed: count=%d path=%s",
            len(sanitized_errors),
            request.url.path,
        )
        return build_problem_response(
            request=request,
            status_code=422,
            slug="validation-error",
            title="Validasi Permintaan Gagal",
            detail="Permintaan mengandung parameter yang hilang atau tidak valid.",
            problem_type_base_uri=base_uri,
            errors=sanitized_errors,
        )

    @app.exception_handler(PydanticValidationError)
    async def handle_pydantic_validation_error(
        request: Request,
        exc: PydanticValidationError,
    ) -> JSONResponse:
        sanitized_errors = sanitize_validation_errors(exc.errors())
        logger.warning(
            "Schema validation failed: count=%d path=%s",
            len(sanitized_errors),
            request.url.path,
        )
        return build_problem_response(
            request=request,
            status_code=422,
            slug="validation-error",
            title="Validasi Permintaan Gagal",
            detail="Permintaan mengandung parameter yang hilang atau tidak valid.",
            problem_type_base_uri=base_uri,
            errors=sanitized_errors,
        )

    @app.exception_handler(ArtifactNotFoundError)
    async def handle_artifact_not_found(
        request: Request,
        exc: ArtifactNotFoundError,
    ) -> JSONResponse:
        logger.warning("Artifact not found: path=%s", request.url.path)
        return build_problem_response(
            request=request,
            status_code=404,
            slug="not-found",
            title="Artefak Tidak Ditemukan",
            detail="Berkas artefak yang diminta tidak ditemukan.",
            problem_type_base_uri=base_uri,
        )

    @app.exception_handler(ArtifactExpiredError)
    async def handle_artifact_expired(
        request: Request,
        exc: ArtifactExpiredError,
    ) -> JSONResponse:
        logger.warning("Expired artifact requested: path=%s", request.url.path)
        return build_problem_response(
            request=request,
            status_code=410,
            slug="artifact-expired",
            title="Artefak Sudah Kedaluwarsa",
            detail="Berkas artefak sudah melewati batas waktu retensi dan tidak lagi tersedia.",
            problem_type_base_uri=base_uri,
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(
        request: Request,
        exc: StarletteHTTPException,
    ) -> JSONResponse:
        slug, title = _resolve_http_status_meta(exc.status_code)
        if exc.status_code >= 500:
            detail = "Terjadi kesalahan internal pada server saat memproses permintaan."
        elif isinstance(exc.detail, str) and exc.detail.strip():
            detail = exc.detail.strip().splitlines()[0][:240]
        else:
            detail = title

        logger.warning(
            "HTTP exception handled: status=%d path=%s",
            exc.status_code,
            request.url.path,
        )
        return build_problem_response(
            request=request,
            status_code=exc.status_code,
            slug=slug,
            title=title,
            detail=detail,
            problem_type_base_uri=base_uri,
            headers=dict(exc.headers) if exc.headers else None,
        )

    @app.exception_handler(AuditDatabaseError)
    async def handle_audit_database_error(
        request: Request,
        exc: AuditDatabaseError,
    ) -> JSONResponse:
        logger.error(
            "Audit database error handled: type=%s method=%s path=%s",
            type(exc).__name__,
            request.method,
            request.url.path,
        )
        return build_problem_response(
            request=request,
            status_code=500,
            slug="database-error",
            title="Kesalahan Basis Data Audit",
            detail="Terjadi kesalahan pada layanan penyimpanan audit lokal.",
            problem_type_base_uri=base_uri,
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_exception(
        request: Request,
        exc: Exception,
    ) -> JSONResponse:
        # Log only safe metadata (never stack trace with locals, body, keys, or PHI)
        logger.error(
            "Unhandled server exception: type=%s method=%s path=%s",
            type(exc).__name__,
            request.method,
            request.url.path,
        )
        return build_problem_response(
            request=request,
            status_code=500,
            slug="internal-server-error",
            title="Kesalahan Internal Server",
            detail="Terjadi kesalahan internal pada server saat memproses permintaan.",
            problem_type_base_uri=base_uri,
        )

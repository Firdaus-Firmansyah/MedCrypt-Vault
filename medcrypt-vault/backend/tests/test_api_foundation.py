"""Automated tests for Phase 6 Stage 1: Backend Foundation, CORS & RFC 7807.

Verifies:
- FastAPI app startup and metadata
- System health endpoints (``/health`` and ``/api/v1/system/health``) and legacy ``/api/v1/compress``
- OpenAPI (``/openapi.json``) and Swagger UI (``/docs``) availability
- Explicit CORS policy (allowed/disallowed origins, env overrides, wildcard rejection)
- RFC 7807 ``application/problem+json`` structure and domain exception mapping
- Sanitized request validation errors and sanitized 500 internal server errors (body & logs)
- Canonical ``backend.*`` import path and exception class identity consistency
"""

from __future__ import annotations

import logging
from pathlib import Path
import subprocess
import sys

from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import BaseModel, Field
import pytest

from backend.api import errors as api_errors
from backend.api.config import (
    APISettings,
    get_settings,
    parse_cors_origin_regex,
    parse_cors_origins,
)
from backend.api.schemas.problem import PROBLEM_JSON_MEDIA_TYPE
from backend.core import exceptions as core_exceptions
from backend.core.exceptions import (
    AuthenticationFailedError,
    CapacityExceededError,
    CompressionError,
    CorruptFrameHeaderError,
    InvalidImageFormatError,
    MedCryptError,
)
from backend.core.metrics import quality as metrics_quality
from backend.core.security import cipher as security_cipher
from backend.core.security import framing as security_framing
from backend.core.steganography import dwt as stego_dwt
from backend.core.steganography import embedder as stego_embedder
from backend.core.steganography import extractor as stego_extractor
from backend.main import app, create_app


# ---------------------------------------------------------------------------
# 1. Startup, Health, OpenAPI & Swagger
# ---------------------------------------------------------------------------


def test_fastapi_startup_and_metadata():
    """App initializes cleanly with documented metadata and expected routes."""
    instance = create_app()
    assert instance.title == "MedCrypt-Vault API"
    assert instance.version == "1.0.0"
    assert instance.docs_url == "/docs"
    assert instance.openapi_url == "/openapi.json"

    route_paths = set(instance.openapi()["paths"].keys())
    assert "/health" in route_paths
    assert "/api/v1/system/health" in route_paths
    assert "/api/v1/compress" in route_paths


@pytest.mark.parametrize("endpoint", ["/health", "/api/v1/system/health"])
def test_health_check_endpoints(endpoint: str):
    """Both root /health and versioned /api/v1/system/health return 200 OK."""
    client = TestClient(app)
    response = client.get(endpoint)

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "healthy"
    assert body["service"] == "MedCrypt-Vault Backend"
    assert body["version"] == "1.0.0"
    assert body["api_version"] == "v1"
    assert set(body["supported_codecs"]) == {
        "Pure LZ77",
        "Canonical Huffman",
        "AES-256-GCM",
        "Haar 2D-DWT",
    }


def test_legacy_compress_endpoint_preserved():
    """Existing /api/v1/compress preview endpoint remains backward compatible."""
    client = TestClient(app)
    response = client.post(
        "/api/v1/compress",
        json={"data": "DUMMY_SYNTHETIC_CLINICAL_TEXT " * 10},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["original_size_bytes"] > 0
    assert body["compressed_size_bytes"] > 0
    assert "hex_preview" in body


def test_compress_sets_no_store_and_nosniff_headers():
    """Legacy /api/v1/compress responses include no-store and nosniff headers."""
    client = TestClient(app)
    response = client.post(
        "/api/v1/compress",
        json={"data": "SYNTHETIC_HEADER_CHECK"},
    )

    assert response.status_code == 200
    assert response.headers.get("cache-control") == "no-store"
    assert response.headers.get("pragma") == "no-cache"
    assert response.headers.get("x-content-type-options") == "nosniff"


def test_compress_rejects_extra_fields_with_rfc7807_422():
    """Legacy /api/v1/compress forbids unknown request body fields (RFC 7807 422)."""
    client = TestClient(app)
    response = client.post(
        "/api/v1/compress",
        json={"data": "ok", "unexpected": True},
    )

    assert response.status_code == 422
    assert response.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
    body = response.json()
    assert body["status"] == 422
    assert body["instance"] == "/api/v1/compress"


def test_compress_rejects_oversized_payload_above_1mib():
    """Legacy /api/v1/compress rejects >1M chars (422) and >1 MiB UTF-8 bytes (413)."""
    client = TestClient(app)

    too_many_chars = client.post(
        "/api/v1/compress",
        json={"data": "A" * (1_048_576 + 1)},
    )
    assert too_many_chars.status_code == 422
    assert too_many_chars.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
    assert too_many_chars.json()["status"] == 422

    # 600,000 'é' chars is < 1,048,576 chars but encodes to 1,200,000 UTF-8 bytes (> 1 MiB)
    too_many_bytes = client.post(
        "/api/v1/compress",
        json={"data": "é" * 600_000},
    )
    assert too_many_bytes.status_code == 413
    assert too_many_bytes.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
    assert too_many_bytes.json()["status"] == 413


def test_openapi_and_swagger_ui_available():
    """OpenAPI schema JSON and Swagger UI HTML are accessible."""
    client = TestClient(app)

    openapi_resp = client.get("/openapi.json")
    assert openapi_resp.status_code == 200
    schema = openapi_resp.json()
    assert schema["info"]["title"] == "MedCrypt-Vault API"
    assert schema["info"]["version"] == "1.0.0"
    assert "/health" in schema["paths"]
    assert "/api/v1/system/health" in schema["paths"]

    docs_resp = client.get("/docs")
    assert docs_resp.status_code == 200
    assert "text/html" in docs_resp.headers["content-type"]
    assert "swagger-ui" in docs_resp.text.lower()


# ---------------------------------------------------------------------------
# 2. Explicit CORS Configuration
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "origin",
    ["http://localhost:5173", "http://127.0.0.1:5173"],
)
def test_cors_allows_configured_local_origins(origin: str):
    """Explicit local frontend origins receive matching CORS headers."""
    client = TestClient(app)

    preflight = client.options(
        "/health",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers.get("access-control-allow-origin") == origin
    assert preflight.headers.get("access-control-allow-credentials") == "true"
    allowed_methods = preflight.headers.get("access-control-allow-methods", "")
    assert "GET" in allowed_methods
    assert "POST" in allowed_methods
    assert "DELETE" not in allowed_methods


def test_cors_blocks_disallowed_origin():
    """Unlisted origins do not receive Access-Control-Allow-Origin."""
    client = TestClient(app)
    evil_origin = "https://untrusted.example.com"

    response = client.get("/health", headers={"Origin": evil_origin})
    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers

    preflight = client.options(
        "/health",
        headers={
            "Origin": evil_origin,
            "Access-Control-Request-Method": "GET",
        },
    )
    assert preflight.status_code == 400
    assert "access-control-allow-origin" not in preflight.headers


def test_cors_env_override_and_wildcard_rejection(monkeypatch: pytest.MonkeyPatch):
    """CORS origins can be configured via env vars while rejecting wildcard '*'."""
    monkeypatch.setenv(
        "MEDCRYPT_CORS_ORIGINS",
        "https://pacs.local:8443, http://localhost:3000/",
    )
    settings = get_settings()
    assert settings.cors_allowed_origins == (
        "https://pacs.local:8443",
        "http://localhost:3000",
    )

    custom_app = create_app(settings)
    client = TestClient(custom_app)
    resp = client.get("/health", headers={"Origin": "https://pacs.local:8443"})
    assert resp.headers.get("access-control-allow-origin") == "https://pacs.local:8443"

    # Wildcard must be rejected in parser and APISettings
    with pytest.raises(ValueError, match="Wildcard"):
        parse_cors_origins("http://localhost:5173, *")

    with pytest.raises(ValueError, match="Wildcard"):
        APISettings(cors_allowed_origins=("*",), cors_allow_credentials=True)


def test_cors_origin_regex_env_override_and_validation(
    monkeypatch: pytest.MonkeyPatch,
):
    """Scoped CORS origin regex allows Vercel previews and rejects catch-alls."""
    pattern = r"^https://medcrypt-vault(-[a-z0-9-]+)?\.vercel\.app$"
    monkeypatch.setenv("MEDCRYPT_CORS_ORIGIN_REGEX", pattern)
    settings = get_settings()
    assert settings.cors_allow_origin_regex == pattern

    custom_app = create_app(settings)
    client = TestClient(custom_app)

    preview_origin = "https://medcrypt-vault-git-feat-demo.vercel.app"
    allowed = client.get("/health", headers={"Origin": preview_origin})
    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == preview_origin
    assert allowed.headers.get("access-control-allow-credentials") == "true"

    prod_origin = "https://medcrypt-vault.vercel.app"
    allowed_prod = client.get("/health", headers={"Origin": prod_origin})
    assert allowed_prod.status_code == 200
    assert allowed_prod.headers.get("access-control-allow-origin") == prod_origin

    blocked = client.get(
        "/health",
        headers={"Origin": "https://evil-medcrypt-vault.vercel.app"},
    )
    assert blocked.status_code == 200
    assert "access-control-allow-origin" not in blocked.headers

    for bad_regex in ("*", ".*", "^.*$", ".+", "^.+$", "https?://.*", "^https?://.*$"):
        with pytest.raises(ValueError, match="Overly permissive"):
            parse_cors_origin_regex(bad_regex)

    with pytest.raises(ValueError, match="Invalid CORS origin regex"):
        parse_cors_origin_regex("[unclosed")

    assert parse_cors_origin_regex("   ") is None
    assert parse_cors_origin_regex(None) is None


# ---------------------------------------------------------------------------
# 3. RFC 7807 Problem Details & Exception Mapping
# ---------------------------------------------------------------------------


class _SensitiveInputProbe(BaseModel):
    passphrase: str = Field(..., min_length=8)
    ehr_payload: str = Field(..., min_length=64)
    quantization_step: float = Field(..., ge=2.0, le=6.0)


def _build_probe_app() -> tuple[TestClient, TestClient]:
    """Creates an isolated FastAPI app with test probe routes for error handlers."""
    probe_app = create_app()

    @probe_app.get("/_probe/invalid-image")
    async def probe_invalid_image():
        raise InvalidImageFormatError("Unsupported TIFF color depth")

    @probe_app.get("/_probe/auth-failed")
    async def probe_auth_failed():
        raise AuthenticationFailedError("Internal AES-GCM failure with DoctorSecret!99")

    @probe_app.get("/_probe/capacity")
    async def probe_capacity():
        raise CapacityExceededError("Required 200000 bits, capacity 131072 bits")

    @probe_app.get("/_probe/corrupt-frame")
    async def probe_corrupt_frame():
        raise CorruptFrameHeaderError("Bad magic bytes")

    @probe_app.get("/_probe/compression-error")
    async def probe_compression_error():
        raise CompressionError("Invalid canonical Huffman table")

    @probe_app.get("/_probe/base-domain")
    async def probe_base_domain():
        raise MedCryptError("Generic domain rule violation")

    @probe_app.get("/_probe/value-error")
    async def probe_value_error():
        raise ValueError("Invalid secret parameter=DoctorSecret!99")

    @probe_app.get("/_probe/http-forbidden")
    async def probe_http_forbidden():
        raise HTTPException(status_code=403, detail="Akses tidak diizinkan.")

    @probe_app.post("/_probe/validate")
    async def probe_validate(payload: _SensitiveInputProbe):
        return {"ok": True, "step": payload.quantization_step}

    @probe_app.get("/_probe/unexpected-500")
    async def probe_unexpected_500():
        raise RuntimeError(
            "Sensitive crash: passphrase=SuperSecretPass!99 NIK=3175061904990003"
        )

    return TestClient(probe_app), TestClient(probe_app, raise_server_exceptions=False)


@pytest.mark.parametrize(
    ("path", "expected_status", "expected_slug"),
    [
        ("/_probe/invalid-image", 400, "invalid-image-format"),
        ("/_probe/auth-failed", 401, "authentication-failed"),
        ("/_probe/capacity", 413, "capacity-exceeded"),
        ("/_probe/corrupt-frame", 422, "corrupt-frame-header"),
        ("/_probe/compression-error", 422, "compression-error"),
        ("/_probe/base-domain", 400, "domain-error"),
        ("/_probe/value-error", 400, "invalid-input"),
        ("/_probe/http-forbidden", 403, "forbidden"),
    ],
)
def test_rfc7807_domain_and_http_exception_mapping(
    path: str,
    expected_status: int,
    expected_slug: str,
):
    """Domain, ValueError, and HTTP exceptions map to RFC 7807 problem+json."""
    client, _ = _build_probe_app()
    response = client.get(f"{path}?leak=ShouldNotAppearInInstance")

    assert response.status_code == expected_status
    assert response.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)

    body = response.json()
    assert set(body.keys()) == {"type", "title", "status", "detail", "instance"}
    assert body["type"] == f"https://medcrypt-vault.local/errors/{expected_slug}"
    assert body["status"] == expected_status
    assert body["instance"] == path
    assert "ShouldNotAppearInInstance" not in response.text
    assert "DoctorSecret!99" not in response.text


def test_not_found_returns_rfc7807():
    """Unknown routes return 404 in RFC 7807 application/problem+json format."""
    client = TestClient(app)
    response = client.get("/api/v1/does-not-exist")

    assert response.status_code == 404
    assert response.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
    body = response.json()
    assert body["type"] == "https://medcrypt-vault.local/errors/not-found"
    assert body["status"] == 404
    assert body["instance"] == "/api/v1/does-not-exist"


def test_request_validation_error_is_rfc7807_and_sanitizes_sensitive_input():
    """422 validation errors follow RFC 7807 and never leak sensitive field values."""
    client, _ = _build_probe_app()
    secret_pass = "Short!"
    fake_ehr = "SYNTHETIC_NIK_9999999999999999"

    response = client.post(
        "/_probe/validate",
        json={
            "passphrase": secret_pass,
            "ehr_payload": fake_ehr,
            "quantization_step": 99.0,
        },
    )

    assert response.status_code == 422
    assert response.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)

    body = response.json()
    assert body["type"] == "https://medcrypt-vault.local/errors/validation-error"
    assert body["status"] == 422
    assert body["instance"] == "/_probe/validate"
    assert isinstance(body["errors"], list)
    assert len(body["errors"]) == 3

    # Verify raw input values and sensitive payload are never echoed
    assert secret_pass not in response.text
    assert fake_ehr not in response.text
    for issue in body["errors"]:
        assert set(issue.keys()) == {"loc", "msg", "type"}
        assert "input" not in issue


def test_internal_server_error_is_sanitized_in_response_and_logs(
    caplog: pytest.LogCaptureFixture,
):
    """Unexpected 500 errors hide stack traces, secrets, and PHI in response & logs."""
    _, safe_client = _build_probe_app()

    with caplog.at_level(logging.ERROR, logger="medcrypt.api.errors"):
        response = safe_client.get("/_probe/unexpected-500")

    assert response.status_code == 500
    assert response.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)

    body = response.json()
    assert set(body.keys()) == {"type", "title", "status", "detail", "instance"}
    assert body["type"] == "https://medcrypt-vault.local/errors/internal-server-error"
    assert body["status"] == 500
    assert body["instance"] == "/_probe/unexpected-500"

    # Response must not leak secrets, NIK, exception message, or traceback
    for forbidden in ("SuperSecretPass!99", "3175061904990003", "Traceback", "RuntimeError"):
        assert forbidden not in response.text

    # Logs must also never leak secrets, NIK, or stack trace
    log_text = "\n".join(record.getMessage() for record in caplog.records)
    assert "RuntimeError" in log_text
    assert "/_probe/unexpected-500" in log_text
    assert "SuperSecretPass!99" not in log_text
    assert "3175061904990003" not in log_text
    assert all(record.exc_info is None for record in caplog.records)


# ---------------------------------------------------------------------------
# 4. Canonical Import Path & Exception Identity Consistency
# ---------------------------------------------------------------------------


def test_canonical_exception_class_identity_across_core_and_api():
    """Core modules and API error handlers reference identical exception classes."""
    assert api_errors.MedCryptError is core_exceptions.MedCryptError
    assert api_errors.AuthenticationFailedError is security_cipher.AuthenticationFailedError
    assert api_errors.AuthenticationFailedError is security_framing.AuthenticationFailedError
    assert api_errors.CorruptFrameHeaderError is security_framing.CorruptFrameHeaderError
    assert api_errors.CorruptFrameHeaderError is stego_extractor.CorruptFrameHeaderError
    assert api_errors.CapacityExceededError is stego_embedder.CapacityExceededError
    assert api_errors.InvalidImageFormatError is stego_dwt.InvalidImageFormatError
    assert api_errors.InvalidImageFormatError is metrics_quality.InvalidImageFormatError


def test_legacy_backend_cwd_import_keeps_canonical_exception_identity():
    """Importing ``main`` from ``medcrypt-vault/backend`` still resolves ``backend.*``."""
    backend_dir = Path(__file__).resolve().parent.parent
    probe_code = (
        "import main; "
        "from backend.api import errors as api_errors; "
        "from backend.core.security import cipher; "
        "assert api_errors.AuthenticationFailedError is cipher.AuthenticationFailedError; "
        "assert main.app.title == 'MedCrypt-Vault API'; "
        "print('CANONICAL_IMPORT_OK')"
    )
    proc = subprocess.run(
        [sys.executable, "-c", probe_code],
        cwd=str(backend_dir),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"stderr={proc.stderr}"
    assert "CANONICAL_IMPORT_OK" in proc.stdout

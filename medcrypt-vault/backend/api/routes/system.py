"""System health and legacy preview compression routes."""

from __future__ import annotations

from fastapi import APIRouter, Response

from backend.api.schemas.system import (
    CompressRequest,
    CompressResponse,
    MAX_COMPRESS_PREVIEW_BYTES,
    SystemHealthResponse,
)
from backend.core.compression.pipeline import compress_payload
from backend.core.exceptions import CapacityExceededError

SUPPORTED_CODECS: list[str] = [
    "Pure LZ77",
    "Canonical Huffman",
    "AES-256-GCM",
    "Haar 2D-DWT",
]

root_system_router = APIRouter(tags=["System"])
v1_system_router = APIRouter()


def _build_health_payload() -> SystemHealthResponse:
    """Constructs the standardized system health payload."""
    return SystemHealthResponse(
        status="healthy",
        service="MedCrypt-Vault Backend",
        version="1.0.0",
        api_version="v1",
        supported_codecs=list(SUPPORTED_CODECS),
    )


@root_system_router.get(
    "/health",
    response_model=SystemHealthResponse,
    summary="System Health Check",
)
async def health_check() -> SystemHealthResponse:
    """Existing root health check endpoint consumed by the local frontend."""
    return _build_health_payload()


@v1_system_router.get(
    "/system/health",
    response_model=SystemHealthResponse,
    tags=["System"],
    summary="Versioned System Health Check",
)
async def v1_health_check() -> SystemHealthResponse:
    """Versioned system health check endpoint under ``/api/v1``."""
    return _build_health_payload()


@v1_system_router.post(
    "/compress",
    response_model=CompressResponse,
    tags=["Compression"],
    summary="Preview Hybrid Compression (LZ77 + Canonical Huffman)",
)
async def compress_text(req: CompressRequest, response: Response) -> CompressResponse:
    """Compresses UTF-8 text/JSON payload using pure LZ77 + Canonical Huffman.

    Preserved for backward compatibility with the Phase 7 preview frontend.
    """
    raw_bytes = req.data.encode("utf-8")
    if not raw_bytes:
        raise ValueError("Payload cannot be empty.")
    if len(raw_bytes) > MAX_COMPRESS_PREVIEW_BYTES:
        raise CapacityExceededError(
            "Ukuran payload preview kompresi melebihi batas maksimum 1 MiB."
        )

    compressed, metrics = compress_payload(raw_bytes)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return CompressResponse(
        **metrics,
        hex_preview=compressed[:32].hex(" ").upper(),
    )

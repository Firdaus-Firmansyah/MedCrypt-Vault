"""Pydantic v2 schemas for system health and preview compression endpoints."""

from __future__ import annotations

from typing import List

from pydantic import BaseModel, ConfigDict, Field

MAX_COMPRESS_PREVIEW_CHARS: int = 1_048_576
MAX_COMPRESS_PREVIEW_BYTES: int = 1_048_576


class SystemHealthResponse(BaseModel):
    """System health metadata returned by ``GET /health`` and ``GET /api/v1/system/health``."""

    model_config = ConfigDict(extra="forbid")

    status: str = Field(..., examples=["healthy"])
    service: str = Field(..., examples=["MedCrypt-Vault Backend"])
    version: str = Field(..., examples=["1.0.0"])
    api_version: str = Field(..., examples=["v1"])
    supported_codecs: List[str] = Field(
        ...,
        examples=[["Pure LZ77", "Canonical Huffman", "AES-256-GCM", "Haar 2D-DWT"]],
    )


class CompressRequest(BaseModel):
    """Request schema for the legacy preview compression endpoint ``POST /api/v1/compress``."""

    model_config = ConfigDict(extra="forbid")

    data: str = Field(
        ...,
        min_length=1,
        max_length=MAX_COMPRESS_PREVIEW_CHARS,
        description="Non-empty UTF-8 text or JSON payload (max 1 MiB).",
    )


class CompressResponse(BaseModel):
    """Response schema for ``POST /api/v1/compress``."""

    original_size_bytes: int
    compressed_size_bytes: int
    compression_ratio: float
    space_saving_percent: float
    original_entropy: float
    compressed_entropy: float
    hex_preview: str

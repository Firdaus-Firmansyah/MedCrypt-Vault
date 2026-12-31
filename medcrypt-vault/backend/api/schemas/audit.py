"""Pydantic v2 request and response contracts for ``GET /api/v1/audit/logs`` (Phase 6).

Schema Alignment & Documentation Notes:
- Aligns directly with ``AuditRepository`` and ``AuditService`` (Stage 2).
- ``operation_type`` supports ``ENCODE``, ``DECODE``, and ``FORENSICS``.
  Note: ``FORENSICS`` is a minimal, documented extension over the initial
  ``docs/DATABASE.md`` DDL (``('ENCODE', 'DECODE')``) to allow forensic compare
  auditing without adding new columns or relations.
- Semantic distinction of ``payload_sha256``:
  - For ``ENCODE`` and ``DECODE`` (success): 64-char hex SHA-256 integrity
    checksum of the original EHR payload bytes.
  - For ``FORENSICS`` (and failed ``DECODE`` before decryption): 64-char hex
    SHA-256 integrity checksum of the analyzed stego image artifact, NOT an
    EHR payload hash.
  - SHA-256 is an integrity checksum only and is NOT claimed as standalone
    cryptographic proof of non-repudiation (which requires asymmetric digital
    signatures and trusted key management).
- Strictly enforces Zero-Plaintext output: ``extra="forbid"`` ensures no
  plaintext EHR, passphrases, or encryption keys can ever be serialized.
"""

from __future__ import annotations

from typing import Any, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.api.schemas.common import (
    ensure_finite_float,
    ensure_sha256_hex,
    ensure_strict_int,
    normalize_nullable_psnr,
)
from backend.api.services.audit_repository import AuditLogPage, AuditLogRecord
from backend.api.services.audit_service import DEFAULT_LIMIT, MAX_LIMIT

AuditOperationType = Literal["ENCODE", "DECODE", "FORENSICS"]
AuditStatusType = Literal["SUCCESS", "CAPACITY_EXCEEDED", "AUTH_FAILED", "CORRUPT_DATA"]


class AuditLogsQuerySchema(BaseModel):
    """Validated query parameters for ``GET /api/v1/audit/logs``."""

    model_config = ConfigDict(extra="forbid")

    limit: int = Field(
        default=DEFAULT_LIMIT,
        ge=1,
        le=MAX_LIMIT,
        description=f"Maximum records per page (1..{MAX_LIMIT}, default {DEFAULT_LIMIT}).",
    )
    offset: int = Field(
        default=0,
        ge=0,
        description="Number of records to skip for pagination (default 0).",
    )
    operation_type: Optional[AuditOperationType] = Field(
        default=None,
        description="Optional filter: ENCODE, DECODE, or FORENSICS.",
    )
    status: Optional[AuditStatusType] = Field(
        default=None,
        description="Optional filter: SUCCESS, CAPACITY_EXCEEDED, AUTH_FAILED, or CORRUPT_DATA.",
    )

    @field_validator("limit", "offset", mode="before")
    @classmethod
    def _strict_pagination_ints(cls, value: Any) -> int:
        return ensure_strict_int(value)


class AuditLogItemSchema(BaseModel):
    """Single Zero-Plaintext audit metadata row matching ``audit_logs``."""

    model_config = ConfigDict(extra="forbid")

    id: int = Field(..., ge=1)
    timestamp: str
    operation_type: AuditOperationType
    image_filename: str = Field(..., min_length=1, max_length=255)
    image_width: int = Field(..., ge=1)
    image_height: int = Field(..., ge=1)
    raw_payload_bytes: Optional[int] = Field(default=None, ge=0)
    compressed_payload_bytes: Optional[int] = Field(default=None, ge=0)
    compression_ratio: Optional[float] = Field(default=None, ge=0.0)
    psnr_db: Optional[float] = Field(
        default=None,
        description="PSNR in dB; null for identical images or non-quality operations.",
    )
    ssim_score: Optional[float] = Field(default=None, ge=-1.0, le=1.0)
    mse_score: Optional[float] = Field(default=None, ge=0.0)
    chi_square_p_val: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    payload_sha256: str = Field(
        ...,
        description=(
            "64-char hex SHA-256 integrity checksum: EHR payload hash for ENCODE/DECODE, "
            "or analyzed stego image artifact hash for FORENSICS."
        ),
    )
    status: AuditStatusType
    execution_time_ms: float = Field(..., ge=0.0)

    @field_validator("id", "image_width", "image_height", mode="before")
    @classmethod
    def _strict_required_ints(cls, value: Any) -> int:
        return ensure_strict_int(value)

    @field_validator("raw_payload_bytes", "compressed_payload_bytes", mode="before")
    @classmethod
    def _strict_optional_ints(cls, value: Any) -> Optional[int]:
        return None if value is None else ensure_strict_int(value)

    @field_validator("execution_time_ms", mode="before")
    @classmethod
    def _finite_duration(cls, value: Any) -> float:
        return ensure_finite_float(value, field_name="execution_time_ms")

    @field_validator("psnr_db", mode="before")
    @classmethod
    def _normalize_psnr(cls, value: Any) -> Optional[float]:
        return normalize_nullable_psnr(value)

    @field_validator(
        "compression_ratio",
        "ssim_score",
        "mse_score",
        "chi_square_p_val",
        mode="before",
    )
    @classmethod
    def _opt_finite_floats(cls, value: Any) -> Optional[float]:
        return None if value is None else ensure_finite_float(value)

    @field_validator("payload_sha256", mode="before")
    @classmethod
    def _validate_hash(cls, value: Any) -> str:
        return ensure_sha256_hex(value)

    @classmethod
    def from_record(cls, record: AuditLogRecord) -> AuditLogItemSchema:
        """Converts an ``AuditLogRecord`` from ``AuditRepository`` into a response item."""
        return cls(**record.to_dict())


class AuditLogsResponseSchema(BaseModel):
    """Paginated 200 OK response contract for ``GET /api/v1/audit/logs``."""

    model_config = ConfigDict(extra="forbid")

    status: Literal["success"] = "success"
    total: int = Field(..., ge=0)
    limit: int = Field(..., ge=1, le=MAX_LIMIT)
    offset: int = Field(..., ge=0)
    items: List[AuditLogItemSchema]

    @field_validator("total", "limit", "offset", mode="before")
    @classmethod
    def _strict_ints(cls, value: Any) -> int:
        return ensure_strict_int(value)

    @classmethod
    def from_page(cls, page: AuditLogPage) -> AuditLogsResponseSchema:
        """Converts an ``AuditLogPage`` from ``AuditService`` into an API response."""
        return cls(
            total=page.total,
            limit=page.limit,
            offset=page.offset,
            items=[AuditLogItemSchema.from_record(rec) for rec in page.items],
        )

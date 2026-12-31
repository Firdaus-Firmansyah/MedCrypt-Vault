"""Zero-Plaintext Audit Logging Service for MedCrypt-Vault (Phase 6).

Provides validated domain-facing helpers for recording pipeline encode,
pipeline extract, and forensics comparison metadata into SQLite WAL without
persisting plaintext EHR fields, passphrases, passphrase hashes, encryption
keys, or raw exception messages.
"""

from __future__ import annotations

import math
from pathlib import PurePosixPath, PureWindowsPath
import re
from typing import Optional

from backend.api.services.audit_repository import (
    AuditLogCreate,
    AuditLogPage,
    AuditLogRecord,
    AuditRepository,
    VALID_AUDIT_STATUSES,
    VALID_OPERATION_TYPES,
)

SHA256_HEX_PATTERN = re.compile(r"^[0-9a-f]{64}$")
CONTROL_CHARS_PATTERN = re.compile(r"[\x00-\x1f\x7f]")
MAX_FILENAME_LENGTH: int = 255
DEFAULT_LIMIT: int = 50
MAX_LIMIT: int = 200


def sanitize_image_filename(filename: str) -> str:
    """Extracts a safe, bounded basename without path traversal or control chars."""
    if not isinstance(filename, str):
        raise ValueError("image_filename must be a string.")
    cleaned = CONTROL_CHARS_PATTERN.sub("", filename).strip()
    # Strip both Windows and POSIX directory components
    base = PureWindowsPath(cleaned).name
    base = PurePosixPath(base).name
    base = base.strip()
    if not base or base in {".", ".."}:
        return "unknown.png"
    return base[:MAX_FILENAME_LENGTH]


def validate_sha256_hex(digest: str) -> str:
    """Validates a 64-character lowercase hexadecimal SHA-256 digest.

    Structurally prevents plaintext EHR, passphrases, or free-form error text
    from ever being stored in ``payload_sha256``.
    """
    if not isinstance(digest, str):
        raise ValueError("payload_sha256 must be a 64-character hexadecimal string.")
    normalized = digest.strip().lower()
    if not SHA256_HEX_PATTERN.fullmatch(normalized):
        raise ValueError(
            "payload_sha256 must be a valid 64-character lowercase hex SHA-256 digest."
        )
    return normalized


def _validate_positive_int(value: int, *, name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise ValueError(f"{name} must be a positive integer.")
    return value


def _validate_optional_non_negative_int(
    value: Optional[int],
    *,
    name: str,
) -> Optional[int]:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError(f"{name} must be a non-negative integer or None.")
    return value


def _validate_execution_time_ms(value: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError("execution_time_ms must be a finite non-negative number.")
    as_float = float(value)
    if not math.isfinite(as_float) or as_float < 0.0:
        raise ValueError("execution_time_ms must be a finite non-negative number.")
    return round(as_float, 4)


def _validate_optional_float(
    value: Optional[float],
    *,
    name: str,
    allow_inf_as_none: bool = False,
) -> Optional[float]:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a numeric value or None.")
    as_float = float(value)
    if math.isnan(as_float):
        raise ValueError(f"{name} must not be NaN.")
    if math.isinf(as_float):
        if allow_inf_as_none:
            return None
        raise ValueError(f"{name} must be finite.")
    return as_float


def _validate_status(status: str) -> str:
    if not isinstance(status, str) or status not in VALID_AUDIT_STATUSES:
        raise ValueError(
            f"status must be one of {sorted(VALID_AUDIT_STATUSES)}."
        )
    return status


def _validate_operation_type(operation_type: str) -> str:
    if not isinstance(operation_type, str) or operation_type not in VALID_OPERATION_TYPES:
        raise ValueError(
            f"operation_type must be one of {sorted(VALID_OPERATION_TYPES)}."
        )
    return operation_type


class AuditService:
    """High-level audit logging facade enforcing Zero-Plaintext Storage."""

    def __init__(self, repository: AuditRepository) -> None:
        self._repository = repository

    def record_encode_activity(
        self,
        *,
        image_filename: str,
        image_width: int,
        image_height: int,
        payload_sha256: str,
        status: str,
        execution_time_ms: float,
        raw_payload_bytes: Optional[int] = None,
        compressed_payload_bytes: Optional[int] = None,
        compression_ratio: Optional[float] = None,
        psnr_db: Optional[float] = None,
        ssim_score: Optional[float] = None,
        mse_score: Optional[float] = None,
        chi_square_p_val: Optional[float] = None,
    ) -> AuditLogRecord:
        """Persists technical metadata for a pipeline encode execution."""
        entry = AuditLogCreate(
            operation_type="ENCODE",
            image_filename=sanitize_image_filename(image_filename),
            image_width=_validate_positive_int(image_width, name="image_width"),
            image_height=_validate_positive_int(image_height, name="image_height"),
            raw_payload_bytes=_validate_optional_non_negative_int(
                raw_payload_bytes, name="raw_payload_bytes"
            ),
            compressed_payload_bytes=_validate_optional_non_negative_int(
                compressed_payload_bytes, name="compressed_payload_bytes"
            ),
            compression_ratio=_validate_optional_float(
                compression_ratio, name="compression_ratio"
            ),
            psnr_db=_validate_optional_float(
                psnr_db, name="psnr_db", allow_inf_as_none=True
            ),
            ssim_score=_validate_optional_float(ssim_score, name="ssim_score"),
            mse_score=_validate_optional_float(mse_score, name="mse_score"),
            chi_square_p_val=_validate_optional_float(
                chi_square_p_val, name="chi_square_p_val"
            ),
            payload_sha256=validate_sha256_hex(payload_sha256),
            status=_validate_status(status),
            execution_time_ms=_validate_execution_time_ms(execution_time_ms),
        )
        return self._repository.insert_log(entry)

    def record_extract_activity(
        self,
        *,
        image_filename: str,
        image_width: int,
        image_height: int,
        payload_sha256: str,
        status: str,
        execution_time_ms: float,
        raw_payload_bytes: Optional[int] = None,
        compressed_payload_bytes: Optional[int] = None,
        compression_ratio: Optional[float] = None,
    ) -> AuditLogRecord:
        """Persists technical metadata for a pipeline extract (decode) execution."""
        entry = AuditLogCreate(
            operation_type="DECODE",
            image_filename=sanitize_image_filename(image_filename),
            image_width=_validate_positive_int(image_width, name="image_width"),
            image_height=_validate_positive_int(image_height, name="image_height"),
            raw_payload_bytes=_validate_optional_non_negative_int(
                raw_payload_bytes, name="raw_payload_bytes"
            ),
            compressed_payload_bytes=_validate_optional_non_negative_int(
                compressed_payload_bytes, name="compressed_payload_bytes"
            ),
            compression_ratio=_validate_optional_float(
                compression_ratio, name="compression_ratio"
            ),
            payload_sha256=validate_sha256_hex(payload_sha256),
            status=_validate_status(status),
            execution_time_ms=_validate_execution_time_ms(execution_time_ms),
        )
        return self._repository.insert_log(entry)

    def record_forensics_activity(
        self,
        *,
        image_filename: str,
        image_width: int,
        image_height: int,
        artifact_sha256: str,
        status: str,
        execution_time_ms: float,
        psnr_db: Optional[float] = None,
        ssim_score: Optional[float] = None,
        mse_score: Optional[float] = None,
        chi_square_p_val: Optional[float] = None,
    ) -> AuditLogRecord:
        """Persists technical metadata for a forensic cover-vs-stego comparison.

        Uses ``artifact_sha256`` (the SHA-256 digest of the analyzed stego image)
        in ``payload_sha256`` so forensic records maintain non-repudiation without
        introducing non-standard columns.
        """
        entry = AuditLogCreate(
            operation_type="FORENSICS",
            image_filename=sanitize_image_filename(image_filename),
            image_width=_validate_positive_int(image_width, name="image_width"),
            image_height=_validate_positive_int(image_height, name="image_height"),
            psnr_db=_validate_optional_float(
                psnr_db, name="psnr_db", allow_inf_as_none=True
            ),
            ssim_score=_validate_optional_float(ssim_score, name="ssim_score"),
            mse_score=_validate_optional_float(mse_score, name="mse_score"),
            chi_square_p_val=_validate_optional_float(
                chi_square_p_val, name="chi_square_p_val"
            ),
            payload_sha256=validate_sha256_hex(artifact_sha256),
            status=_validate_status(status),
            execution_time_ms=_validate_execution_time_ms(execution_time_ms),
        )
        return self._repository.insert_log(entry)

    def get_audit_logs(
        self,
        *,
        limit: int = DEFAULT_LIMIT,
        offset: int = 0,
        operation_type: Optional[str] = None,
        status: Optional[str] = None,
    ) -> AuditLogPage:
        """Retrieves paginated and filtered audit metadata records."""
        if isinstance(limit, bool) or not isinstance(limit, int) or limit < 1 or limit > MAX_LIMIT:
            raise ValueError(f"limit must be an integer between 1 and {MAX_LIMIT}.")
        if isinstance(offset, bool) or not isinstance(offset, int) or offset < 0:
            raise ValueError("offset must be a non-negative integer.")

        validated_op = (
            _validate_operation_type(operation_type)
            if operation_type is not None
            else None
        )
        validated_status = (
            _validate_status(status) if status is not None else None
        )
        return self._repository.list_logs(
            limit=limit,
            offset=offset,
            operation_type=validated_op,
            status=validated_status,
        )

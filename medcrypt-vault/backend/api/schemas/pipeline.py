"""Pydantic v2 request and response contracts for encode/extract pipelines (Phase 6).

Aligned with ``docs/API.md`` Section 2.1–2.2 and Phase 2–5 core outputs:
- ``EncodeRequestSchema``: validates ``ehr_payload`` (preserving raw UTF-8 JSON bytes
  without re-serialization), ``passphrase`` (``SecretStr``, min 8 chars), and
  ``quantization_step`` (2.0–6.0, default 4.0).
- ``ExtractRequestSchema``: validates ``passphrase`` (``SecretStr``) and optional
  ``quantization_step`` (2.0–6.0, default 4.0) matching encode.
- Response models strictly forbid undeclared fields and never expose passphrases,
  encryption keys, salts, nonces, or raw GCM tags.
"""

from __future__ import annotations

import json
from typing import Any, Dict, Literal, Optional, Tuple

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator

from backend.api.schemas.common import (
    MIN_ENCODE_PASSPHRASE_LENGTH,
    QUANTIZATION_STEP_DEFAULT,
    QUANTIZATION_STEP_MAX,
    QUANTIZATION_STEP_MIN,
    ensure_finite_float,
    ensure_passphrase_secret,
    ensure_quantization_step,
    ensure_sha256_hex,
    ensure_strict_int,
    normalize_nullable_psnr,
)


def _reject_non_standard_json_constant(constant: str) -> Any:
    """Rejects NaN, Infinity, and -Infinity tokens inside JSON payloads."""
    raise ValueError(f"Non-standard JSON constant {constant!r} is not allowed.")


def validate_ehr_json_text(raw_text: str) -> str:
    """Validates that ``ehr_payload`` is a non-empty JSON object without modifying it.

    Accepts any valid JSON object schema (flat ``API.md``, nested ``sample_ehr_01.json``,
    or Phase 7 frontend ``PatientEhrForm``) while preserving exact original bytes.
    """
    if not isinstance(raw_text, str) or not raw_text.strip():
        raise ValueError("Payload rekam medis JSON tidak boleh kosong.")

    try:
        parsed = json.loads(
            raw_text,
            parse_constant=_reject_non_standard_json_constant,
        )
    except ValueError as exc:
        raise ValueError("Payload rekam medis harus berupa dokumen JSON yang valid.") from exc

    if not isinstance(parsed, dict) or len(parsed) == 0:
        raise ValueError("Payload rekam medis harus berupa objek JSON non-kosong.")

    return raw_text


class EncodeRequestSchema(BaseModel):
    """Validated non-file parameters for ``POST /api/v1/pipeline/encode``.

    Separated from multipart file validation and core pipeline orchestration.
    Wraps ``ehr_payload`` and ``passphrase`` in ``SecretStr`` internally so
    sensitive inputs are masked in ``repr()``/debugging while keeping exact
    raw UTF-8 bytes intact via :meth:`get_raw_ehr_bytes`.
    """

    model_config = ConfigDict(extra="forbid")

    ehr_payload: SecretStr = Field(
        ...,
        description="Raw UTF-8 JSON string of the patient EHR payload (any valid JSON object).",
    )
    passphrase: SecretStr = Field(
        ...,
        description="Doctor authorization passphrase (minimum 8 characters).",
    )
    quantization_step: float = Field(
        default=QUANTIZATION_STEP_DEFAULT,
        ge=QUANTIZATION_STEP_MIN,
        le=QUANTIZATION_STEP_MAX,
        description="2D-DWT QIM quantization step delta in [2.0, 6.0] (default: 4.0).",
    )

    @field_validator("ehr_payload", mode="before")
    @classmethod
    def _validate_ehr_payload(cls, value: Any) -> SecretStr:
        if isinstance(value, SecretStr):
            raw_text = value.get_secret_value()
        elif isinstance(value, bytes):
            try:
                raw_text = value.decode("utf-8")
            except UnicodeDecodeError as exc:
                raise ValueError("Payload JSON harus menggunakan encoding UTF-8.") from exc
        elif isinstance(value, str):
            raw_text = value
        else:
            raise ValueError("Payload rekam medis harus berupa string atau berkas JSON UTF-8.")
        return SecretStr(validate_ehr_json_text(raw_text))

    @field_validator("passphrase", mode="before")
    @classmethod
    def _validate_passphrase(cls, value: Any) -> SecretStr:
        return ensure_passphrase_secret(value, min_length=MIN_ENCODE_PASSPHRASE_LENGTH)

    @field_validator("quantization_step", mode="before")
    @classmethod
    def _validate_quant_step(cls, value: Any) -> float:
        return ensure_quantization_step(value)

    def get_raw_ehr_bytes(self) -> bytes:
        """Returns the exact original UTF-8 bytes without JSON re-serialization."""
        return self.ehr_payload.get_secret_value().encode("utf-8")

    def get_passphrase(self) -> str:
        """Returns the raw passphrase string strictly for in-memory KDF derivation."""
        return self.passphrase.get_secret_value()

    @classmethod
    def from_raw_bytes(
        cls,
        *,
        ehr_payload_bytes: bytes,
        passphrase: str,
        quantization_step: float = QUANTIZATION_STEP_DEFAULT,
    ) -> EncodeRequestSchema:
        """Constructs an ``EncodeRequestSchema`` from raw uploaded JSON file bytes."""
        return cls(
            ehr_payload=ehr_payload_bytes,  # type: ignore[arg-type]
            passphrase=passphrase,  # type: ignore[arg-type]
            quantization_step=quantization_step,
        )


class CompressionMetricsSchema(BaseModel):
    """Compression stage metrics returned by ``POST /api/v1/pipeline/encode``."""

    model_config = ConfigDict(extra="forbid")

    raw_size_bytes: int = Field(..., ge=0)
    compressed_size_bytes: int = Field(..., ge=0)
    reduction_percentage: float
    compression_ratio: float = Field(..., ge=0.0)
    payload_shannon_entropy: float = Field(..., ge=0.0, le=8.0)
    original_shannon_entropy: Optional[float] = Field(default=None, ge=0.0, le=8.0)

    @field_validator("raw_size_bytes", "compressed_size_bytes", mode="before")
    @classmethod
    def _strict_ints(cls, value: Any) -> int:
        return ensure_strict_int(value)

    @field_validator(
        "reduction_percentage",
        "compression_ratio",
        "payload_shannon_entropy",
        mode="before",
    )
    @classmethod
    def _finite_floats(cls, value: Any) -> float:
        return ensure_finite_float(value)

    @field_validator("original_shannon_entropy", mode="before")
    @classmethod
    def _opt_finite_entropy(cls, value: Any) -> Optional[float]:
        return None if value is None else ensure_finite_float(value)


class ImageQualityMetricsSchema(BaseModel):
    """Clinical image visual-fidelity metrics for ``POST /api/v1/pipeline/encode``."""

    model_config = ConfigDict(extra="forbid")

    image_dimensions: Tuple[int, int]
    mse: float = Field(..., ge=0.0)
    psnr_db: Optional[float] = Field(
        default=None,
        description="PSNR in dB, or null when cover and stego are identical (MSE=0).",
    )
    ssim: float = Field(..., ge=-1.0, le=1.0)
    clinical_verdict: str
    meets_psnr_target: Optional[bool] = None
    meets_ssim_target: Optional[bool] = None

    @field_validator("image_dimensions", mode="before")
    @classmethod
    def _validate_dims(cls, value: Any) -> Tuple[int, int]:
        if not isinstance(value, (list, tuple)) or len(value) != 2:
            raise ValueError("image_dimensions must be a 2-element [height, width] pair.")
        h = ensure_strict_int(value[0], field_name="height")
        w = ensure_strict_int(value[1], field_name="width")
        if h <= 0 or w <= 0:
            raise ValueError("image_dimensions entries must be positive integers.")
        return (h, w)

    @field_validator("mse", "ssim", mode="before")
    @classmethod
    def _finite_metrics(cls, value: Any) -> float:
        return ensure_finite_float(value)

    @field_validator("psnr_db", mode="before")
    @classmethod
    def _normalize_psnr(cls, value: Any) -> Optional[float]:
        return normalize_nullable_psnr(value)


class ForensicMetricsSummarySchema(BaseModel):
    """Chi-Square steganalysis summary embedded in the encode response."""

    model_config = ConfigDict(extra="forbid")

    chi_square_statistic: float = Field(..., ge=0.0)
    p_value: float = Field(..., ge=0.0, le=1.0)
    steganalysis_status: str
    degrees_of_freedom: Optional[int] = Field(default=None, ge=1)
    passed: Optional[bool] = None

    @field_validator("chi_square_statistic", "p_value", mode="before")
    @classmethod
    def _finite_vals(cls, value: Any) -> float:
        return ensure_finite_float(value)

    @field_validator("degrees_of_freedom", mode="before")
    @classmethod
    def _opt_df(cls, value: Any) -> Optional[int]:
        return None if value is None else ensure_strict_int(value, field_name="degrees_of_freedom")


class SecurityMetadataSchema(BaseModel):
    """Public cryptographic metadata (never contains keys, salts, nonces, or passphrases)."""

    model_config = ConfigDict(extra="forbid")

    cipher: str = Field(default="AES-256-GCM")
    kdf: str = Field(default="PBKDF2-HMAC-SHA256 (600.000 iterasi)")
    sha256_hash: str = Field(
        ...,
        description="64-char hex SHA-256 integrity checksum of original EHR payload bytes.",
    )
    header_size_bytes: int = Field(default=90, ge=90)

    @field_validator("sha256_hash", mode="before")
    @classmethod
    def _validate_hash(cls, value: Any) -> str:
        return ensure_sha256_hex(value)

    @field_validator("header_size_bytes", mode="before")
    @classmethod
    def _strict_header_size(cls, value: Any) -> int:
        return ensure_strict_int(value, field_name="header_size_bytes")


class EncodeDataSchema(BaseModel):
    """Structured data payload returned by ``POST /api/v1/pipeline/encode``."""

    model_config = ConfigDict(extra="forbid")

    stego_image_url: str = Field(..., min_length=1)
    execution_time_ms: float = Field(..., ge=0.0)
    quantization_step: float = Field(
        default=QUANTIZATION_STEP_DEFAULT,
        ge=QUANTIZATION_STEP_MIN,
        le=QUANTIZATION_STEP_MAX,
    )
    capacity_utilization_percent: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    ll_subband_unchanged: Optional[bool] = None
    compression_metrics: CompressionMetricsSchema
    image_quality_metrics: ImageQualityMetricsSchema
    forensic_metrics: ForensicMetricsSummarySchema
    security_metadata: SecurityMetadataSchema

    @field_validator("execution_time_ms", mode="before")
    @classmethod
    def _finite_duration(cls, value: Any) -> float:
        return ensure_finite_float(value, field_name="execution_time_ms")

    @field_validator("quantization_step", mode="before")
    @classmethod
    def _validate_step(cls, value: Any) -> float:
        return ensure_quantization_step(value)

    @field_validator("capacity_utilization_percent", mode="before")
    @classmethod
    def _opt_util(cls, value: Any) -> Optional[float]:
        return None if value is None else ensure_finite_float(value, field_name="capacity_utilization_percent")


class EncodeResponseSchema(BaseModel):
    """Top-level 200 OK response contract for ``POST /api/v1/pipeline/encode``."""

    model_config = ConfigDict(extra="forbid")

    status: Literal["success"] = "success"
    message: str = Field(
        default="Data rekam medis berhasil dikompresi, dienkripsi, dan disisipkan."
    )
    data: EncodeDataSchema


class ExtractRequestSchema(BaseModel):
    """Validated non-file parameters for ``POST /api/v1/pipeline/extract``.

    Includes optional ``quantization_step`` (default ``4.0``, range ``[2.0, 6.0]``)
    so extraction can match non-default delta values used during encoding.
    """

    model_config = ConfigDict(extra="forbid")

    passphrase: SecretStr = Field(
        ...,
        description="Doctor authorization passphrase used during encoding.",
    )
    quantization_step: float = Field(
        default=QUANTIZATION_STEP_DEFAULT,
        ge=QUANTIZATION_STEP_MIN,
        le=QUANTIZATION_STEP_MAX,
        description="2D-DWT QIM quantization step delta in [2.0, 6.0] (default: 4.0).",
    )

    @field_validator("passphrase", mode="before")
    @classmethod
    def _validate_passphrase(cls, value: Any) -> SecretStr:
        # Allow any non-empty passphrase on extract so short wrong passphrases fail
        # closed via AES-GCM 401 rather than leaking password policy details.
        return ensure_passphrase_secret(value, min_length=1)

    @field_validator("quantization_step", mode="before")
    @classmethod
    def _validate_quant_step(cls, value: Any) -> float:
        return ensure_quantization_step(value)

    def get_passphrase(self) -> str:
        """Returns the raw passphrase string strictly for in-memory KDF derivation."""
        return self.passphrase.get_secret_value()


class ExtractIntegritySchema(BaseModel):
    """Integrity verification flags returned only after successful extraction."""

    model_config = ConfigDict(extra="forbid")

    sha256_verified: bool
    auth_tag_verified: bool
    bit_error_rate_percent: Optional[float] = Field(
        default=None,
        ge=0.0,
        le=100.0,
        description="Measured BER (%) if reference bits were evaluated; null otherwise.",
    )
    payload_sha256: str = Field(
        ...,
        description="64-char hex SHA-256 integrity checksum verified against the MCVT header.",
    )

    @field_validator("bit_error_rate_percent", mode="before")
    @classmethod
    def _opt_ber(cls, value: Any) -> Optional[float]:
        return None if value is None else ensure_finite_float(value, field_name="bit_error_rate_percent")

    @field_validator("payload_sha256", mode="before")
    @classmethod
    def _validate_hash(cls, value: Any) -> str:
        return ensure_sha256_hex(value)


class ExtractResponseSchema(BaseModel):
    """Top-level 200 OK response contract for ``POST /api/v1/pipeline/extract``.

    Returned exclusively when cryptographic authentication (AES-GCM tag) and
    SHA-256 integrity verification succeed. Never exposes passphrases, keys,
    salts, nonces, or internal crypto state.
    """

    model_config = ConfigDict(extra="forbid")

    status: Literal["success"] = "success"
    message: str = Field(
        default="Ekstraksi dan autentikasi berhasil. Data pasien terverifikasi utuh."
    )
    execution_time_ms: float = Field(..., ge=0.0)
    integrity: ExtractIntegritySchema
    patient_record: Dict[str, Any] = Field(
        ...,
        description="Recovered patient EHR JSON object (schema-agnostic).",
    )

    @field_validator("execution_time_ms", mode="before")
    @classmethod
    def _finite_duration(cls, value: Any) -> float:
        return ensure_finite_float(value, field_name="execution_time_ms")

    @field_validator("patient_record")
    @classmethod
    def _non_empty_record(cls, value: Dict[str, Any]) -> Dict[str, Any]:
        if not value:
            raise ValueError("patient_record must not be empty on successful extraction.")
        return value

"""Shared Pydantic v2 validation helpers and security constants (Phase 6)."""

from __future__ import annotations

import math
import re
from typing import Any, Optional

from pydantic import SecretStr

QUANTIZATION_STEP_MIN: float = 2.0
QUANTIZATION_STEP_MAX: float = 6.0
QUANTIZATION_STEP_DEFAULT: float = 4.0
MIN_ENCODE_PASSPHRASE_LENGTH: int = 8
SHA256_HEX_REGEX = re.compile(r"^[0-9a-f]{64}$")


def ensure_strict_int(value: Any, *, field_name: str = "value") -> int:
    """Rejects booleans while accepting exact integers."""
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(f"{field_name} must be an integer.")
    return value


def ensure_finite_float(value: Any, *, field_name: str = "value") -> float:
    """Validates a finite numeric value, explicitly rejecting bool, NaN, and Inf."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{field_name} must be a finite number.")
    as_float = float(value)
    if not math.isfinite(as_float):
        raise ValueError(f"{field_name} must be finite (NaN/Infinity not allowed).")
    return as_float


def normalize_nullable_psnr(value: Any) -> Optional[float]:
    """Normalizes PSNR values for JSON safety: ``+inf`` -> ``None``, rejects ``NaN``/``-inf``."""
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError("psnr_db must be a numeric value or None.")
    as_float = float(value)
    if math.isnan(as_float):
        raise ValueError("psnr_db must not be NaN.")
    if math.isinf(as_float):
        if as_float > 0:
            return None
        raise ValueError("psnr_db must not be negative infinity.")
    if as_float < 0.0:
        raise ValueError("psnr_db must be non-negative.")
    return as_float


def ensure_quantization_step(value: Any) -> float:
    """Validates QIM quantization step delta within ``[2.0, 6.0]``."""
    step = ensure_finite_float(value, field_name="quantization_step")
    if step < QUANTIZATION_STEP_MIN or step > QUANTIZATION_STEP_MAX:
        raise ValueError(
            f"quantization_step must be between {QUANTIZATION_STEP_MIN} "
            f"and {QUANTIZATION_STEP_MAX}."
        )
    return step


def ensure_passphrase_secret(
    value: Any,
    *,
    min_length: int,
) -> SecretStr:
    """Validates a passphrase and wraps it in ``SecretStr`` without echoing input."""
    if isinstance(value, SecretStr):
        raw = value.get_secret_value()
    elif isinstance(value, str):
        raw = value
    else:
        raise ValueError("Passphrase tidak valid.")

    if not raw or not raw.strip() or len(raw) < min_length:
        raise ValueError(
            f"Passphrase wajib diisi dengan panjang minimal {min_length} karakter."
        )
    return SecretStr(raw)


def ensure_sha256_hex(value: Any) -> str:
    """Validates a 64-character lowercase hexadecimal SHA-256 digest."""
    if not isinstance(value, str):
        raise ValueError("SHA-256 digest must be a hexadecimal string.")
    normalized = value.strip().lower()
    if not SHA256_HEX_REGEX.fullmatch(normalized):
        raise ValueError("SHA-256 digest must be a 64-character hex string.")
    return normalized

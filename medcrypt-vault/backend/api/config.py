"""Centralized FastAPI application and security configuration (Phase 6).

Loads explicit CORS origins and API metadata from environment variables with
safe local-development defaults compliant with ``docs/SECURITY.md`` and
``skills/security.md`` (no wildcard origin paired with ``allow_credentials``).
"""

from __future__ import annotations

from dataclasses import dataclass
import os
from pathlib import Path
import re
from typing import Tuple

DEFAULT_DB_PATH: Path = (
    Path(__file__).resolve().parent.parent / "data" / "medcrypt_audit.db"
)
DEFAULT_DB_BUSY_TIMEOUT_MS: int = 5000
DEFAULT_ARTIFACTS_DIR: Path = (
    Path(__file__).resolve().parent.parent / "artifacts"
)
DEFAULT_ARTIFACT_TTL_SECONDS: int = 3600
# 32 MiB ceiling accommodates dual 15 MiB uploads (/forensics/compare) + multipart overhead
DEFAULT_MAX_REQUEST_BODY_BYTES: int = 32 * 1024 * 1024
DEFAULT_CORS_ORIGINS: Tuple[str, ...] = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
)
DEFAULT_CORS_METHODS: Tuple[str, ...] = ("GET", "POST", "OPTIONS")
DEFAULT_CORS_HEADERS: Tuple[str, ...] = (
    "Accept",
    "Authorization",
    "Content-Type",
    "X-Requested-With",
)
DEFAULT_CORS_EXPOSE_HEADERS: Tuple[str, ...] = ("Content-Disposition",)
DEFAULT_PROBLEM_TYPE_BASE_URI: str = "https://medcrypt-vault.local/errors"


def _parse_bool_env(raw_value: str | None, *, default: bool) -> bool:
    """Parses a boolean environment variable safely."""
    if raw_value is None:
        return default
    normalized = raw_value.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    raise ValueError(f"Invalid boolean environment value: {raw_value!r}")


def _parse_positive_int_env(raw_value: str | None, *, default: int, name: str) -> int:
    """Parses a positive integer environment variable safely."""
    if raw_value is None or not raw_value.strip():
        return default
    try:
        parsed = int(raw_value.strip())
    except ValueError as exc:
        raise ValueError(f"Invalid integer environment value for {name}.") from exc
    if parsed <= 0:
        raise ValueError(f"{name} must be a positive integer.")
    return parsed


def _parse_db_path(raw_path: str | None) -> Path:
    """Parses the configured SQLite database file path."""
    if raw_path is None or not raw_path.strip():
        return DEFAULT_DB_PATH
    cleaned = raw_path.strip()
    if cleaned == ":memory:":
        raise ValueError(
            "In-memory ':memory:' SQLite path is not supported for persistent WAL storage."
        )
    return Path(cleaned).expanduser()


def parse_cors_origins(raw_origins: str | None) -> Tuple[str, ...]:
    """Parses a comma-separated list of explicit CORS origins.

    Args:
        raw_origins: Comma-separated origins string from environment, or None.

    Returns:
        Tuple[str, ...]: Deduplicated tuple of normalized origin URLs.

    Raises:
        ValueError: If wildcard ``*`` is supplied or the list is empty when set.
    """
    if raw_origins is None or not raw_origins.strip():
        return DEFAULT_CORS_ORIGINS

    origins: list[str] = []
    for entry in raw_origins.split(","):
        cleaned = entry.strip().rstrip("/")
        if not cleaned:
            continue
        if cleaned == "*":
            raise ValueError(
                "Wildcard CORS origin '*' is not permitted. "
                "Configure explicit origins instead."
            )
        if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
            raise ValueError(
                f"Invalid CORS origin scheme: {cleaned!r}. "
                "Origins must start with 'http://' or 'https://'."
            )
        if cleaned not in origins:
            origins.append(cleaned)

    if not origins:
        raise ValueError("At least one valid explicit CORS origin must be configured.")

    return tuple(origins)


_DISALLOWED_CORS_REGEX_PATTERNS: frozenset[str] = frozenset(
    {
        "*",
        ".*",
        "^.*$",
        ".+",
        "^.+$",
        "https?://.*",
        "^https?://.*$",
    }
)


def parse_cors_origin_regex(raw_regex: str | None) -> str | None:
    """Parses and validates an optional CORS origin regex pattern.

    Rejects catch-all wildcard-equivalent patterns and invalid regular
    expressions so explicit-origin security guarantees in ``docs/SECURITY.md``
    remain enforced.
    """
    if raw_regex is None or not raw_regex.strip():
        return None
    cleaned = raw_regex.strip()
    if cleaned in _DISALLOWED_CORS_REGEX_PATTERNS:
        raise ValueError(
            "Overly permissive CORS origin regex is not permitted. "
            "Scope the pattern to a specific deployment domain."
        )
    try:
        re.compile(cleaned)
    except re.error as exc:
        raise ValueError(f"Invalid CORS origin regex: {exc}") from exc
    return cleaned


@dataclass(frozen=True)
class APISettings:
    """Immutable configuration settings for the MedCrypt-Vault FastAPI service."""

    app_title: str = "MedCrypt-Vault API"
    app_description: str = (
        "Medical EHR Compression & Frequency-Domain Steganography Engine"
    )
    app_version: str = "1.0.0"
    api_v1_prefix: str = "/api/v1"
    docs_url: str = "/docs"
    redoc_url: str = "/redoc"
    openapi_url: str = "/openapi.json"
    problem_type_base_uri: str = DEFAULT_PROBLEM_TYPE_BASE_URI
    cors_allowed_origins: Tuple[str, ...] = DEFAULT_CORS_ORIGINS
    cors_allow_origin_regex: str | None = None
    cors_allow_credentials: bool = True
    cors_allowed_methods: Tuple[str, ...] = DEFAULT_CORS_METHODS
    cors_allowed_headers: Tuple[str, ...] = DEFAULT_CORS_HEADERS
    cors_expose_headers: Tuple[str, ...] = DEFAULT_CORS_EXPOSE_HEADERS
    db_path: Path = DEFAULT_DB_PATH
    db_busy_timeout_ms: int = DEFAULT_DB_BUSY_TIMEOUT_MS
    artifacts_dir: Path = DEFAULT_ARTIFACTS_DIR
    artifact_ttl_seconds: int = DEFAULT_ARTIFACT_TTL_SECONDS
    max_request_body_bytes: int = DEFAULT_MAX_REQUEST_BODY_BYTES

    def __post_init__(self) -> None:
        if "*" in self.cors_allowed_origins and self.cors_allow_credentials:
            raise ValueError(
                "Wildcard '*' CORS origin cannot be combined with allow_credentials=True."
            )
        if not self.cors_allowed_origins:
            raise ValueError("cors_allowed_origins must not be empty.")
        if self.cors_allow_origin_regex is not None:
            parse_cors_origin_regex(self.cors_allow_origin_regex)
        if isinstance(self.db_busy_timeout_ms, bool) or self.db_busy_timeout_ms <= 0:
            raise ValueError("db_busy_timeout_ms must be a positive integer.")
        if isinstance(self.artifact_ttl_seconds, bool) or self.artifact_ttl_seconds <= 0:
            raise ValueError("artifact_ttl_seconds must be a positive integer.")
        if isinstance(self.max_request_body_bytes, bool) or self.max_request_body_bytes <= 0:
            raise ValueError("max_request_body_bytes must be a positive integer.")


def get_settings() -> APISettings:
    """Builds ``APISettings`` from environment variables with safe defaults.

    Supported environment variables:
        - ``MEDCRYPT_CORS_ORIGINS`` (fallback: ``CORS_ORIGINS``): Comma-separated
          explicit frontend origins.
        - ``MEDCRYPT_CORS_ALLOW_CREDENTIALS``: Boolean toggle (default: ``true``).
        - ``MEDCRYPT_PROBLEM_TYPE_BASE_URI``: Base URI for RFC 7807 ``type`` fields.
    """
    raw_origins = os.getenv("MEDCRYPT_CORS_ORIGINS")
    if raw_origins is None:
        raw_origins = os.getenv("CORS_ORIGINS")

    raw_origin_regex = os.getenv("MEDCRYPT_CORS_ORIGIN_REGEX")
    if raw_origin_regex is None:
        raw_origin_regex = os.getenv("CORS_ORIGIN_REGEX")

    allow_credentials = _parse_bool_env(
        os.getenv("MEDCRYPT_CORS_ALLOW_CREDENTIALS"),
        default=True,
    )
    problem_base = os.getenv(
        "MEDCRYPT_PROBLEM_TYPE_BASE_URI",
        DEFAULT_PROBLEM_TYPE_BASE_URI,
    ).rstrip("/")
    db_path = _parse_db_path(os.getenv("MEDCRYPT_DB_PATH"))
    busy_timeout_ms = _parse_positive_int_env(
        os.getenv("MEDCRYPT_DB_BUSY_TIMEOUT_MS"),
        default=DEFAULT_DB_BUSY_TIMEOUT_MS,
        name="MEDCRYPT_DB_BUSY_TIMEOUT_MS",
    )
    raw_artifacts_dir = os.getenv("MEDCRYPT_ARTIFACTS_DIR")
    artifacts_dir = (
        Path(raw_artifacts_dir.strip()).expanduser()
        if raw_artifacts_dir and raw_artifacts_dir.strip()
        else DEFAULT_ARTIFACTS_DIR
    )
    artifact_ttl_seconds = _parse_positive_int_env(
        os.getenv("MEDCRYPT_ARTIFACT_TTL_SECONDS"),
        default=DEFAULT_ARTIFACT_TTL_SECONDS,
        name="MEDCRYPT_ARTIFACT_TTL_SECONDS",
    )
    max_request_body_bytes = _parse_positive_int_env(
        os.getenv("MEDCRYPT_MAX_REQUEST_BODY_BYTES"),
        default=DEFAULT_MAX_REQUEST_BODY_BYTES,
        name="MEDCRYPT_MAX_REQUEST_BODY_BYTES",
    )

    return APISettings(
        problem_type_base_uri=problem_base or DEFAULT_PROBLEM_TYPE_BASE_URI,
        cors_allowed_origins=parse_cors_origins(raw_origins),
        cors_allow_origin_regex=parse_cors_origin_regex(raw_origin_regex),
        cors_allow_credentials=allow_credentials,
        db_path=db_path,
        db_busy_timeout_ms=busy_timeout_ms,
        artifacts_dir=artifacts_dir,
        artifact_ttl_seconds=artifact_ttl_seconds,
        max_request_body_bytes=max_request_body_bytes,
    )

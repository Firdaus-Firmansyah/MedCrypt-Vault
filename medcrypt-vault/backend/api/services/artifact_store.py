"""Secure Temporary PNG Artifact Store for MedCrypt-Vault (Phase 6).

Manages generated lossless PNG artifacts (stego images, amplified difference
maps, and 2D-DWT sub-band visualizations) with:
- Synthetic system-generated identifiers (never using client filenames)
- Strict regex & resolved-path containment checks preventing path traversal
- Atomic PNG writing (lossless encoding via OpenCV) and failure rollback cleanup
- TTL-based expiration cleanup treating medical/forensic visuals as sensitive
- Zero persistence of plaintext EHR, passphrases, or encryption keys
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import logging
import os
from pathlib import Path
import re
import secrets
import time
from typing import AbstractSet, Dict

import cv2
import numpy as np

from backend.core.exceptions import InvalidImageFormatError

logger = logging.getLogger("medcrypt.api.artifacts")

ARTIFACT_ID_PATTERN = re.compile(
    r"^(stego|diff|dwt)_[0-9]{8}T[0-9]{6}Z_[0-9a-f]{16}\.png$"
)

CATEGORY_URL_PREFIX: Dict[str, str] = {
    "stego": "/api/v1/download",
    "diff": "/api/v1/forensics",
    "dwt": "/api/v1/forensics",
}


class ArtifactNotFoundError(Exception):
    """Raised when a requested PNG artifact does not exist."""


class ArtifactExpiredError(Exception):
    """Raised when a stored PNG artifact has exceeded its retention TTL."""


@dataclass(frozen=True)
class StoredArtifact:
    """Metadata describing a stored lossless PNG artifact."""

    artifact_id: str
    category: str
    path: Path
    url: str
    size_bytes: int


class ArtifactStore:
    """Isolated local directory store for lossless PNG medical/forensic artifacts."""

    def __init__(
        self,
        base_dir: Path | str,
        *,
        ttl_seconds: int = 3600,
    ) -> None:
        if isinstance(ttl_seconds, bool) or ttl_seconds <= 0:
            raise ValueError("ttl_seconds must be a positive integer.")
        self._base_dir: Path = Path(base_dir).expanduser().resolve()
        self._ttl_seconds: int = int(ttl_seconds)

    @property
    def base_dir(self) -> Path:
        """Returns the resolved root directory containing stored PNG artifacts."""
        return self._base_dir

    @property
    def ttl_seconds(self) -> int:
        """Returns default retention TTL in seconds before expired cleanup."""
        return self._ttl_seconds

    def ensure_directory(self) -> None:
        """Ensures the artifact directory exists on disk."""
        self._base_dir.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def generate_artifact_id(category: str) -> str:
        """Generates a synthetic, collision-resistant PNG artifact identifier."""
        normalized = category.strip().lower()
        if normalized not in CATEGORY_URL_PREFIX:
            raise ValueError(
                f"Unsupported artifact category: {category!r}. "
                f"Expected one of {sorted(CATEGORY_URL_PREFIX)}."
            )
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        token = secrets.token_hex(8)
        return f"{normalized}_{stamp}_{token}.png"

    def resolve_artifact_path(
        self,
        artifact_id: str,
        *,
        expected_category: str | None = None,
        allowed_categories: AbstractSet[str] | None = None,
    ) -> Path:
        """Validates an artifact ID and resolves its strictly contained path.

        Prevents path traversal (``..``, ``/``, ``\\``, null bytes), rejects
        symlinks (symlink escape defense), and optionally restricts the
        artifact category prefix (e.g. ``"stego"`` for ``/download``, or
        ``{"diff", "dwt"}`` for ``/forensics/{file_id}``).

        Raises:
            ValueError: If ``artifact_id`` fails strict pattern, category,
                symlink, or containment checks.
        """
        if not isinstance(artifact_id, str):
            raise ValueError("Invalid artifact identifier.")
        match = ARTIFACT_ID_PATTERN.fullmatch(artifact_id)
        if match is None:
            raise ValueError("Invalid artifact identifier.")

        category = match.group(1)
        if expected_category is not None:
            if category != expected_category.strip().lower():
                raise ValueError("Artifact category is not permitted for this endpoint.")
        if allowed_categories is not None:
            normalized_allowed = {c.strip().lower() for c in allowed_categories}
            if category not in normalized_allowed:
                raise ValueError("Artifact category is not permitted for this endpoint.")

        raw_candidate = self._base_dir / artifact_id
        if raw_candidate.is_symlink():
            raise ValueError("Symlink artifacts are forbidden.")

        candidate = raw_candidate.resolve()
        if candidate.parent != self._base_dir:
            raise ValueError("Artifact path escapes configured artifact directory.")
        return candidate

    def save_png_artifact(
        self,
        image: np.ndarray,
        *,
        category: str,
    ) -> StoredArtifact:
        """Encodes a uint8 image as lossless PNG and writes it atomically to disk."""
        if not isinstance(image, np.ndarray) or image.dtype != np.uint8 or image.size == 0:
            raise InvalidImageFormatError(
                "Artefak citra harus berupa array NumPy uint8 yang valid."
            )

        normalized_category = category.strip().lower()
        artifact_id = self.generate_artifact_id(normalized_category)
        self.ensure_directory()

        success, encoded = cv2.imencode(
            ".png",
            image,
            [cv2.IMWRITE_PNG_COMPRESSION, 3],
        )
        if not success or encoded is None or encoded.size == 0:
            raise InvalidImageFormatError("Gagal mengkodekan artefak PNG lossless.")

        png_bytes = encoded.tobytes()
        final_path = self.resolve_artifact_path(artifact_id)
        tmp_path = self._base_dir / f".tmp_{secrets.token_hex(8)}.png"

        try:
            with open(tmp_path, "wb") as handle:
                handle.write(png_bytes)
            os.replace(tmp_path, final_path)
        except Exception:
            if tmp_path.exists():
                try:
                    tmp_path.unlink()
                except OSError:
                    pass
            raise

        url = f"{CATEGORY_URL_PREFIX[normalized_category]}/{artifact_id}"
        return StoredArtifact(
            artifact_id=artifact_id,
            category=normalized_category,
            path=final_path,
            url=url,
            size_bytes=len(png_bytes),
        )

    def read_artifact_bytes(
        self,
        artifact_id: str,
        *,
        expected_category: str | None = None,
        allowed_categories: AbstractSet[str] | None = None,
        reject_expired: bool = True,
    ) -> bytes:
        """Reads a PNG artifact after path, symlink, category, and TTL checks.

        Raises:
            ValueError: If ``artifact_id`` is invalid, wrong category, or symlink.
            ArtifactNotFoundError: If the artifact file does not exist.
            ArtifactExpiredError: If ``reject_expired`` is True and file age >= TTL
                (the expired file is deleted immediately from disk).
        """
        path = self.resolve_artifact_path(
            artifact_id,
            expected_category=expected_category,
            allowed_categories=allowed_categories,
        )
        if not path.is_file():
            raise ArtifactNotFoundError("Artefak tidak ditemukan.")

        if reject_expired:
            age_seconds = time.time() - path.stat().st_mtime
            if age_seconds >= self._ttl_seconds:
                try:
                    path.unlink()
                except OSError:
                    pass
                raise ArtifactExpiredError("Artefak sudah kedaluwarsa dan telah dihapus.")

        return path.read_bytes()

    def delete_artifact(self, artifact_id: str) -> bool:
        """Deletes a single artifact safely; returns True if a file was removed."""
        path = self.resolve_artifact_path(artifact_id)
        try:
            if path.is_file():
                path.unlink()
                return True
        except OSError as exc:
            logger.warning(
                "Failed to remove artifact during cleanup: type=%s",
                type(exc).__name__,
            )
        return False

    def cleanup_expired(self, *, max_age_seconds: int | None = None) -> int:
        """Removes stored artifacts older than ``max_age_seconds`` (default TTL)."""
        if not self._base_dir.exists():
            return 0

        ttl = self._ttl_seconds if max_age_seconds is None else int(max_age_seconds)
        if ttl < 0:
            raise ValueError("max_age_seconds must be non-negative.")

        now = time.time()
        removed = 0
        for entry in self._base_dir.iterdir():
            if not entry.is_file():
                continue
            if not (
                ARTIFACT_ID_PATTERN.fullmatch(entry.name)
                or entry.name.startswith(".tmp_")
            ):
                continue
            try:
                age = now - entry.stat().st_mtime
                if age >= ttl:
                    entry.unlink()
                    removed += 1
            except OSError:
                continue
        return removed

    def cleanup_all(self) -> int:
        """Removes all managed PNG artifacts in ``base_dir`` (safe shutdown/test helper)."""
        return self.cleanup_expired(max_age_seconds=0)

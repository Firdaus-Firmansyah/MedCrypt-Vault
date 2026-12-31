"""Reusable Upload Validation & Privacy-Safe Metadata Helpers (Phase 6).

Provides defense-in-depth validation for medical radiograph uploads and EHR JSON
uploads prior to pipeline execution:
- Early Content-Length & incremental chunked size limiting (max 15 MB images,
  max 1 MiB EHR JSON payload) so oversized uploads abort during reading rather
  than buffering unbounded payloads.
- Actual file-signature (magic bytes) verification + Pillow header inspection
  (never trusting file extensions or HTTP Content-Type alone).
- Cover image allowed formats: PNG, TIFF, BMP.
- Stego image allowed format: PNG lossless ONLY.
- Dimension and total-pixel ceiling checks BEFORE full pixel decoding to block
  decompression bombs (e.g. high-ratio compressed PNGs expanding to gigabytes).
- Privacy-preserving synthetic audit filenames (never persisting original client
  filenames that could accidentally include patient names or NIK).
- Zero PDF/DICOM parsing (strictly out of Phase 6 scope).

Multipart Temporary File Audit Note:
    Starlette's ``MultiPartParser`` defaults to ``spool_max_size = 1,048,576``
    bytes (1 MiB). Uploaded file parts exceeding 1 MiB are automatically spilled
    by Starlette's ``SpooledTemporaryFile`` to the OS temporary directory before
    route handlers execute. Because radiographs (cover/stego) can exceed 1 MiB
    (up to 15 MB), this module does NOT claim 100% RAM-only buffering for large
    image uploads. For EHR JSON payloads, capping ``MAX_EHR_PAYLOAD_BYTES`` at
    <= 1 MiB keeps JSON uploads below Starlette's spool threshold, and handlers
    must always ``await upload.close()`` in ``finally``.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import io
import secrets
from typing import BinaryIO, FrozenSet, Optional

import cv2
from fastapi import UploadFile
import numpy as np
from PIL import Image, UnidentifiedImageError

from backend.api.schemas.pipeline import validate_ehr_json_text
from backend.core.exceptions import CapacityExceededError, InvalidImageFormatError
from backend.core.steganography.dwt import MIN_IMAGE_DIMENSION

MAX_IMAGE_UPLOAD_BYTES: int = 15 * 1024 * 1024  # 15 MiB per security spec
MAX_EHR_PAYLOAD_BYTES: int = 1 * 1024 * 1024  # 1 MiB (within Starlette 1 MiB spool limit)
READ_CHUNK_SIZE_BYTES: int = 64 * 1024  # 64 KiB incremental chunks
MAX_IMAGE_DIMENSION: int = 8192
MAX_IMAGE_PIXELS: int = 25_000_000  # 25 MP ceiling against decompression bombs

# Configure Pillow's global decompression-bomb pixel ceiling once at module import
# (never mutated per request) to eliminate thread-safety race conditions under
# concurrent ``run_in_threadpool`` image validation.
Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

COVER_ALLOWED_FORMATS: FrozenSet[str] = frozenset({"png", "tiff", "bmp"})
STEGO_ALLOWED_FORMATS: FrozenSet[str] = frozenset({"png"})
VALID_UPLOAD_ROLES: FrozenSet[str] = frozenset({"cover", "stego", "forensics"})

PNG_MAGIC: bytes = b"\x89PNG\r\n\x1a\n"
TIFF_MAGIC_LE: bytes = b"II*\x00"
TIFF_MAGIC_BE: bytes = b"MM\x00*"
BMP_MAGIC: bytes = b"BM"


@dataclass(frozen=True)
class ValidatedImageUpload:
    """Validated decoded medical image plus privacy-safe technical metadata."""

    image: np.ndarray
    detected_format: str
    width: int
    height: int
    channels: int
    size_bytes: int
    sha256_hex: str
    audit_filename: str


def generate_privacy_safe_filename(role: str, detected_format: str) -> str:
    """Generates a synthetic, system-owned filename for audit metadata.

    Prevents patient names, NIK, or clinical notes embedded in a user's original
    upload filename from ever entering ``audit_logs`` or logs.
    """
    normalized_role = role.strip().lower()
    if normalized_role not in VALID_UPLOAD_ROLES:
        raise ValueError(f"Unsupported upload role: {role!r}.")

    ext_map = {"png": "png", "tiff": "tif", "bmp": "bmp"}
    ext = ext_map.get(detected_format.strip().lower())
    if ext is None:
        raise InvalidImageFormatError("Format citra tidak didukung untuk penamaan audit.")

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    token = secrets.token_hex(6)
    return f"{normalized_role}_{stamp}_{token}.{ext}"


def detect_image_format_from_magic(data: bytes) -> Optional[str]:
    """Identifies actual image container format strictly from magic bytes."""
    if len(data) >= 8 and data[:8] == PNG_MAGIC:
        return "png"
    if len(data) >= 4 and (data[:4] == TIFF_MAGIC_LE or data[:4] == TIFF_MAGIC_BE):
        return "tiff"
    if len(data) >= 26 and data[:2] == BMP_MAGIC:
        return "bmp"
    return None


def enforce_content_length_limit(
    content_length_header: Optional[str],
    *,
    max_bytes: int,
) -> None:
    """Rejects requests whose declared ``Content-Length`` already exceeds ``max_bytes``."""
    if content_length_header is None or not content_length_header.strip():
        return
    try:
        declared_size = int(content_length_header.strip())
    except ValueError:
        return
    if declared_size > max_bytes:
        raise CapacityExceededError(
            "Ukuran unggahan melebihi batas maksimum yang diizinkan.",
            details={"max_bytes": max_bytes},
        )


def read_stream_bytes_limited(
    stream: BinaryIO,
    *,
    max_bytes: int,
    chunk_size: int = READ_CHUNK_SIZE_BYTES,
) -> bytes:
    """Reads a binary stream incrementally and aborts immediately above ``max_bytes``."""
    if max_bytes <= 0:
        raise ValueError("max_bytes must be positive.")

    buffer = bytearray()
    total = 0
    while True:
        chunk = stream.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise CapacityExceededError(
                "Ukuran unggahan melebihi batas maksimum yang diizinkan.",
                details={"max_bytes": max_bytes},
            )
        buffer.extend(chunk)
    return bytes(buffer)


async def read_upload_bytes_limited(
    upload: UploadFile,
    *,
    max_bytes: int,
    chunk_size: int = READ_CHUNK_SIZE_BYTES,
) -> bytes:
    """Reads a FastAPI ``UploadFile`` in bounded chunks, aborting immediately if oversized."""
    if max_bytes <= 0:
        raise ValueError("max_bytes must be positive.")

    if upload.size is not None and upload.size > max_bytes:
        raise CapacityExceededError(
            "Ukuran unggahan melebihi batas maksimum yang diizinkan.",
            details={"max_bytes": max_bytes},
        )

    buffer = bytearray()
    total = 0
    while True:
        chunk = await upload.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise CapacityExceededError(
                "Ukuran unggahan melebihi batas maksimum yang diizinkan.",
                details={"max_bytes": max_bytes},
            )
        buffer.extend(chunk)
    return bytes(buffer)


def _inspect_image_header_safe(
    raw_bytes: bytes,
    *,
    expected_format: str,
) -> tuple[int, int]:
    """Inspects image dimensions & format via Pillow lazy header read before decoding.

    Protects against decompression bombs by relying on the module-level
    ``Image.MAX_IMAGE_PIXELS`` ceiling (configured once at import, never mutated
    per request) combined with explicit dimension and total-pixel checks before
    ``cv2.imdecode`` allocates uncompressed pixel buffers.
    """
    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            pil_format = (img.format or "").strip().lower()
            if pil_format != expected_format:
                raise InvalidImageFormatError(
                    "Signature berkas citra tidak cocok dengan struktur kontainer aktual."
                )
            width, height = img.size
            if (
                width < MIN_IMAGE_DIMENSION
                or height < MIN_IMAGE_DIMENSION
                or width > MAX_IMAGE_DIMENSION
                or height > MAX_IMAGE_DIMENSION
            ):
                raise InvalidImageFormatError(
                    f"Dimensi citra harus berada pada rentang "
                    f"{MIN_IMAGE_DIMENSION}x{MIN_IMAGE_DIMENSION} hingga "
                    f"{MAX_IMAGE_DIMENSION}x{MAX_IMAGE_DIMENSION} piksel."
                )
            if width * height > MAX_IMAGE_PIXELS:
                raise InvalidImageFormatError(
                    "Jumlah total piksel citra melebihi batas keamanan maksimum."
                )
            return int(width), int(height)
    except Image.DecompressionBombError as exc:
        raise InvalidImageFormatError(
            "Citra ditolak karena melampaui ambang batas keamanan piksel (decompression bomb)."
        ) from exc
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise InvalidImageFormatError(
            "Berkas citra rusak atau tidak dapat dibaca sebagai citra medis yang valid."
        ) from exc


def validate_and_decode_image_bytes(
    raw_bytes: bytes,
    *,
    allowed_formats: FrozenSet[str],
    role: str,
    max_bytes: int = MAX_IMAGE_UPLOAD_BYTES,
) -> ValidatedImageUpload:
    """Validates raw uploaded image bytes and decodes them into a uint8 NumPy array.

    Raises:
        CapacityExceededError: If ``raw_bytes`` exceeds ``max_bytes``.
        InvalidImageFormatError: If empty, unsupported magic bytes, decompression
            bomb, corrupt file, or unsupported bit-depth/channel count.
    """
    if not raw_bytes:
        raise InvalidImageFormatError("Berkas citra unggahan kosong.")
    if len(raw_bytes) > max_bytes:
        raise CapacityExceededError(
            "Ukuran berkas citra melebihi batas maksimum 15 MB.",
            details={"max_bytes": max_bytes},
        )

    detected_format = detect_image_format_from_magic(raw_bytes)
    if detected_format is None or detected_format not in allowed_formats:
        allowed_label = ", ".join(sorted(f.upper() for f in allowed_formats))
        raise InvalidImageFormatError(
            f"Format citra tidak valid. Format yang diizinkan: {allowed_label}."
        )

    header_width, header_height = _inspect_image_header_safe(
        raw_bytes,
        expected_format=detected_format,
    )

    encoded_buf = np.frombuffer(raw_bytes, dtype=np.uint8)
    decoded = cv2.imdecode(encoded_buf, cv2.IMREAD_UNCHANGED)
    if decoded is None or decoded.size == 0:
        raise InvalidImageFormatError("Berkas citra gagal didekode.")

    if decoded.dtype != np.uint8:
        raise InvalidImageFormatError(
            "Kedalaman bit citra harus 8-bit unsigned integer (uint8)."
        )

    if decoded.ndim == 2:
        height, width = decoded.shape
        channels = 1
    elif decoded.ndim == 3 and decoded.shape[2] == 3:
        height, width, channels = decoded.shape
    else:
        raise InvalidImageFormatError(
            "Citra harus berupa 2D grayscale (1 kanal) atau 24-bit RGB/BGR (3 kanal)."
        )

    if width != header_width or height != header_height:
        raise InvalidImageFormatError(
            "Dimensi hasil dekode tidak konsisten dengan header citra."
        )

    return ValidatedImageUpload(
        image=decoded,
        detected_format=detected_format,
        width=int(width),
        height=int(height),
        channels=int(channels),
        size_bytes=len(raw_bytes),
        sha256_hex=hashlib.sha256(raw_bytes).hexdigest(),
        audit_filename=generate_privacy_safe_filename(role, detected_format),
    )


def validate_cover_image_bytes(
    raw_bytes: bytes,
    *,
    max_bytes: int = MAX_IMAGE_UPLOAD_BYTES,
) -> ValidatedImageUpload:
    """Validates a cover radiograph upload (PNG, TIFF, or BMP; max 15 MB)."""
    return validate_and_decode_image_bytes(
        raw_bytes,
        allowed_formats=COVER_ALLOWED_FORMATS,
        role="cover",
        max_bytes=max_bytes,
    )


def validate_stego_image_bytes(
    raw_bytes: bytes,
    *,
    max_bytes: int = MAX_IMAGE_UPLOAD_BYTES,
    role: str = "stego",
) -> ValidatedImageUpload:
    """Validates a stego radiograph upload (lossless PNG ONLY; max 15 MB)."""
    return validate_and_decode_image_bytes(
        raw_bytes,
        allowed_formats=STEGO_ALLOWED_FORMATS,
        role=role,
        max_bytes=max_bytes,
    )


def validate_ehr_upload_bytes(
    raw_bytes: bytes,
    *,
    max_bytes: int = MAX_EHR_PAYLOAD_BYTES,
) -> bytes:
    """Validates an uploaded EHR JSON byte payload without re-serializing it."""
    if not raw_bytes:
        raise ValueError("Berkas payload EHR JSON tidak boleh kosong.")
    if len(raw_bytes) > max_bytes:
        raise CapacityExceededError(
            "Ukuran payload EHR melebihi batas maksimum yang diizinkan.",
            details={"max_bytes": max_bytes},
        )
    try:
        decoded_text = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ValueError("Berkas payload EHR harus menggunakan encoding UTF-8.") from exc

    validate_ehr_json_text(decoded_text)
    return raw_bytes


async def validate_cover_upload_file(
    upload: UploadFile,
    *,
    max_bytes: int = MAX_IMAGE_UPLOAD_BYTES,
) -> ValidatedImageUpload:
    """Reads and validates a FastAPI ``UploadFile`` as a cover image (PNG/TIFF/BMP)."""
    try:
        raw_bytes = await read_upload_bytes_limited(upload, max_bytes=max_bytes)
        return validate_cover_image_bytes(raw_bytes, max_bytes=max_bytes)
    finally:
        await upload.close()


async def validate_stego_upload_file(
    upload: UploadFile,
    *,
    max_bytes: int = MAX_IMAGE_UPLOAD_BYTES,
    role: str = "stego",
) -> ValidatedImageUpload:
    """Reads and validates a FastAPI ``UploadFile`` as a lossless PNG stego image."""
    try:
        raw_bytes = await read_upload_bytes_limited(upload, max_bytes=max_bytes)
        return validate_stego_image_bytes(raw_bytes, max_bytes=max_bytes, role=role)
    finally:
        await upload.close()


async def validate_ehr_upload_file(
    upload: UploadFile,
    *,
    max_bytes: int = MAX_EHR_PAYLOAD_BYTES,
) -> bytes:
    """Reads and validates a FastAPI ``UploadFile`` containing UTF-8 EHR JSON."""
    try:
        raw_bytes = await read_upload_bytes_limited(upload, max_bytes=max_bytes)
        return validate_ehr_upload_bytes(raw_bytes, max_bytes=max_bytes)
    finally:
        await upload.close()

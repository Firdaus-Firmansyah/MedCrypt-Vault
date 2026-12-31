"""Zero-Tempfile Streaming Multipart Parser with Per-Part Limits (Phase 6).

Parses ``multipart/form-data`` directly from the ASGI ``request.stream()``
using ``python_multipart.multipart.MultipartParser`` with strict per-part byte
limits enforced *before* buffering completes:
- Never uses ``tempfile.SpooledTemporaryFile`` or writes uploaded form fields
  or files (plaintext EHR, passphrase, cover image) to OS temporary files,
  even on malformed or oversized requests.
- Enforces strict part-name allowlists and per-part byte ceilings immediately
  inside ``on_part_data`` callbacks.
- Stores mutable ``bytearray`` buffers and zeroizes them via ``zeroize_buffer``
  on error and on explicit ``close()`` in route ``finally`` blocks.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, Mapping, Optional, Tuple

from fastapi import Request
from python_multipart.exceptions import MultipartParseError
from python_multipart.multipart import MultipartParser, parse_options_header

from backend.core.exceptions import CapacityExceededError
from backend.core.security import zeroize_buffer

MAX_PASSPHRASE_PART_BYTES: int = 4096
MAX_QUANT_STEP_PART_BYTES: int = 64
MAX_PART_HEADER_SIZE_BYTES: int = 4096
MAX_PART_HEADER_COUNT: int = 16


@dataclass
class ParsedMultipartForm:
    """In-memory container of validated multipart parts with safe buffer cleanup."""

    parts: Dict[str, bytearray] = field(default_factory=dict)
    content_types: Dict[str, str] = field(default_factory=dict)
    _closed: bool = False

    def get_bytes(self, name: str) -> Optional[bytes]:
        """Returns an immutable copy of a part's raw bytes, or None if missing."""
        buf = self.parts.get(name)
        return bytes(buf) if buf is not None else None

    def get_text(self, name: str) -> Optional[str]:
        """Decodes a part strictly as UTF-8 text, or returns None if missing."""
        buf = self.parts.get(name)
        if buf is None:
            return None
        try:
            return buf.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise ValueError(f"Field '{name}' harus menggunakan encoding UTF-8.") from exc

    def close(self) -> None:
        """Zeroizes all mutable part buffers and clears references."""
        if self._closed:
            return
        for buf in self.parts.values():
            zeroize_buffer(buf)
        self.parts.clear()
        self.content_types.clear()
        self._closed = True


def _extract_boundary(content_type_header: str) -> bytes:
    """Extracts and validates the multipart boundary from ``Content-Type``."""
    media_type, options = parse_options_header(content_type_header.encode("latin-1"))
    if media_type.lower() != b"multipart/form-data":
        raise ValueError("Content-Type harus berupa multipart/form-data.")
    boundary = options.get(b"boundary")
    if not boundary:
        raise ValueError("Header Content-Type multipart/form-data tidak memiliki boundary.")
    return boundary


async def parse_multipart_in_memory(
    request: Request,
    *,
    part_limits: Mapping[str, int],
    max_total_bytes: int,
) -> ParsedMultipartForm:
    """Streams and parses ``multipart/form-data`` strictly in RAM with per-part caps.

    Args:
        request: Incoming FastAPI/Starlette HTTP request.
        part_limits: Allowlisted form part names mapped to their hard byte ceiling.
        max_total_bytes: Hard cumulative byte ceiling across the raw HTTP body.

    Returns:
        ParsedMultipartForm: Parsed in-memory parts (caller must call ``close()``).

    Raises:
        ValueError: If Content-Type is not multipart/form-data, multipart syntax is
            malformed, an unexpected/duplicate part is sent, or headers are invalid.
        CapacityExceededError: If total body or any individual part exceeds its limit.
    """
    content_type = request.headers.get("content-type", "")
    boundary = _extract_boundary(content_type)

    raw_cl = request.headers.get("content-length")
    if raw_cl:
        try:
            if int(raw_cl.strip()) > max_total_bytes:
                raise CapacityExceededError(
                    "Ukuran unggahan multipart melebihi batas maksimum yang diizinkan."
                )
        except ValueError:
            pass

    form = ParsedMultipartForm()
    current_header_name = bytearray()
    current_header_value = bytearray()
    current_headers: Dict[bytes, bytes] = {}
    current_part_name: Optional[str] = None
    current_part_buf: Optional[bytearray] = None
    current_part_limit: int = 0
    finished_properly: bool = False

    def on_part_begin() -> None:
        nonlocal current_part_name, current_part_buf, current_part_limit
        current_header_name.clear()
        current_header_value.clear()
        current_headers.clear()
        current_part_name = None
        current_part_buf = None
        current_part_limit = 0

    def on_header_field(data: bytes, start: int, end: int) -> None:
        current_header_name.extend(data[start:end])

    def on_header_value(data: bytes, start: int, end: int) -> None:
        current_header_value.extend(data[start:end])

    def on_header_end() -> None:
        key = bytes(current_header_name).strip().lower()
        val = bytes(current_header_value).strip()
        current_headers[key] = val
        current_header_name.clear()
        current_header_value.clear()

    def on_headers_finished() -> None:
        nonlocal current_part_name, current_part_buf, current_part_limit
        disposition = current_headers.get(b"content-disposition")
        if not disposition:
            raise ValueError("Part multipart tidak memiliki header Content-Disposition.")
        disp_type, params = parse_options_header(disposition)
        if disp_type.lower() != b"form-data":
            raise ValueError("Content-Disposition multipart tidak valid.")

        raw_name = params.get(b"name")
        if not raw_name:
            raise ValueError("Part multipart tidak memiliki nama field.")
        try:
            name = raw_name.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise ValueError("Nama field multipart harus valid UTF-8.") from exc

        if name not in part_limits:
            raise ValueError(f"Field multipart tidak dikenali: '{name}'.")
        if name in form.parts:
            raise ValueError(f"Field multipart duplikat tidak diizinkan: '{name}'.")

        current_part_name = name
        current_part_limit = int(part_limits[name])
        current_part_buf = bytearray()
        form.parts[name] = current_part_buf

        raw_ct = current_headers.get(b"content-type")
        if raw_ct:
            form.content_types[name] = raw_ct.decode("latin-1", errors="ignore")

    def on_part_data(data: bytes, start: int, end: int) -> None:
        if current_part_buf is None:
            raise ValueError("Data part diterima sebelum header selesai.")
        chunk_len = end - start
        if len(current_part_buf) + chunk_len > current_part_limit:
            raise CapacityExceededError(
                "Ukuran part unggahan melebihi batas maksimum yang diizinkan.",
                details={"part": current_part_name, "max_bytes": current_part_limit},
            )
        current_part_buf.extend(data[start:end])

    def on_part_end() -> None:
        nonlocal current_part_name, current_part_buf, current_part_limit
        current_part_name = None
        current_part_buf = None
        current_part_limit = 0

    def on_end() -> None:
        nonlocal finished_properly
        finished_properly = True

    callbacks = {
        "on_part_begin": on_part_begin,
        "on_header_field": on_header_field,
        "on_header_value": on_header_value,
        "on_header_end": on_header_end,
        "on_headers_finished": on_headers_finished,
        "on_part_data": on_part_data,
        "on_part_end": on_part_end,
        "on_end": on_end,
    }

    parser = MultipartParser(
        boundary,
        callbacks=callbacks,
        max_size=max_total_bytes,
        max_header_count=MAX_PART_HEADER_COUNT,
        max_header_size=MAX_PART_HEADER_SIZE_BYTES,
    )

    total_read = 0
    try:
        async for chunk in request.stream():
            if not chunk:
                continue
            total_read += len(chunk)
            if total_read > max_total_bytes:
                raise CapacityExceededError(
                    "Ukuran unggahan multipart melebihi batas maksimum yang diizinkan."
                )
            parser.write(chunk)
        parser.finalize()
        if not finished_properly:
            raise ValueError("Stream multipart/form-data tidak lengkap atau rusak.")
        return form
    except (CapacityExceededError, ValueError):
        form.close()
        raise
    except MultipartParseError as exc:
        form.close()
        raise ValueError("Format multipart/form-data tidak valid atau rusak.") from exc
    except Exception:
        form.close()
        raise
    finally:
        zeroize_buffer(current_header_name)
        zeroize_buffer(current_header_value)
        current_headers.clear()

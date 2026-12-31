"""Automated tests for Phase 6 Stage 3: Pydantic v2 Schemas & Upload Validation.

Verifies:
- Encode, Extract, Forensics, and Audit request/response Pydantic v2 schemas
- Exact preservation of raw UTF-8 EHR JSON bytes across diverse JSON structures
- SecretStr masking, strict passphrase & quantization_step [2.0, 6.0] bounds
- NaN/Infinity rejection and PSNR +inf -> null strict JSON serialization
- 256-bin histogram & progressive chi_square_curve serialization
- Pagination and filter validation aligned with AuditService
- Cover (PNG/TIFF/BMP) vs Stego (lossless PNG only) magic-byte validation
- Early Content-Length & incremental chunked upload size limits + decompression bomb guard
- Privacy-safe synthetic audit filename generation
- RFC 7807 validation error sanitization and compatibility with Phase 2–5 core & Stage 2 DB
"""

from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import json
import math
from pathlib import Path
import struct
import zlib

import cv2
from fastapi import UploadFile
from fastapi.testclient import TestClient
import numpy as np
from PIL import Image
from pydantic import ValidationError
import pytest

from backend.api.schemas import (
    AuditLogItemSchema,
    AuditLogsQuerySchema,
    AuditLogsResponseSchema,
    CompressionMetricsSchema,
    EncodeDataSchema,
    EncodeRequestSchema,
    EncodeResponseSchema,
    ExtractIntegritySchema,
    ExtractRequestSchema,
    ExtractResponseSchema,
    ForensicMetricsSummarySchema,
    ForensicsCompareRequestSchema,
    ForensicsCompareResponseSchema,
    ForensicsMetricsSchema,
    HistogramComparisonSchema,
    ImageQualityMetricsSchema,
    PROBLEM_JSON_MEDIA_TYPE,
    SecurityMetadataSchema,
)
from backend.api.services.audit_repository import AuditRepository
from backend.api.services.audit_service import AuditService
from backend.api.services.database import SQLiteDatabase
from backend.api.services.upload_validation import (
    MAX_EHR_PAYLOAD_BYTES,
    MAX_IMAGE_PIXELS,
    detect_image_format_from_magic,
    enforce_content_length_limit,
    generate_privacy_safe_filename,
    read_stream_bytes_limited,
    validate_cover_image_bytes,
    validate_cover_upload_file,
    validate_ehr_upload_bytes,
    validate_stego_image_bytes,
    validate_stego_upload_file,
)
from backend.core.compression.pipeline import compress_payload, decompress_payload
from backend.core.exceptions import CapacityExceededError, InvalidImageFormatError
from backend.core.metrics import evaluate_image_quality, run_forensic_comparison
from backend.core.security import deframe_and_decrypt, encrypt_and_frame, verify_original_integrity
from backend.core.steganography import embed_payload, extract_frame
from backend.main import create_app


def _make_synthetic_image_bytes(
    fmt: str,
    *,
    width: int = 64,
    height: int = 64,
    mode: str = "L",
) -> bytes:
    """Generates a valid synthetic image encoded in memory via Pillow."""
    rng = np.random.default_rng(42)
    if mode == "L":
        arr = rng.integers(30, 220, size=(height, width), dtype=np.uint8)
    elif mode == "RGB":
        arr = rng.integers(30, 220, size=(height, width, 3), dtype=np.uint8)
    elif mode == "RGBA":
        arr = rng.integers(30, 220, size=(height, width, 4), dtype=np.uint8)
    else:
        raise ValueError(f"Unsupported synthetic mode: {mode}")

    buf = io.BytesIO()
    Image.fromarray(arr, mode=mode).save(buf, format=fmt)
    return buf.getvalue()


def _sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


# ---------------------------------------------------------------------------
# 1. Encode & Extract Request/Response Schemas
# ---------------------------------------------------------------------------


def test_valid_encode_request_preserves_exact_json_bytes_and_masks_secrets():
    """EncodeRequestSchema accepts diverse JSON shapes without re-serializing bytes."""
    # Unordered keys and intentional indentation must survive byte-for-byte
    nested_raw = '{\n  "z_meta": {"version": "1.0"},\n  "a_patient": {"id": "SYN-001"}\n}'
    flat_raw = '{"patient_id":"SYN-002","clinical_diagnosis":"Synthetic Test"}'
    frontend_raw = '{"nik":"9999000011112222","name":"Synthetic Alpha","doctor":"Dr. Test"}'

    for raw_json in (nested_raw, flat_raw, frontend_raw):
        req = EncodeRequestSchema(
            ehr_payload=raw_json,
            passphrase="SyntheticPass!2026",
        )
        assert req.quantization_step == 4.0
        assert req.get_raw_ehr_bytes() == raw_json.encode("utf-8")
        assert req.get_passphrase() == "SyntheticPass!2026"
        # SecretStr masking in repr()
        rendered = repr(req)
        assert "SyntheticPass!2026" not in rendered
        assert "SYN-001" not in rendered
        assert "9999000011112222" not in rendered

    # Raw bytes factory (for JSON UploadFile)
    raw_bytes = nested_raw.encode("utf-8")
    req_from_bytes = EncodeRequestSchema.from_raw_bytes(
        ehr_payload_bytes=raw_bytes,
        passphrase="SyntheticPass!2026",
        quantization_step=5.5,
    )
    assert req_from_bytes.get_raw_ehr_bytes() == raw_bytes
    assert req_from_bytes.quantization_step == 5.5


def test_encode_request_rejects_missing_invalid_json_passphrase_and_delta():
    """EncodeRequestSchema rejects missing fields, invalid JSON, short passphrase, and bad delta."""
    # Missing required fields
    with pytest.raises(ValidationError):
        EncodeRequestSchema()  # type: ignore[call-arg]

    # Invalid JSON payloads (malformed, empty, non-object, NaN constant, non-UTF8)
    for bad_json in ("", "   ", "{bad json", "{}", "[]", '"just a string"', '{"x": NaN}', '{"x": Infinity}'):
        with pytest.raises(ValidationError):
            EncodeRequestSchema(ehr_payload=bad_json, passphrase="SyntheticPass!2026")

    with pytest.raises(ValidationError):
        EncodeRequestSchema.from_raw_bytes(
            ehr_payload_bytes=b"\xff\xfe\x00",
            passphrase="SyntheticPass!2026",
        )

    # Invalid passphrases (< 8 chars or whitespace-only)
    for bad_pass in ("", "        ", "short7!"):
        with pytest.raises(ValidationError):
            EncodeRequestSchema(ehr_payload='{"k":"v"}', passphrase=bad_pass)

    # Out-of-bounds, bool, NaN, and Infinity quantization_step
    for bad_step in (1.99, 0.0, -4.0, 6.01, 7.0, 8.0, True, False, math.nan, math.inf, -math.inf):
        with pytest.raises(ValidationError):
            EncodeRequestSchema(
                ehr_payload='{"k":"v"}',
                passphrase="SyntheticPass!2026",
                quantization_step=bad_step,  # type: ignore[arg-type]
            )


def test_valid_encode_and_extract_response_schemas_and_strict_security():
    """EncodeResponseSchema & ExtractResponseSchema validate cleanly and forbid secret fields."""
    digest = _sha256_hex(b'{"id":"SYN-001"}')

    encode_resp = EncodeResponseSchema(
        data=EncodeDataSchema(
            stego_image_url="/api/v1/download/stego_20261231_abc123.png",
            execution_time_ms=142.35,
            quantization_step=4.0,
            capacity_utilization_percent=7.88,
            ll_subband_unchanged=True,
            compression_metrics=CompressionMetricsSchema(
                raw_size_bytes=1693,
                compressed_size_bytes=1201,
                reduction_percentage=29.06,
                compression_ratio=1.41,
                payload_shannon_entropy=7.91,
                original_shannon_entropy=4.89,
            ),
            image_quality_metrics=ImageQualityMetricsSchema(
                image_dimensions=(512, 512),
                mse=0.0392,
                psnr_db=math.inf,  # normalized to None
                ssim=0.9994,
                clinical_verdict="SANGAT BAIK (Bebas Distorsi Klinis)",
                meets_psnr_target=True,
                meets_ssim_target=True,
            ),
            forensic_metrics=ForensicMetricsSummarySchema(
                chi_square_statistic=41.23,
                degrees_of_freedom=118,
                p_value=0.884,
                steganalysis_status="LOLOS (Tidak Terdeteksi Anomali)",
                passed=True,
            ),
            security_metadata=SecurityMetadataSchema(sha256_hash=digest),
        )
    )
    # PSNR +inf must serialize as JSON null (strict JSON, no Infinity)
    assert encode_resp.data.image_quality_metrics.psnr_db is None
    parsed_json = json.loads(encode_resp.model_dump_json())
    assert parsed_json["data"]["image_quality_metrics"]["psnr_db"] is None

    # Extract request default & matching non-default quantization_step
    ext_default = ExtractRequestSchema(passphrase="SyntheticPass!2026")
    assert ext_default.quantization_step == 4.0
    ext_custom = ExtractRequestSchema(passphrase="SyntheticPass!2026", quantization_step=2.5)
    assert ext_custom.quantization_step == 2.5

    with pytest.raises(ValidationError):
        ExtractRequestSchema(passphrase="   ")
    with pytest.raises(ValidationError):
        ExtractRequestSchema(passphrase="SyntheticPass!2026", quantization_step=6.5)

    # Extract response forbids unexpected internal crypto fields
    ext_resp = ExtractResponseSchema(
        execution_time_ms=88.4,
        integrity=ExtractIntegritySchema(
            sha256_verified=True,
            auth_tag_verified=True,
            bit_error_rate_percent=None,
            payload_sha256=digest,
        ),
        patient_record={"patient_id": "SYN-001", "notes": "Synthetic test record"},
    )
    assert ext_resp.integrity.bit_error_rate_percent is None

    with pytest.raises(ValidationError):
        ExtractResponseSchema(
            execution_time_ms=10.0,
            integrity=ExtractIntegritySchema(
                sha256_verified=True,
                auth_tag_verified=True,
                payload_sha256=digest,
            ),
            patient_record={"id": "SYN-001"},
            passphrase="SHOULD_BE_FORBIDDEN",  # type: ignore[call-arg]
        )


# ---------------------------------------------------------------------------
# 2. Forensics Schema, PSNR Inf, Curve, Histogram & Core Compatibility
# ---------------------------------------------------------------------------


def test_forensics_schema_integrates_with_phase5_core_and_handles_inf_psnr():
    """ForensicsCompareResponseSchema converts real Phase 5 reports cleanly including identical images."""
    req_default = ForensicsCompareRequestSchema()
    assert req_default.amplification == 20.0
    assert req_default.curve_points == 20
    assert req_default.significance_level == 0.05

    with pytest.raises(ValidationError):
        ForensicsCompareRequestSchema(amplification=math.nan)
    with pytest.raises(ValidationError):
        ForensicsCompareRequestSchema(significance_level=math.inf)

    # Run real Phase 5 comparison on identical synthetic images (MSE=0, PSNR=+inf)
    cover = np.full((64, 64), 120, dtype=np.uint8)
    cover[::2, ::2] = 140
    report_identical = run_forensic_comparison(cover, cover.copy(), curve_points=10)
    resp_identical = ForensicsCompareResponseSchema.from_report(
        report_identical,
        difference_map_url="/api/v1/forensics/artifacts/diff_test.png",
        dwt_subband_url="/api/v1/forensics/artifacts/dwt_test.png",
        execution_time_ms=18.2,
    )
    assert resp_identical.metrics.psnr_db is None
    assert resp_identical.metrics.bit_error_rate_percent is None
    assert len(resp_identical.chi_square_curve) == 10
    assert len(resp_identical.histogram.cover) == 256
    assert len(resp_identical.histogram.stego) == 256

    # Strict JSON check (raises if NaN or Infinity ever slipped into output)
    serialized = resp_identical.model_dump_json()
    reloaded = json.loads(serialized)
    assert reloaded["metrics"]["psnr_db"] is None
    assert len(reloaded["histogram"]["cover"]) == 256
    assert len(reloaded["chi_square_curve"]) == 10


def test_forensics_rejects_nan_infinity_and_invalid_histogram_bins():
    """Numeric validators reject NaN/Inf and enforce exact 256 non-negative histogram bins."""
    with pytest.raises(ValidationError):
        ForensicsMetricsSchema(
            image_dimensions=(64, 64),
            mse=math.nan,
            psnr_db=45.0,
            ssim=0.999,
            entropy_cover=5.0,
            entropy_stego=5.0,
            entropy_difference=0.0,
            meets_psnr_target=True,
            meets_ssim_target=True,
            clinical_verdict="OK",
        )

    with pytest.raises(ValidationError):
        ForensicsMetricsSchema(
            image_dimensions=(64, 64),
            mse=0.1,
            psnr_db=-math.inf,
            ssim=0.999,
            entropy_cover=5.0,
            entropy_stego=5.0,
            entropy_difference=0.0,
            meets_psnr_target=True,
            meets_ssim_target=True,
            clinical_verdict="OK",
        )

    # Wrong bin count or negative bin count
    with pytest.raises(ValidationError):
        HistogramComparisonSchema(cover=[0] * 255, stego=[0] * 256)
    with pytest.raises(ValidationError):
        HistogramComparisonSchema(cover=[-1] + [0] * 255, stego=[0] * 256)


# ---------------------------------------------------------------------------
# 3. Audit Logs Query & Response Schema + Stage 2 Service Compatibility
# ---------------------------------------------------------------------------


def test_audit_schemas_pagination_filters_and_service_compatibility(tmp_path: Path):
    """AuditLogsQuerySchema and AuditLogsResponseSchema integrate directly with AuditService."""
    q_default = AuditLogsQuerySchema()
    assert q_default.limit == 50
    assert q_default.offset == 0
    assert q_default.operation_type is None
    assert q_default.status is None

    for bad_kwargs in (
        {"limit": 0},
        {"limit": 201},
        {"limit": True},
        {"offset": -1},
        {"operation_type": "DELETE"},
        {"status": "UNKNOWN"},
    ):
        with pytest.raises(ValidationError):
            AuditLogsQuerySchema(**bad_kwargs)

    # Verify compatibility with real SQLite WAL AuditService
    db = SQLiteDatabase(tmp_path / "schema_audit.db")
    db.initialize()
    service = AuditService(AuditRepository(db))

    service.record_encode_activity(
        image_filename=generate_privacy_safe_filename("cover", "png"),
        image_width=512,
        image_height=512,
        payload_sha256=_sha256_hex(b'{"id":"SYN-EHR"}'),
        status="SUCCESS",
        execution_time_ms=112.4,
        raw_payload_bytes=120,
        compressed_payload_bytes=84,
        compression_ratio=1.43,
        psnr_db=62.1,
        ssim_score=0.9994,
        mse_score=0.04,
        chi_square_p_val=0.99,
    )
    service.record_forensics_activity(
        image_filename=generate_privacy_safe_filename("forensics", "png"),
        image_width=512,
        image_height=512,
        artifact_sha256=_sha256_hex(b"synthetic-stego-png-bytes"),
        status="SUCCESS",
        execution_time_ms=22.0,
        psnr_db=math.inf,
        ssim_score=1.0,
        mse_score=0.0,
        chi_square_p_val=0.95,
    )

    page = service.get_audit_logs(limit=10, offset=0)
    response = AuditLogsResponseSchema.from_page(page)
    assert response.status == "success"
    assert response.total == 2
    assert len(response.items) == 2
    assert response.items[0].operation_type == "FORENSICS"
    assert response.items[0].psnr_db is None

    # Extra sensitive field forbidden on AuditLogItemSchema
    with pytest.raises(ValidationError):
        AuditLogItemSchema(
            **response.items[0].model_dump(),
            ehr_payload="FORBIDDEN",  # type: ignore[call-arg]
        )
    db.close()


# ---------------------------------------------------------------------------
# 4. Upload Validation, Magic Bytes, Size Limits, Bomb Guard & Filename Privacy
# ---------------------------------------------------------------------------


def test_cover_and_stego_magic_byte_validation():
    """Cover accepts PNG/TIFF/BMP; Stego accepts lossless PNG only; spoofed formats fail."""
    png_bytes = _make_synthetic_image_bytes("PNG", mode="L")
    tiff_bytes = _make_synthetic_image_bytes("TIFF", mode="L")
    bmp_bytes = _make_synthetic_image_bytes("BMP", mode="RGB")
    jpeg_bytes = _make_synthetic_image_bytes("JPEG", mode="RGB")
    rgba_png_bytes = _make_synthetic_image_bytes("PNG", mode="RGBA")

    assert detect_image_format_from_magic(png_bytes) == "png"
    assert detect_image_format_from_magic(tiff_bytes) == "tiff"
    assert detect_image_format_from_magic(bmp_bytes) == "bmp"
    assert detect_image_format_from_magic(jpeg_bytes) is None
    assert detect_image_format_from_magic(b"%PDF-1.7\n...") is None

    # Cover accepts PNG, TIFF, BMP
    cover_png = validate_cover_image_bytes(png_bytes)
    assert cover_png.detected_format == "png"
    assert cover_png.width == 64 and cover_png.height == 64 and cover_png.channels == 1

    cover_tiff = validate_cover_image_bytes(tiff_bytes)
    assert cover_tiff.detected_format == "tiff"

    cover_bmp = validate_cover_image_bytes(bmp_bytes)
    assert cover_bmp.detected_format == "bmp"
    assert cover_bmp.channels == 3

    # Stego accepts PNG ONLY (rejects BMP & TIFF)
    stego_png = validate_stego_image_bytes(png_bytes)
    assert stego_png.detected_format == "png"

    with pytest.raises(InvalidImageFormatError):
        validate_stego_image_bytes(bmp_bytes)
    with pytest.raises(InvalidImageFormatError):
        validate_stego_image_bytes(tiff_bytes)

    # Disguised JPEG, PDF, random garbage, empty, and RGBA 4-channel rejected
    for bad_bytes in (jpeg_bytes, b"%PDF-1.7\nfake", b"not-an-image", b"", rgba_png_bytes):
        with pytest.raises(InvalidImageFormatError):
            validate_cover_image_bytes(bad_bytes)


def test_upload_size_limits_early_and_incremental_streaming():
    """Size limits reject oversized Content-Length early and abort mid-stream before full read."""
    enforce_content_length_limit("1024", max_bytes=2048)
    with pytest.raises(CapacityExceededError):
        enforce_content_length_limit("20000000", max_bytes=15 * 1024 * 1024)

    class CountingStream(io.BytesIO):
        def __init__(self, payload: bytes) -> None:
            super().__init__(payload)
            self.bytes_read = 0

        def read(self, size: int | None = -1) -> bytes:
            chunk = super().read(size)
            self.bytes_read += len(chunk)
            return chunk

    # 1 MiB stream capped at 100 KiB with 32 KiB chunks -> aborts well before reading full stream
    stream = CountingStream(b"A" * (1024 * 1024))
    with pytest.raises(CapacityExceededError):
        read_stream_bytes_limited(stream, max_bytes=100 * 1024, chunk_size=32 * 1024)
    assert stream.bytes_read <= 128 * 1024

    # EHR JSON size ceiling (1 MiB)
    with pytest.raises(CapacityExceededError):
        validate_ehr_upload_bytes(b"{" + b" " * MAX_EHR_PAYLOAD_BYTES + b"}")


def test_decompression_bomb_pixel_limit_blocked_before_decode(
    monkeypatch: pytest.MonkeyPatch,
):
    """Oversized pixel dimensions fail during Pillow header inspection before cv2.imdecode."""
    # Valid 64x64 PNG, temporarily lower pixel limit to 1000 px to simulate decompression bomb
    png_bytes = _make_synthetic_image_bytes("PNG", width=64, height=64, mode="L")
    monkeypatch.setattr(
        "backend.api.services.upload_validation.MAX_IMAGE_PIXELS",
        1000,
    )

    def fail_if_decoded(*args, **kwargs):
        raise AssertionError("cv2.imdecode must NOT be called when header exceeds pixel limit")

    monkeypatch.setattr(cv2, "imdecode", fail_if_decoded)
    with pytest.raises(InvalidImageFormatError):
        validate_cover_image_bytes(png_bytes)


def _make_minimal_ihdr_png(width: int, height: int) -> bytes:
    """Crafts a tiny PNG header with arbitrary IHDR dimensions to test bomb rejection."""
    ihdr_data = struct.pack(">IIBBBBB", width, height, 8, 0, 0, 0, 0)
    ihdr_crc = zlib.crc32(b"IHDR" + ihdr_data) & 0xFFFFFFFF
    ihdr_chunk = struct.pack(">I", len(ihdr_data)) + b"IHDR" + ihdr_data + struct.pack(">I", ihdr_crc)
    iend_crc = zlib.crc32(b"IEND") & 0xFFFFFFFF
    iend_chunk = struct.pack(">I", 0) + b"IEND" + struct.pack(">I", iend_crc)
    return b"\x89PNG\r\n\x1a\n" + ihdr_chunk + iend_chunk


def test_pillow_max_image_pixels_configured_once_and_thread_safe_concurrently():
    """Verifies MEDIUM-01 fix: Image.MAX_IMAGE_PIXELS stays constant across concurrent validations."""
    assert Image.MAX_IMAGE_PIXELS == MAX_IMAGE_PIXELS

    valid_png = _make_synthetic_image_bytes("PNG", width=64, height=64, mode="L")
    valid_tiff = _make_synthetic_image_bytes("TIFF", width=64, height=64, mode="L")
    valid_bmp = _make_synthetic_image_bytes("BMP", width=64, height=64, mode="RGB")
    bomb_100mp_png = _make_minimal_ihdr_png(10000, 10000)  # 100 MP decompression bomb header
    over_25mp_png = _make_minimal_ihdr_png(6000, 5000)  # 30 MP (> 25 MP limit, < 8192 dim)
    corrupt_png = b"\x89PNG\r\n\x1a\ncorrupted-payload"

    # 1. Both 100 MP bomb and 30 MP header are rejected cleanly without mutating global config
    for oversized in (bomb_100mp_png, over_25mp_png, corrupt_png):
        with pytest.raises(InvalidImageFormatError):
            validate_cover_image_bytes(oversized)
        assert Image.MAX_IMAGE_PIXELS == MAX_IMAGE_PIXELS

    # 2. Normal image validates cleanly right after failed requests
    recovered = validate_cover_image_bytes(valid_png)
    assert recovered.width == 64 and recovered.height == 64
    assert Image.MAX_IMAGE_PIXELS == MAX_IMAGE_PIXELS

    # 3. Concurrent mixed valid & invalid validations across 16 threads
    observed_limits: list[int | None] = []

    def worker(idx: int) -> bool:
        observed_limits.append(Image.MAX_IMAGE_PIXELS)
        mod = idx % 5
        if mod == 0:
            res = validate_cover_image_bytes(valid_png)
            return res.detected_format == "png"
        if mod == 1:
            res = validate_cover_image_bytes(valid_tiff)
            return res.detected_format == "tiff"
        if mod == 2:
            res = validate_cover_image_bytes(valid_bmp)
            return res.detected_format == "bmp"
        if mod == 3:
            res = validate_stego_image_bytes(valid_png)
            return res.detected_format == "png"
        try:
            validate_cover_image_bytes(bomb_100mp_png if idx % 2 == 0 else over_25mp_png)
            return False
        except InvalidImageFormatError:
            return True

    with ThreadPoolExecutor(max_workers=16) as pool:
        outcomes = list(pool.map(worker, range(80)))

    assert all(outcomes)
    assert all(limit == MAX_IMAGE_PIXELS for limit in observed_limits)
    assert Image.MAX_IMAGE_PIXELS == MAX_IMAGE_PIXELS


def test_upload_file_privacy_safe_filename_hides_patient_name():
    """Original client filenames containing synthetic PHI are never stored in audit_filename."""
    png_bytes = _make_synthetic_image_bytes("PNG", width=64, height=64, mode="L")
    sensitive_original_name = "SYNTHETIC_PATIENT_ALPHA_9999000011112222_thorax.png"

    cover_upload = UploadFile(file=io.BytesIO(png_bytes), filename=sensitive_original_name)
    validated_cover = asyncio.run(validate_cover_upload_file(cover_upload))
    assert validated_cover.audit_filename.startswith("cover_")
    assert validated_cover.audit_filename.endswith(".png")
    assert "SYNTHETIC_PATIENT_ALPHA" not in validated_cover.audit_filename
    assert "9999000011112222" not in validated_cover.audit_filename

    stego_upload = UploadFile(file=io.BytesIO(png_bytes), filename=sensitive_original_name)
    validated_stego = asyncio.run(validate_stego_upload_file(stego_upload))
    assert validated_stego.audit_filename.startswith("stego_")
    assert "SYNTHETIC_PATIENT_ALPHA" not in validated_stego.audit_filename


# ---------------------------------------------------------------------------
# 5. RFC 7807 Validation Sanitization & End-to-End Core Compatibility
# ---------------------------------------------------------------------------


def test_rfc7807_sanitizes_encode_schema_validation_errors():
    """FastAPI RFC 7807 handler never echoes passphrase or EHR from EncodeRequestSchema errors."""
    probe_app = create_app()

    @probe_app.post("/_probe/encode-schema")
    async def probe_encode_schema(payload: EncodeRequestSchema):
        return {"step": payload.quantization_step}

    client = TestClient(probe_app)
    secret_pass = "Bad7!"
    fake_ehr = "SYNTHETIC_NIK_9999000011112222_INVALID_JSON"

    resp = client.post(
        "/_probe/encode-schema",
        json={
            "ehr_payload": fake_ehr,
            "passphrase": secret_pass,
            "quantization_step": 9.5,
        },
    )
    assert resp.status_code == 422
    assert resp.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
    assert secret_pass not in resp.text
    assert fake_ehr not in resp.text


def test_schemas_compatible_with_full_phase2_to_phase5_core_pipeline():
    """End-to-end check: validated upload + EncodeRequestSchema -> Core Fase 2–5 -> Response Schemas."""
    png_bytes = _make_synthetic_image_bytes("PNG", width=256, height=256, mode="L")
    validated_cover = validate_cover_image_bytes(png_bytes)

    raw_ehr_text = '{"patient_id":"SYN-E2E-01","diagnosis":"Synthetic Normal Thorax"}'
    encode_req = EncodeRequestSchema(
        ehr_payload=raw_ehr_text,
        passphrase="SyntheticPass!2026",
        quantization_step=4.0,
    )

    raw_bytes = encode_req.get_raw_ehr_bytes()
    compressed, comp_metrics = compress_payload(raw_bytes)
    frame_bytes = encrypt_and_frame(
        compressed_data=compressed,
        original_data=raw_bytes,
        passphrase=encode_req.get_passphrase(),
    )
    embed_res = embed_payload(
        validated_cover.image,
        frame_bytes,
        delta=encode_req.quantization_step,
    )
    quality = evaluate_image_quality(validated_cover.image, embed_res.stego_image)
    forensic = run_forensic_comparison(validated_cover.image, embed_res.stego_image)

    # Validate EncodeResponseSchema with real core outputs
    encode_resp = EncodeResponseSchema(
        data=EncodeDataSchema(
            stego_image_url="/api/v1/download/stego_synthetic.png",
            execution_time_ms=42.0,
            quantization_step=embed_res.quant_step,
            capacity_utilization_percent=round(embed_res.utilization_percent, 4),
            ll_subband_unchanged=embed_res.ll_unchanged,
            compression_metrics=CompressionMetricsSchema(
                raw_size_bytes=comp_metrics["original_size_bytes"],
                compressed_size_bytes=comp_metrics["compressed_size_bytes"],
                reduction_percentage=comp_metrics["space_saving_percent"],
                compression_ratio=comp_metrics["compression_ratio"],
                payload_shannon_entropy=comp_metrics["compressed_entropy"],
                original_shannon_entropy=comp_metrics["original_entropy"],
            ),
            image_quality_metrics=ImageQualityMetricsSchema(
                image_dimensions=quality.image_dimensions,
                mse=quality.mse,
                psnr_db=quality.psnr_db,
                ssim=quality.ssim,
                clinical_verdict=quality.clinical_verdict,
                meets_psnr_target=quality.meets_psnr_target,
                meets_ssim_target=quality.meets_ssim_target,
            ),
            forensic_metrics=ForensicMetricsSummarySchema(
                chi_square_statistic=forensic.stego_chi_square.chi_square_statistic,
                degrees_of_freedom=forensic.stego_chi_square.degrees_of_freedom,
                p_value=forensic.stego_chi_square.p_value,
                steganalysis_status=forensic.stego_chi_square.status,
                passed=forensic.stego_chi_square.passed,
            ),
            security_metadata=SecurityMetadataSchema(sha256_hash=_sha256_hex(raw_bytes)),
        )
    )
    assert encode_resp.data.ll_subband_unchanged is True

    # Reverse path: ExtractRequestSchema -> Core Fase 4/3/2 -> ExtractResponseSchema
    extract_req = ExtractRequestSchema(
        passphrase="SyntheticPass!2026",
        quantization_step=4.0,
    )
    extracted_frame, _ = extract_frame(embed_res.stego_image, delta=extract_req.quantization_step)
    decrypted_compressed, header = deframe_and_decrypt(extracted_frame, extract_req.get_passphrase())
    recovered_bytes = decompress_payload(decrypted_compressed)
    assert recovered_bytes == raw_bytes
    verify_original_integrity(recovered_bytes, header)

    extract_resp = ExtractResponseSchema(
        execution_time_ms=35.0,
        integrity=ExtractIntegritySchema(
            sha256_verified=True,
            auth_tag_verified=True,
            bit_error_rate_percent=0.0,
            payload_sha256=header.sha256_hash.hex(),
        ),
        patient_record=json.loads(recovered_bytes.decode("utf-8")),
    )
    assert extract_resp.patient_record == {"patient_id": "SYN-E2E-01", "diagnosis": "Synthetic Normal Thorax"}

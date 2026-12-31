"""Automated tests for Phase 6 Stage 4: Pipeline, Forensics & Artifact Services.

Verifies:
- Successful encode pipeline using synthetic medical radiograph & EHR JSON
- Encode -> lossless PNG -> extract roundtrip with exact byte & SHA-256 verification
- Non-default quantization_step (2.5 & 6.0) roundtrip and mismatch rejection
- Wrong passphrase rejection (fail-closed, zero plaintext, no fabricated hash)
- Corrupt frame & tampered stego image rejection
- Capacity exceeded error + failed audit persistence + zero orphaned artifacts
- Invalid JSON & invalid cover/stego image rejection
- Actual forensics comparison metrics, curve, histogram, diff/DWT PNG artifacts, & identical-image PSNR=null
- ArtifactStore synthetic naming, path traversal protection, TTL cleanup, and rollback cleanup on failure
- Zero leakage of synthetic EHR/passphrase to SQLite DB, WAL, artifact files, or logs
- Pre-parsing ASGI RequestBodySizeLimitMiddleware (RFC 7807 413)
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import os
from pathlib import Path
import time

import cv2
from fastapi.testclient import TestClient
import numpy as np
from PIL import Image
from pydantic import ValidationError
import pytest

from backend.api.config import APISettings
from backend.api.schemas import (
    EncodeRequestSchema,
    ExtractRequestSchema,
    ForensicsCompareRequestSchema,
    PROBLEM_JSON_MEDIA_TYPE,
)
from backend.api.services.artifact_store import ARTIFACT_ID_PATTERN, ArtifactStore
from backend.api.services.audit_repository import AuditRepository
from backend.api.services.audit_service import AuditService
from backend.api.services.database import AuditDatabaseError, SQLiteDatabase
from backend.api.services.forensics_service import ForensicsService
from backend.api.services.pipeline_service import PipelineService
from backend.core.exceptions import (
    AuthenticationFailedError,
    CapacityExceededError,
    CorruptFrameHeaderError,
    InvalidImageFormatError,
)
from backend.main import create_app

SAMPLE_XRAY_PATH = (
    Path(__file__).resolve().parent.parent
    / "sample_data"
    / "medical_images"
    / "chest_xray_512.png"
)


def _make_synthetic_png_bytes(width: int = 256, height: int = 256, *, seed: int = 7) -> bytes:
    rng = np.random.default_rng(seed)
    arr = rng.integers(30, 220, size=(height, width), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode="L").save(buf, format="PNG")
    return buf.getvalue()


def _make_synthetic_bmp_bytes(width: int = 64, height: int = 64) -> bytes:
    rng = np.random.default_rng(9)
    arr = rng.integers(30, 220, size=(height, width, 3), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode="RGB").save(buf, format="BMP")
    return buf.getvalue()


def _build_services(
    tmp_path: Path,
) -> tuple[SQLiteDatabase, AuditService, ArtifactStore, PipelineService, ForensicsService]:
    db = SQLiteDatabase(tmp_path / "stage4_audit.db")
    db.initialize()
    audit_service = AuditService(AuditRepository(db))
    artifact_store = ArtifactStore(tmp_path / "artifacts", ttl_seconds=3600)
    pipeline_service = PipelineService(
        audit_service=audit_service,
        artifact_store=artifact_store,
    )
    forensics_service = ForensicsService(
        audit_service=audit_service,
        artifact_store=artifact_store,
    )
    return db, audit_service, artifact_store, pipeline_service, forensics_service


# ---------------------------------------------------------------------------
# 1. Full Encode -> Stego PNG -> Extract Roundtrip & SHA-256 Verification
# ---------------------------------------------------------------------------


def test_encode_and_extract_roundtrip_on_synthetic_chest_xray(tmp_path: Path):
    """Full encode -> persisted PNG -> extract preserves JSON & SHA-256 with real metrics."""
    db, audit_service, artifact_store, pipeline_service, _ = _build_services(tmp_path)
    cover_bytes = SAMPLE_XRAY_PATH.read_bytes()

    # Synthetic EHR with intentional formatting to confirm zero re-serialization
    synthetic_ehr_text = (
        '{\n'
        '  "patient_id": "SYN-PX-2026-001",\n'
        '  "patient_name": "SYNTHETIC_PATIENT_ALPHA",\n'
        '  "nik": "9999000011112222",\n'
        '  "clinical_diagnosis": "Synthetic normal thorax reference test",\n'
        '  "prescription": [{"medicine": "Synthetic Placebo 500mg", "dosage": "1x1"}]\n'
        '}'
    )
    raw_ehr_bytes = synthetic_ehr_text.encode("utf-8")
    expected_sha256 = hashlib.sha256(raw_ehr_bytes).hexdigest()
    passphrase = "SyntheticDoctorPass!2026"

    encode_resp = pipeline_service.encode(
        cover_image_bytes=cover_bytes,
        request=EncodeRequestSchema(
            ehr_payload=synthetic_ehr_text,
            passphrase=passphrase,
            quantization_step=4.0,
        ),
    )

    assert encode_resp.status == "success"
    assert encode_resp.data.execution_time_ms > 0.0
    assert encode_resp.data.quantization_step == 4.0
    assert encode_resp.data.ll_subband_unchanged is True
    assert encode_resp.data.security_metadata.sha256_hash == expected_sha256
    assert encode_resp.data.image_quality_metrics.psnr_db is not None
    assert encode_resp.data.image_quality_metrics.psnr_db >= 40.0
    assert encode_resp.data.image_quality_metrics.ssim >= 0.990
    assert encode_resp.data.forensic_metrics.p_value > 0.05

    # Read stored lossless PNG artifact back from disk
    stego_artifact_id = encode_resp.data.stego_image_url.rsplit("/", 1)[-1]
    assert ARTIFACT_ID_PATTERN.fullmatch(stego_artifact_id)
    stego_png_bytes = artifact_store.read_artifact_bytes(stego_artifact_id)
    assert stego_png_bytes.startswith(b"\x89PNG\r\n\x1a\n")

    # Extract back from stored PNG
    extract_resp = pipeline_service.extract(
        stego_image_bytes=stego_png_bytes,
        request=ExtractRequestSchema(passphrase=passphrase, quantization_step=4.0),
    )

    assert extract_resp.status == "success"
    assert extract_resp.execution_time_ms > 0.0
    assert extract_resp.integrity.sha256_verified is True
    assert extract_resp.integrity.auth_tag_verified is True
    assert extract_resp.integrity.payload_sha256 == expected_sha256
    # BER must NOT be fabricated when external reference bits are unavailable
    assert extract_resp.integrity.bit_error_rate_percent is None
    assert extract_resp.patient_record == json.loads(synthetic_ehr_text)

    # Verify both ENCODE SUCCESS and DECODE SUCCESS were audited
    logs = audit_service.get_audit_logs(limit=10)
    assert logs.total == 2
    assert {item.operation_type for item in logs.items} == {"ENCODE", "DECODE"}
    assert all(item.status == "SUCCESS" for item in logs.items)
    assert all(item.payload_sha256 == expected_sha256 for item in logs.items)
    db.close()


@pytest.mark.parametrize("delta", [2.5, 6.0])
def test_non_default_quantization_step_roundtrip_and_mismatch_failure(
    tmp_path: Path,
    delta: float,
):
    """Non-default quantization_step succeeds when matched and fails when mismatched."""
    db, _, artifact_store, pipeline_service, _ = _build_services(tmp_path)
    cover_bytes = _make_synthetic_png_bytes(256, 256)
    ehr = '{"patient_id":"SYN-DELTA","note":"Non-default delta roundtrip test"}'
    passphrase = "SyntheticDoctorPass!2026"

    encode_resp = pipeline_service.encode(
        cover_image_bytes=cover_bytes,
        request=EncodeRequestSchema(
            ehr_payload=ehr,
            passphrase=passphrase,
            quantization_step=delta,
        ),
    )
    assert encode_resp.data.quantization_step == delta

    stego_id = encode_resp.data.stego_image_url.rsplit("/", 1)[-1]
    stego_bytes = artifact_store.read_artifact_bytes(stego_id)

    # Matching delta recovers exact payload
    extract_ok = pipeline_service.extract(
        stego_image_bytes=stego_bytes,
        request=ExtractRequestSchema(passphrase=passphrase, quantization_step=delta),
    )
    assert extract_ok.patient_record == json.loads(ehr)

    # Mismatched delta fails cleanly
    wrong_delta = 4.0 if delta != 4.0 else 2.0
    with pytest.raises((CorruptFrameHeaderError, AuthenticationFailedError)):
        pipeline_service.extract(
            stego_image_bytes=stego_bytes,
            request=ExtractRequestSchema(passphrase=passphrase, quantization_step=wrong_delta),
        )
    db.close()


# ---------------------------------------------------------------------------
# 2. Negative Security Cases: Wrong Passphrase, Tampered Image, Corrupt Frame,
#    Capacity Exceeded, Invalid JSON & Invalid Image
# ---------------------------------------------------------------------------


def test_wrong_passphrase_and_tampered_image_fail_closed_without_fake_hash(
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
):
    """Wrong passphrase and tampered stego fail closed without leaking secrets or faking hashes."""
    db, audit_service, artifact_store, pipeline_service, _ = _build_services(tmp_path)
    cover_bytes = _make_synthetic_png_bytes(256, 256)
    ehr = '{"patient_id":"SYN-TAMPER","diagnosis":"Synthetic Secret"}'
    good_pass = "SyntheticDoctorPass!2026"
    wrong_pass = "WrongDoctorPass!9999"

    encode_resp = pipeline_service.encode(
        cover_image_bytes=cover_bytes,
        request=EncodeRequestSchema(ehr_payload=ehr, passphrase=good_pass),
    )
    stego_id = encode_resp.data.stego_image_url.rsplit("/", 1)[-1]
    stego_bytes = artifact_store.read_artifact_bytes(stego_id)
    assert audit_service.get_audit_logs().total == 1

    # 1. Wrong passphrase -> AuthenticationFailedError, no fabricated hash row added
    with caplog.at_level(logging.WARNING, logger="medcrypt.api.pipeline"):
        with pytest.raises(AuthenticationFailedError):
            pipeline_service.extract(
                stego_image_bytes=stego_bytes,
                request=ExtractRequestSchema(passphrase=wrong_pass),
            )
    assert audit_service.get_audit_logs().total == 1
    assert wrong_pass not in caplog.text
    assert "Synthetic Secret" not in caplog.text

    # 2. Tampered stego pixels -> CorruptFrameHeaderError or AuthenticationFailedError
    decoded = cv2.imdecode(np.frombuffer(stego_bytes, dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    tampered = decoded.copy()
    tampered[0:32, 0:32] = np.clip(tampered[0:32, 0:32].astype(np.int16) + 40, 0, 255).astype(np.uint8)
    ok, enc = cv2.imencode(".png", tampered)
    assert ok
    with pytest.raises((CorruptFrameHeaderError, AuthenticationFailedError)):
        pipeline_service.extract(
            stego_image_bytes=enc.tobytes(),
            request=ExtractRequestSchema(passphrase=good_pass),
        )

    # 3. Plain unembedded PNG -> CorruptFrameHeaderError
    with pytest.raises(CorruptFrameHeaderError):
        pipeline_service.extract(
            stego_image_bytes=cover_bytes,
            request=ExtractRequestSchema(passphrase=good_pass),
        )
    # Still only the 1 legitimate ENCODE row — zero fabricated hashes
    assert audit_service.get_audit_logs().total == 1
    db.close()


def test_capacity_exceeded_records_audit_failure_and_leaves_zero_artifacts(tmp_path: Path):
    """Oversized payload raises CapacityExceededError, logs real hash failure, and saves no PNG."""
    db, audit_service, artifact_store, pipeline_service, _ = _build_services(tmp_path)
    # 64x64 image has only 2048 LH+HL coefficients = 256 bytes total capacity
    tiny_cover = _make_synthetic_png_bytes(64, 64)
    # High-entropy synthetic values so compressed frame exceeds 256 bytes
    rng = np.random.default_rng(123)
    incompressible = "".join(chr(65 + int(x)) for x in rng.integers(0, 26, size=1200))
    big_ehr = json.dumps({"patient_id": "SYN-BIG", "blob": incompressible})
    expected_hash = hashlib.sha256(big_ehr.encode("utf-8")).hexdigest()

    with pytest.raises(CapacityExceededError):
        pipeline_service.encode(
            cover_image_bytes=tiny_cover,
            request=EncodeRequestSchema(
                ehr_payload=big_ehr,
                passphrase="SyntheticDoctorPass!2026",
            ),
        )

    # Failed encode was audited with real EHR SHA-256 and status=CAPACITY_EXCEEDED
    logs = audit_service.get_audit_logs(status="CAPACITY_EXCEEDED")
    assert logs.total == 1
    assert logs.items[0].operation_type == "ENCODE"
    assert logs.items[0].payload_sha256 == expected_hash
    # Zero orphaned PNG artifacts left behind
    assert not artifact_store.base_dir.exists() or list(artifact_store.base_dir.iterdir()) == []
    db.close()


def test_invalid_json_and_invalid_image_rejected(tmp_path: Path):
    """Malformed JSON and invalid cover/stego images fail cleanly before pipeline execution."""
    db, _, _, pipeline_service, _ = _build_services(tmp_path)

    with pytest.raises(ValidationError):
        EncodeRequestSchema(ehr_payload="{invalid-json", passphrase="SyntheticDoctorPass!2026")

    valid_req = EncodeRequestSchema(
        ehr_payload='{"patient_id":"SYN-IMG"}',
        passphrase="SyntheticDoctorPass!2026",
    )
    with pytest.raises(InvalidImageFormatError):
        pipeline_service.encode(cover_image_bytes=b"%PDF-1.7-fake", request=valid_req)

    # Non-PNG (BMP) must be rejected for extract
    bmp_bytes = _make_synthetic_bmp_bytes(64, 64)
    with pytest.raises(InvalidImageFormatError):
        pipeline_service.extract(
            stego_image_bytes=bmp_bytes,
            request=ExtractRequestSchema(passphrase="SyntheticDoctorPass!2026"),
        )
    db.close()


# ---------------------------------------------------------------------------
# 3. Forensics Service (Actual Metrics, Identical Images, Visual Artifacts)
# ---------------------------------------------------------------------------


def test_forensics_service_actual_metrics_and_identical_image_psnr_null(tmp_path: Path):
    """ForensicsService computes actual metrics, saves diff/DWT PNGs, and audits FORENSICS."""
    db, audit_service, artifact_store, pipeline_service, forensics_service = _build_services(
        tmp_path
    )
    cover_bytes = SAMPLE_XRAY_PATH.read_bytes()
    encode_resp = pipeline_service.encode(
        cover_image_bytes=cover_bytes,
        request=EncodeRequestSchema(
            ehr_payload='{"patient_id":"SYN-FORENSIC-1","notes":"Synthetic comparison"}',
            passphrase="SyntheticDoctorPass!2026",
        ),
    )
    stego_id = encode_resp.data.stego_image_url.rsplit("/", 1)[-1]
    stego_bytes = artifact_store.read_artifact_bytes(stego_id)

    # 1. Real cover vs stego comparison
    forensics_resp = forensics_service.compare(
        cover_image_bytes=cover_bytes,
        stego_image_bytes=stego_bytes,
        request=ForensicsCompareRequestSchema(amplification=20.0, curve_points=10),
    )
    assert forensics_resp.status == "success"
    assert forensics_resp.execution_time_ms > 0.0
    assert forensics_resp.metrics.mse > 0.0
    assert forensics_resp.metrics.psnr_db is not None
    assert forensics_resp.metrics.psnr_db >= 40.0
    assert forensics_resp.metrics.ssim >= 0.990
    assert forensics_resp.metrics.bit_error_rate_percent is None
    assert len(forensics_resp.chi_square_curve) == 10
    assert len(forensics_resp.histogram.cover) == 256
    assert len(forensics_resp.histogram.stego) == 256

    diff_id = forensics_resp.visualization_urls.difference_map_url.rsplit("/", 1)[-1]
    dwt_id = forensics_resp.visualization_urls.dwt_subband_url.rsplit("/", 1)[-1]
    assert artifact_store.read_artifact_bytes(diff_id).startswith(b"\x89PNG\r\n\x1a\n")
    assert artifact_store.read_artifact_bytes(dwt_id).startswith(b"\x89PNG\r\n\x1a\n")

    # 2. Identical images -> PSNR infinity normalized to None (valid strict JSON)
    identical_resp = forensics_service.compare(
        cover_image_bytes=cover_bytes,
        stego_image_bytes=cover_bytes,
        request=ForensicsCompareRequestSchema(curve_points=5),
    )
    assert identical_resp.metrics.mse == 0.0
    assert identical_resp.metrics.psnr_db is None
    assert json.loads(identical_resp.model_dump_json())["metrics"]["psnr_db"] is None

    # Verify FORENSICS rows in audit_logs store stego artifact SHA-256
    forensic_logs = audit_service.get_audit_logs(operation_type="FORENSICS")
    assert forensic_logs.total == 2
    assert forensic_logs.items[1].payload_sha256 == hashlib.sha256(stego_bytes).hexdigest()
    db.close()


# ---------------------------------------------------------------------------
# 4. ArtifactStore Security, Path Traversal & Rollback Cleanup on Failure
# ---------------------------------------------------------------------------


def test_artifact_store_path_traversal_protection_and_ttl_cleanup(tmp_path: Path):
    """ArtifactStore rejects traversal attacks and removes expired artifacts cleanly."""
    store = ArtifactStore(tmp_path / "artifacts", ttl_seconds=60)
    img = np.full((32, 32), 100, dtype=np.uint8)
    stored = store.save_png_artifact(img, category="stego")

    assert stored.path.parent == store.base_dir
    assert ARTIFACT_ID_PATTERN.fullmatch(stored.artifact_id)

    for malicious in (
        "../secret.png",
        "..\\secret.png",
        "subdir/stego_20261231T150000Z_0123456789abcdef.png",
        "stego_20261231T150000Z_0123456789abcdef.png\x00.txt",
        "arbitrary_client_name.png",
        "/etc/passwd",
    ):
        with pytest.raises(ValueError):
            store.resolve_artifact_path(malicious)

    # Backdate mtime to test TTL expiration cleanup
    old_time = time.time() - 120
    os.utime(stored.path, (old_time, old_time))
    removed = store.cleanup_expired(max_age_seconds=60)
    assert removed == 1
    assert not stored.path.exists()


def test_artifact_rollback_cleanup_when_audit_persistence_fails(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    """If audit DB fails after PNG save, encode & forensics clean up generated PNGs immediately."""
    db, audit_service, artifact_store, pipeline_service, forensics_service = _build_services(
        tmp_path
    )
    cover_bytes = _make_synthetic_png_bytes(256, 256)

    def fail_audit(*args, **kwargs):
        raise AuditDatabaseError("Simulated DB write outage")

    # 1. Encode failure cleanup
    monkeypatch.setattr(audit_service, "record_encode_activity", fail_audit)
    with pytest.raises(AuditDatabaseError):
        pipeline_service.encode(
            cover_image_bytes=cover_bytes,
            request=EncodeRequestSchema(
                ehr_payload='{"patient_id":"SYN-ROLLBACK"}',
                passphrase="SyntheticDoctorPass!2026",
            ),
        )
    assert list(artifact_store.base_dir.iterdir()) == []

    # 2. Forensics failure cleanup (must delete BOTH diff and dwt PNGs)
    monkeypatch.setattr(audit_service, "record_forensics_activity", fail_audit)
    with pytest.raises(AuditDatabaseError):
        forensics_service.compare(
            cover_image_bytes=cover_bytes,
            stego_image_bytes=cover_bytes,
        )
    assert list(artifact_store.base_dir.iterdir()) == []
    db.close()


# ---------------------------------------------------------------------------
# 5. Zero Leakage Audit (DB, WAL, Artifacts, Logs) & Pre-Parsing Size Guard
# ---------------------------------------------------------------------------


def test_zero_plaintext_or_credential_leakage_across_db_wal_artifacts_and_logs(
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
):
    """Synthetic EHR & passphrase must not appear in DB, WAL, artifact files/names, or logs."""
    db, _, artifact_store, pipeline_service, _ = _build_services(tmp_path)
    cover_bytes = _make_synthetic_png_bytes(256, 256)

    secret_patient = "SYNTHETIC_PATIENT_LEAK_GUARD"
    secret_nik = "9999888877776666"
    secret_diag = "SYNTHETIC_DIAGNOSIS_LEAK_CHECK"
    secret_pass = "SyntheticUltraSecret!2026"
    ehr_json = json.dumps(
        {
            "patient_name": secret_patient,
            "nik": secret_nik,
            "clinical_diagnosis": secret_diag,
        }
    )

    with caplog.at_level(logging.DEBUG, logger="medcrypt.api"):
        encode_resp = pipeline_service.encode(
            cover_image_bytes=cover_bytes,
            request=EncodeRequestSchema(ehr_payload=ehr_json, passphrase=secret_pass),
        )
        stego_id = encode_resp.data.stego_image_url.rsplit("/", 1)[-1]
        stego_bytes = artifact_store.read_artifact_bytes(stego_id)
        pipeline_service.extract(
            stego_image_bytes=stego_bytes,
            request=ExtractRequestSchema(passphrase=secret_pass),
        )

    # Collect all bytes written to disk (DB, WAL, and artifacts) + filenames + logs
    disk_bytes = bytearray(db.db_path.read_bytes())
    wal_path = Path(f"{db.db_path}-wal")
    if wal_path.exists():
        disk_bytes.extend(wal_path.read_bytes())
    artifact_names = []
    for artifact in artifact_store.base_dir.iterdir():
        artifact_names.append(artifact.name)
        disk_bytes.extend(artifact.read_bytes())

    log_text = "\n".join(record.getMessage() for record in caplog.records)
    names_text = "\n".join(artifact_names)

    for forbidden in (secret_patient, secret_nik, secret_diag, secret_pass):
        assert forbidden.encode("utf-8") not in disk_bytes
        assert forbidden not in names_text
        assert forbidden not in log_text
    db.close()


def test_asgi_request_body_size_limit_middleware_blocks_oversized_request(tmp_path: Path):
    """Pre-parsing ASGI middleware rejects oversized requests with RFC 7807 413."""
    settings = APISettings(
        db_path=tmp_path / "mw_audit.db",
        artifacts_dir=tmp_path / "mw_artifacts",
        max_request_body_bytes=128,
    )
    limited_app = create_app(settings)

    with TestClient(limited_app) as client:
        # 1. Oversized body triggers pre-parsing RFC 7807 413
        resp = client.post("/api/v1/compress", json={"data": "X" * 512})
        assert resp.status_code == 413
        assert resp.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        body = resp.json()
        assert body["type"] == "https://medcrypt-vault.local/errors/payload-too-large"
        assert body["status"] == 413
        assert body["instance"] == "/api/v1/compress"

        # 2. Lifespan wired pipeline_service, forensics_service, and artifact_store
        assert isinstance(limited_app.state.pipeline_service, PipelineService)
        assert isinstance(limited_app.state.forensics_service, ForensicsService)
        assert isinstance(limited_app.state.artifact_store, ArtifactStore)

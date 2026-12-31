"""HTTP integration tests for Phase 6 Stage 5: Encode & Download REST APIs.

Verifies:
- ``POST /api/v1/pipeline/encode`` multipart success (JSON string & JSON file)
- OpenAPI schema & Swagger UI contract alignment
- ``GET /api/v1/download/{file_id}`` lossless PNG download, headers, & extractability
- Invalid JSON, missing required fields, invalid passphrase, out-of-bounds quantization_step
- Invalid image format, oversized ASGI request, oversized per-part upload, capacity exceeded
- RFC 7807 ``application/problem+json`` error format across 400/404/410/413/422/500
- Artifact not found (404), expired artifact rejection & cleanup (410), category guard (400)
- Path traversal and symlink escape protection
- Single-row audit logging (no duplication) and rollback cleanup on failure
- Zero temporary-file creation (no SpooledTemporaryFile disk spooling) for valid,
  malformed, and oversized multipart requests, plus zero plaintext leakage in
  DB, WAL, artifacts, error responses, and logs
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import os
from pathlib import Path
import tempfile
import time

from fastapi.testclient import TestClient
import numpy as np
from PIL import Image
import pytest

from backend.api.config import APISettings
from backend.api.schemas import (
    EncodeResponseSchema,
    ExtractRequestSchema,
    PROBLEM_JSON_MEDIA_TYPE,
)
from backend.api.services.artifact_store import ARTIFACT_ID_PATTERN
from backend.api.services.database import AuditDatabaseError
from backend.api.services.upload_validation import MAX_EHR_PAYLOAD_BYTES
from backend.main import create_app

SAMPLE_XRAY_PATH = (
    Path(__file__).resolve().parent.parent
    / "sample_data"
    / "medical_images"
    / "chest_xray_512.png"
)


def _make_synthetic_png_bytes(width: int = 128, height: int = 128, *, seed: int = 11) -> bytes:
    rng = np.random.default_rng(seed)
    arr = rng.integers(30, 220, size=(height, width), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode="L").save(buf, format="PNG")
    return buf.getvalue()


def _make_synthetic_jpeg_bytes(width: int = 64, height: int = 64) -> bytes:
    rng = np.random.default_rng(13)
    arr = rng.integers(30, 220, size=(height, width, 3), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode="RGB").save(buf, format="JPEG")
    return buf.getvalue()


def _build_isolated_app(
    tmp_path: Path,
    *,
    artifact_ttl_seconds: int = 3600,
    max_request_body_bytes: int = 32 * 1024 * 1024,
):
    settings = APISettings(
        db_path=tmp_path / "stage5_audit.db",
        artifacts_dir=tmp_path / "stage5_artifacts",
        artifact_ttl_seconds=artifact_ttl_seconds,
        max_request_body_bytes=max_request_body_bytes,
    )
    return create_app(settings)


# ---------------------------------------------------------------------------
# 1. Encode Success, Schema/OpenAPI Alignment & Stego Download
# ---------------------------------------------------------------------------


def test_encode_multipart_string_and_download_stego_png_success(tmp_path: Path):
    """POST /api/v1/pipeline/encode + GET /api/v1/download/{file_id} work end-to-end."""
    app = _build_isolated_app(tmp_path)
    cover_bytes = SAMPLE_XRAY_PATH.read_bytes()
    synthetic_ehr = (
        '{\n'
        '  "patient_id": "SYN-HTTP-001",\n'
        '  "patient_name": "SYNTHETIC_HTTP_ALPHA",\n'
        '  "nik": "9999111122223333",\n'
        '  "clinical_diagnosis": "Synthetic Thorax Reference"\n'
        '}'
    )
    expected_sha256 = hashlib.sha256(synthetic_ehr.encode("utf-8")).hexdigest()
    passphrase = "SyntheticDoctorPass!2026"

    with TestClient(app) as client:
        # Verify OpenAPI & Swagger expose the encode & download endpoints
        openapi = client.get("/openapi.json").json()
        assert "/api/v1/pipeline/encode" in openapi["paths"]
        assert "/api/v1/download/{file_id}" in openapi["paths"]
        encode_op = openapi["paths"]["/api/v1/pipeline/encode"]["post"]
        assert "multipart/form-data" in encode_op["requestBody"]["content"]
        assert client.get("/docs").status_code == 200

        # Execute multipart encode
        resp = client.post(
            "/api/v1/pipeline/encode",
            files={
                "cover_image": (
                    "SYNTHETIC_HTTP_ALPHA_9999111122223333_xray.png",
                    cover_bytes,
                    "image/png",
                )
            },
            data={
                "ehr_payload": synthetic_ehr,
                "passphrase": passphrase,
                "quantization_step": "4.0",
            },
        )
        assert resp.status_code == 200
        parsed = EncodeResponseSchema(**resp.json())
        assert parsed.data.security_metadata.sha256_hash == expected_sha256
        assert parsed.data.quantization_step == 4.0
        assert parsed.data.ll_subband_unchanged is True
        assert parsed.data.image_quality_metrics.psnr_db is not None
        assert parsed.data.image_quality_metrics.psnr_db >= 40.0
        assert parsed.data.image_quality_metrics.ssim >= 0.990
        assert parsed.data.execution_time_ms > 0.0

        # Verify exactly 1 audit record (no duplication) with synthetic filename
        logs = app.state.audit_service.get_audit_logs()
        assert logs.total == 1
        assert logs.items[0].operation_type == "ENCODE"
        assert logs.items[0].status == "SUCCESS"
        assert logs.items[0].payload_sha256 == expected_sha256
        assert "SYNTHETIC_HTTP_ALPHA" not in logs.items[0].image_filename

        # Download stego PNG via returned stego_image_url
        download_url = parsed.data.stego_image_url
        file_id = download_url.rsplit("/", 1)[-1]
        assert ARTIFACT_ID_PATTERN.fullmatch(file_id)

        dl_resp = client.get(download_url)
        assert dl_resp.status_code == 200
        assert dl_resp.headers["content-type"] == "image/png"
        assert dl_resp.headers["content-disposition"] == f'attachment; filename="{file_id}"'
        assert dl_resp.headers["cache-control"] == "no-store"
        assert dl_resp.headers["x-content-type-options"] == "nosniff"
        assert dl_resp.content.startswith(b"\x89PNG\r\n\x1a\n")

        # Verify downloaded PNG is 100% lossless and extractable via PipelineService
        extracted = app.state.pipeline_service.extract(
            stego_image_bytes=dl_resp.content,
            request=ExtractRequestSchema(passphrase=passphrase, quantization_step=4.0),
        )
        assert extracted.integrity.sha256_verified is True
        assert extracted.patient_record == json.loads(synthetic_ehr)


def test_encode_multipart_accepts_ehr_payload_as_json_file_upload(tmp_path: Path):
    """ehr_payload uploaded as a JSON file preserves exact UTF-8 bytes without re-serialization."""
    app = _build_isolated_app(tmp_path)
    cover_bytes = _make_synthetic_png_bytes(256, 256)
    raw_ehr_bytes = b'{\r\n  "z_first": 1,\r\n  "a_second": "SYNTHETIC_FILE_UPLOAD"\r\n}'
    expected_sha256 = hashlib.sha256(raw_ehr_bytes).hexdigest()

    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/pipeline/encode",
            files={
                "cover_image": ("synthetic_cover.png", cover_bytes, "image/png"),
                "ehr_payload": ("synthetic_ehr.json", raw_ehr_bytes, "application/json"),
            },
            data={"passphrase": "SyntheticDoctorPass!2026"},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["data"]["security_metadata"]["sha256_hash"] == expected_sha256
        assert body["data"]["quantization_step"] == 4.0


# ---------------------------------------------------------------------------
# 2. Validation, Invalid Inputs, Capacity Exceeded & Oversized Limits
# ---------------------------------------------------------------------------


def test_encode_validation_errors_return_sanitized_rfc7807(tmp_path: Path):
    """Invalid JSON, missing fields, short passphrase, and bad delta return RFC 7807 422."""
    app = _build_isolated_app(tmp_path)
    cover_bytes = _make_synthetic_png_bytes(128, 128)
    secret_bad_pass = "Bad7!"
    secret_bad_ehr = "{SYNTHETIC_NIK_9999000011112222_BROKEN"

    with TestClient(app) as client:
        # 1. Invalid JSON + short passphrase + out-of-bounds quantization_step
        resp = client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": ("cover.png", cover_bytes, "image/png")},
            data={
                "ehr_payload": secret_bad_ehr,
                "passphrase": secret_bad_pass,
                "quantization_step": "8.0",
            },
        )
        assert resp.status_code == 422
        assert resp.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        assert resp.json()["type"] == "https://medcrypt-vault.local/errors/validation-error"
        assert secret_bad_pass not in resp.text
        assert secret_bad_ehr not in resp.text

        # 2. Missing cover_image
        resp_no_cover = client.post(
            "/api/v1/pipeline/encode",
            data={
                "ehr_payload": '{"patient_id":"SYN-1"}',
                "passphrase": "SyntheticDoctorPass!2026",
            },
            headers={},
        )
        # Note: httpx sends application/x-www-form-urlencoded when no files= provided
        assert resp_no_cover.status_code == 400
        assert resp_no_cover.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)

        # Missing cover_image inside valid multipart/form-data -> 422
        resp_missing_cover_mp = client.post(
            "/api/v1/pipeline/encode",
            files={"ehr_payload": ("ehr.json", b'{"patient_id":"SYN-1"}', "application/json")},
            data={"passphrase": "SyntheticDoctorPass!2026"},
        )
        assert resp_missing_cover_mp.status_code == 422
        assert resp_missing_cover_mp.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)

        # 3. Missing passphrase & ehr_payload inside multipart -> 422
        resp_missing_fields = client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": ("cover.png", cover_bytes, "image/png")},
        )
        assert resp_missing_fields.status_code == 422
        assert resp_missing_fields.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)

        # 4. Out-of-bounds quantization_step below 2.0
        resp_low_step = client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": ("cover.png", cover_bytes, "image/png")},
            data={
                "ehr_payload": '{"patient_id":"SYN-1"}',
                "passphrase": "SyntheticDoctorPass!2026",
                "quantization_step": "1.5",
            },
        )
        assert resp_low_step.status_code == 422


def test_encode_invalid_image_capacity_exceeded_and_oversized_limits(tmp_path: Path):
    """Tests invalid image (400), capacity exceeded (413), oversized part (413), & oversized body (413)."""
    app = _build_isolated_app(tmp_path)

    with TestClient(app) as client:
        # 1. Disguised JPEG uploaded with .png name -> RFC 7807 400
        jpeg_bytes = _make_synthetic_jpeg_bytes(64, 64)
        resp_jpeg = client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": ("spoofed.png", jpeg_bytes, "image/png")},
            data={
                "ehr_payload": '{"patient_id":"SYN-JPEG"}',
                "passphrase": "SyntheticDoctorPass!2026",
            },
        )
        assert resp_jpeg.status_code == 400
        assert resp_jpeg.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        assert resp_jpeg.json()["type"] == "https://medcrypt-vault.local/errors/invalid-image-format"

        # 2. Capacity exceeded on small 64x64 cover -> RFC 7807 413 + audit row + 0 artifacts
        tiny_cover = _make_synthetic_png_bytes(64, 64)
        rng = np.random.default_rng(77)
        blob = "".join(chr(65 + int(x)) for x in rng.integers(0, 26, size=1200))
        big_ehr = json.dumps({"patient_id": "SYN-CAP", "blob": blob})
        resp_cap = client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": ("tiny.png", tiny_cover, "image/png")},
            data={
                "ehr_payload": big_ehr,
                "passphrase": "SyntheticDoctorPass!2026",
            },
        )
        assert resp_cap.status_code == 413
        assert resp_cap.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        assert resp_cap.json()["type"] == "https://medcrypt-vault.local/errors/capacity-exceeded"
        assert app.state.audit_service.get_audit_logs(status="CAPACITY_EXCEEDED").total == 1

        # 3. Oversized ehr_payload part (> 1 MiB) -> RFC 7807 413 mid-stream
        oversized_ehr = b'{"x":"' + b"A" * (MAX_EHR_PAYLOAD_BYTES + 1024) + b'"}'
        resp_part = client.post(
            "/api/v1/pipeline/encode",
            files={
                "cover_image": ("cover.png", tiny_cover, "image/png"),
                "ehr_payload": ("oversized.json", oversized_ehr, "application/json"),
            },
            data={"passphrase": "SyntheticDoctorPass!2026"},
        )
        assert resp_part.status_code == 413
        assert resp_part.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)

    # 4. Oversized total HTTP request blocked by pre-parsing ASGI middleware -> RFC 7807 413
    small_limit_app = _build_isolated_app(
        tmp_path / "asgi_cap",
        max_request_body_bytes=1024,
    )
    with TestClient(small_limit_app) as limited_client:
        resp_body_cap = limited_client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": ("cover.png", _make_synthetic_png_bytes(128, 128), "image/png")},
            data={
                "ehr_payload": '{"patient_id":"SYN-LIMIT"}',
                "passphrase": "SyntheticDoctorPass!2026",
            },
        )
        assert resp_body_cap.status_code == 413
        assert resp_body_cap.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        assert resp_body_cap.json()["type"] == "https://medcrypt-vault.local/errors/payload-too-large"


# ---------------------------------------------------------------------------
# 3. Download Security: Not Found, Expired, Path Traversal, Category & Symlink
# ---------------------------------------------------------------------------


def test_download_not_found_expired_traversal_category_and_symlink_escape(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    """Download endpoint enforces 404, 410 expired, stego-only category, traversal & symlink checks."""
    app = _build_isolated_app(tmp_path, artifact_ttl_seconds=60)

    with TestClient(app) as client:
        # 1. Valid synthetic ID that does not exist -> RFC 7807 404
        missing_id = "stego_20261231T150000Z_0123456789abcdef.png"
        resp_404 = client.get(f"/api/v1/download/{missing_id}")
        assert resp_404.status_code == 404
        assert resp_404.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        assert resp_404.json()["type"] == "https://medcrypt-vault.local/errors/not-found"

        # 2. Disallowed category (diff_...png) -> RFC 7807 400
        diff_artifact = app.state.artifact_store.save_png_artifact(
            np.zeros((32, 32), dtype=np.uint8),
            category="diff",
        )
        resp_cat = client.get(f"/api/v1/download/{diff_artifact.artifact_id}")
        assert resp_cat.status_code == 400
        assert resp_cat.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)

        # 3. Path traversal & arbitrary filenames -> RFC 7807 400
        for bad_id in ("arbitrary_name.png", "..%5Csecret.png", "stego_bad.png"):
            resp_bad = client.get(f"/api/v1/download/{bad_id}")
            assert resp_bad.status_code == 400
            assert resp_bad.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)

        # 4. Expired stego artifact (still on disk) -> RFC 7807 410 AND file deleted
        stego_artifact = app.state.artifact_store.save_png_artifact(
            np.full((32, 32), 120, dtype=np.uint8),
            category="stego",
        )
        stale_mtime = time.time() - 120
        os.utime(stego_artifact.path, (stale_mtime, stale_mtime))

        resp_410 = client.get(f"/api/v1/download/{stego_artifact.artifact_id}")
        assert resp_410.status_code == 410
        assert resp_410.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        assert resp_410.json()["type"] == "https://medcrypt-vault.local/errors/artifact-expired"
        assert not stego_artifact.path.exists()

        # 5. Symlink escape protection (verify both real symlink if OS allows & mocked is_symlink)
        secret_outside = tmp_path / "outside_secret.png"
        secret_outside.write_bytes(b"OUTSIDE_SECRET_CONTENT")
        symlink_id = "stego_20261231T150001Z_fedcba9876543210.png"
        symlink_target = app.state.artifact_store.base_dir / symlink_id

        created_real_symlink = False
        try:
            os.symlink(secret_outside, symlink_target)
            created_real_symlink = True
        except OSError:
            # Windows without Developer Mode/SeCreateSymbolicLinkPrivilege
            symlink_target.write_bytes(b"placeholder")
            monkeypatch.setattr(
                Path,
                "is_symlink",
                lambda self: self.name == symlink_id,
            )

        resp_symlink = client.get(f"/api/v1/download/{symlink_id}")
        assert resp_symlink.status_code == 400
        assert resp_symlink.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        assert "OUTSIDE_SECRET_CONTENT" not in resp_symlink.text

        if created_real_symlink and symlink_target.is_symlink():
            symlink_target.unlink()


# ---------------------------------------------------------------------------
# 4. Cleanup on Failure & Zero Tempfile / Zero Plaintext Leakage Verification
# ---------------------------------------------------------------------------


def test_encode_http_failure_cleans_up_orphaned_artifact(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    """If audit logging fails after PNG generation, HTTP returns RFC 7807 500 & cleans up PNG."""
    app = _build_isolated_app(tmp_path)
    cover_bytes = _make_synthetic_png_bytes(256, 256)

    with TestClient(app) as client:
        def fail_audit(*args, **kwargs):
            raise AuditDatabaseError("Simulated DB failure")

        monkeypatch.setattr(app.state.audit_service, "record_encode_activity", fail_audit)

        resp = client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": ("cover.png", cover_bytes, "image/png")},
            data={
                "ehr_payload": '{"patient_id":"SYN-CLEANUP"}',
                "passphrase": "SyntheticDoctorPass!2026",
            },
        )
        assert resp.status_code == 500
        assert resp.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        assert resp.json()["type"] == "https://medcrypt-vault.local/errors/database-error"
        assert list(app.state.artifact_store.base_dir.iterdir()) == []


def test_zero_tempfiles_and_zero_plaintext_leakage_across_valid_malformed_and_oversized(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
):
    """Proves no OS tempfiles are created and zero synthetic PHI/secrets leak anywhere."""
    app = _build_isolated_app(tmp_path)
    cover_bytes = _make_synthetic_png_bytes(256, 256)

    # Guard ALL tempfile creators: fail immediately if multipart parser spills to disk
    def forbid_tempfile(*args, **kwargs):
        raise AssertionError("Temporary file creation is forbidden during /encode multipart parsing")

    monkeypatch.setattr(tempfile, "SpooledTemporaryFile", forbid_tempfile)
    monkeypatch.setattr(tempfile, "NamedTemporaryFile", forbid_tempfile)
    monkeypatch.setattr(tempfile, "TemporaryFile", forbid_tempfile)

    secret_name = "SYNTHETIC_NO_SPOOL_PATIENT"
    secret_nik = "9999777766665555"
    secret_diag = "SYNTHETIC_ZERO_SPOOL_DIAGNOSIS"
    secret_pass = "SyntheticZeroSpool!2026"
    ehr_bytes = json.dumps(
        {
            "patient_name": secret_name,
            "nik": secret_nik,
            "clinical_diagnosis": secret_diag,
        }
    ).encode("utf-8")

    with caplog.at_level(logging.DEBUG, logger="medcrypt.api"):
        with TestClient(app) as client:
            # 1. Valid encode (ehr as file upload) -> 0 tempfiles created
            resp_ok = client.post(
                "/api/v1/pipeline/encode",
                files={
                    "cover_image": (f"{secret_name}.png", cover_bytes, "image/png"),
                    "ehr_payload": ("ehr.json", ehr_bytes, "application/json"),
                },
                data={"passphrase": secret_pass},
            )
            assert resp_ok.status_code == 200

            # 2. Malformed multipart request containing sensitive strings -> 0 tempfiles
            resp_malformed = client.post(
                "/api/v1/pipeline/encode",
                content=(
                    f"--brokenboundary\r\n"
                    f'Content-Disposition: form-data; name="ehr_payload"\r\n\r\n'
                    f"{secret_name} {secret_nik} {secret_pass}"
                ).encode("utf-8"),
                headers={"Content-Type": "multipart/form-data; boundary=brokenboundary"},
            )
            assert resp_malformed.status_code == 400
            for secret in (secret_name, secret_nik, secret_diag, secret_pass):
                assert secret not in resp_malformed.text

            # 3. Oversized (> 1 MiB) plaintext EHR file upload -> 413 & 0 tempfiles!
            oversized_secret_ehr = (
                f'{{"patient_name":"{secret_name}","nik":"{secret_nik}","pad":"'.encode("utf-8")
                + b"Z" * (MAX_EHR_PAYLOAD_BYTES + 2048)
                + b'"}'
            )
            resp_oversized = client.post(
                "/api/v1/pipeline/encode",
                files={
                    "cover_image": ("cover.png", cover_bytes, "image/png"),
                    "ehr_payload": ("huge_ehr.json", oversized_secret_ehr, "application/json"),
                },
                data={"passphrase": secret_pass},
            )
            assert resp_oversized.status_code == 413
            for secret in (secret_name, secret_nik, secret_diag, secret_pass):
                assert secret not in resp_oversized.text

    # Inspect raw DB, WAL, stored artifacts, filenames, and logs
    disk_bytes = bytearray(app.state.db.db_path.read_bytes())
    wal_path = Path(f"{app.state.db.db_path}-wal")
    if wal_path.exists():
        disk_bytes.extend(wal_path.read_bytes())
    names = []
    for artifact in app.state.artifact_store.base_dir.iterdir():
        names.append(artifact.name)
        disk_bytes.extend(artifact.read_bytes())

    log_text = "\n".join(record.getMessage() for record in caplog.records)
    names_text = "\n".join(names)

    for secret in (secret_name, secret_nik, secret_diag, secret_pass):
        assert secret.encode("utf-8") not in disk_bytes
        assert secret not in names_text
        assert secret not in log_text

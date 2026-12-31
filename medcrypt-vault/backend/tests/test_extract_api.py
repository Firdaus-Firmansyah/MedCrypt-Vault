"""HTTP integration tests for Phase 6 Stage 6: Extract REST API Endpoint.

Verifies:
- Full HTTP roundtrip: POST /encode -> GET /download/{file_id} -> POST /extract
- JSON recovery, exact byte fidelity via service, SHA-256 & AES-GCM verification
- Default (4.0) and non-default (2.5, 6.0) quantization_step roundtrip & mismatch rejection
- Wrong passphrase -> RFC 7807 401 with Cache-Control: no-store and zero plaintext leak
- Corrupt frame & tampered stego image rejection
- Invalid PNG & unsupported formats (BMP, TIFF, disguised JPEG) -> RFC 7807 400
- Missing required fields & invalid quantization_step -> RFC 7807 422
- Oversized ASGI request & oversized multipart parts -> RFC 7807 413
- Malformed multipart request -> RFC 7807 400
- Cache-Control: no-store on 200 OK and error responses
- Single-row audit logging without duplication & no fabricated hash on failure
- Zero temporary-file creation and zero plaintext/credential leakage in DB, WAL,
  artifacts, logs, and error responses
- Swagger UI & OpenAPI availability and multipart schema accuracy
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
from pathlib import Path
import tempfile

import cv2
from fastapi.testclient import TestClient
import numpy as np
from PIL import Image
import pytest

from backend.api.config import APISettings
from backend.api.schemas import (
    EncodeResponseSchema,
    ExtractResponseSchema,
    PROBLEM_JSON_MEDIA_TYPE,
)
from backend.api.services.multipart_parser import MAX_PASSPHRASE_PART_BYTES
from backend.core.compression.pipeline import decompress_payload
from backend.core.security import deframe_and_decrypt, verify_original_integrity
from backend.core.steganography import extract_frame
from backend.main import create_app

SAMPLE_XRAY_PATH = (
    Path(__file__).resolve().parent.parent
    / "sample_data"
    / "medical_images"
    / "chest_xray_512.png"
)


def _make_synthetic_image_bytes(
    fmt: str,
    *,
    width: int = 128,
    height: int = 128,
    mode: str = "L",
    seed: int = 21,
) -> bytes:
    rng = np.random.default_rng(seed)
    shape = (height, width) if mode == "L" else (height, width, 3)
    arr = rng.integers(30, 220, size=shape, dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode=mode).save(buf, format=fmt)
    return buf.getvalue()


def _build_isolated_app(
    tmp_path: Path,
    *,
    max_request_body_bytes: int = 32 * 1024 * 1024,
):
    settings = APISettings(
        db_path=tmp_path / "stage6_audit.db",
        artifacts_dir=tmp_path / "stage6_artifacts",
        max_request_body_bytes=max_request_body_bytes,
    )
    return create_app(settings)


# ---------------------------------------------------------------------------
# 1. Full HTTP Roundtrip: Encode -> Download -> Extract + OpenAPI/Swagger
# ---------------------------------------------------------------------------


def test_http_encode_download_extract_roundtrip_and_openapi(tmp_path: Path):
    """Full HTTP Encode -> Download -> Extract recovers exact EHR & SHA-256 with no-store."""
    app = _build_isolated_app(tmp_path)
    cover_bytes = SAMPLE_XRAY_PATH.read_bytes()

    # Synthetic EHR with intentional whitespace to verify byte-exact preservation
    synthetic_ehr = (
        '{\n'
        '  "patient_id": "SYN-EXT-2026-01",\n'
        '  "patient_name": "SYNTHETIC_EXTRACT_ALPHA",\n'
        '  "nik": "9999222233334444",\n'
        '  "clinical_diagnosis": "Synthetic Normal Chest X-Ray",\n'
        '  "prescription": [{"medicine": "Synthetic Tab 100mg", "dosage": "1x1"}]\n'
        '}'
    )
    raw_ehr_bytes = synthetic_ehr.encode("utf-8")
    expected_sha256 = hashlib.sha256(raw_ehr_bytes).hexdigest()
    passphrase = "SyntheticExtractPass!2026"

    with TestClient(app) as client:
        # 1. OpenAPI & Swagger contract check
        openapi = client.get("/openapi.json").json()
        assert "/api/v1/pipeline/extract" in openapi["paths"]
        ext_op = openapi["paths"]["/api/v1/pipeline/extract"]["post"]
        mp_schema = ext_op["requestBody"]["content"]["multipart/form-data"]["schema"]
        assert set(mp_schema["required"]) == {"stego_image", "passphrase"}
        assert "quantization_step" in mp_schema["properties"]
        assert "401" in ext_op["responses"]
        assert client.get("/docs").status_code == 200

        # 2. HTTP Encode
        enc_resp = client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": ("synthetic_cover.png", cover_bytes, "image/png")},
            data={
                "ehr_payload": synthetic_ehr,
                "passphrase": passphrase,
                "quantization_step": "4.0",
            },
        )
        assert enc_resp.status_code == 200
        enc_data = EncodeResponseSchema(**enc_resp.json())

        # 3. HTTP Download lossless stego PNG
        dl_resp = client.get(enc_data.data.stego_image_url)
        assert dl_resp.status_code == 200
        assert dl_resp.headers["content-type"] == "image/png"
        assert dl_resp.headers["cache-control"] == "no-store"
        stego_png_bytes = dl_resp.content

        # Verify raw byte-for-byte identity at core/service boundary on downloaded PNG
        stego_arr = cv2.imdecode(
            np.frombuffer(stego_png_bytes, dtype=np.uint8),
            cv2.IMREAD_UNCHANGED,
        )
        frame_bytes, _ = extract_frame(stego_arr, delta=4.0)
        dec_comp, header = deframe_and_decrypt(frame_bytes, passphrase)
        recovered_raw_bytes = decompress_payload(dec_comp)
        assert recovered_raw_bytes == raw_ehr_bytes
        verify_original_integrity(recovered_raw_bytes, header)

        # 4. HTTP Extract (default quantization_step omitted -> 4.0)
        ext_resp = client.post(
            "/api/v1/pipeline/extract",
            files={"stego_image": ("downloaded_stego.png", stego_png_bytes, "image/png")},
            data={"passphrase": passphrase},
        )
        assert ext_resp.status_code == 200
        assert ext_resp.headers["cache-control"] == "no-store"
        assert ext_resp.headers["pragma"] == "no-cache"
        assert ext_resp.headers["x-content-type-options"] == "nosniff"

        parsed = ExtractResponseSchema(**ext_resp.json())
        assert parsed.status == "success"
        assert parsed.execution_time_ms > 0.0
        assert parsed.integrity.auth_tag_verified is True
        assert parsed.integrity.sha256_verified is True
        assert parsed.integrity.payload_sha256 == expected_sha256
        assert parsed.integrity.bit_error_rate_percent is None
        assert parsed.patient_record == json.loads(synthetic_ehr)
        assert passphrase not in ext_resp.text

        # 5. Audit logs contain exactly 1 ENCODE + 1 DECODE (no duplication)
        logs = app.state.audit_service.get_audit_logs(limit=10)
        assert logs.total == 2
        assert [item.operation_type for item in logs.items] == ["DECODE", "ENCODE"]
        assert all(item.status == "SUCCESS" for item in logs.items)
        assert all(item.payload_sha256 == expected_sha256 for item in logs.items)


@pytest.mark.parametrize("delta", ["2.5", "6.0"])
def test_http_extract_non_default_quantization_step_and_mismatch(
    tmp_path: Path,
    delta: str,
):
    """Non-default quantization_step extracts cleanly when matched and fails when mismatched."""
    app = _build_isolated_app(tmp_path)
    cover_bytes = _make_synthetic_image_bytes("PNG", width=256, height=256)
    ehr = '{"patient_id":"SYN-DELTA-HTTP","note":"Non-default HTTP delta"}'
    passphrase = "SyntheticExtractPass!2026"

    with TestClient(app) as client:
        enc_resp = client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": ("cover.png", cover_bytes, "image/png")},
            data={
                "ehr_payload": ehr,
                "passphrase": passphrase,
                "quantization_step": delta,
            },
        )
        assert enc_resp.status_code == 200
        stego_bytes = client.get(enc_resp.json()["data"]["stego_image_url"]).content

        # Matching quantization_step -> 200 OK
        ext_ok = client.post(
            "/api/v1/pipeline/extract",
            files={"stego_image": ("stego.png", stego_bytes, "image/png")},
            data={"passphrase": passphrase, "quantization_step": delta},
        )
        assert ext_ok.status_code == 200
        assert ext_ok.headers["cache-control"] == "no-store"
        assert ext_ok.json()["patient_record"] == json.loads(ehr)

        # Mismatched quantization_step -> fail closed with RFC 7807 + no-store
        ext_mismatch = client.post(
            "/api/v1/pipeline/extract",
            files={"stego_image": ("stego.png", stego_bytes, "image/png")},
            data={"passphrase": passphrase, "quantization_step": "4.0"},
        )
        assert ext_mismatch.status_code in {401, 422}
        assert ext_mismatch.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        assert ext_mismatch.headers["cache-control"] == "no-store"
        assert "SYN-DELTA-HTTP" not in ext_mismatch.text


# ---------------------------------------------------------------------------
# 2. Security Failures: Wrong Passphrase, Tampered Image, Corrupt Frame, Invalid PNG
# ---------------------------------------------------------------------------


def test_http_extract_wrong_passphrase_tampered_and_corrupt_fail_closed(
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
):
    """Wrong passphrase (401), tampered PNG, & plain PNG (422) fail closed without leaks."""
    app = _build_isolated_app(tmp_path)
    cover_bytes = _make_synthetic_image_bytes("PNG", width=256, height=256)
    secret_diag = "SYNTHETIC_SECRET_DIAGNOSIS_FAILCLOSED"
    ehr = json.dumps({"patient_id": "SYN-SEC", "diagnosis": secret_diag})
    good_pass = "SyntheticExtractPass!2026"
    wrong_pass = "WrongExtractPass!9999"

    with TestClient(app) as client:
        enc_resp = client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": ("cover.png", cover_bytes, "image/png")},
            data={"ehr_payload": ehr, "passphrase": good_pass},
        )
        stego_bytes = client.get(enc_resp.json()["data"]["stego_image_url"]).content
        assert app.state.audit_service.get_audit_logs().total == 1

        with caplog.at_level(logging.WARNING, logger="medcrypt.api"):
            # 1. Wrong passphrase -> RFC 7807 401
            resp_wrong = client.post(
                "/api/v1/pipeline/extract",
                files={"stego_image": ("stego.png", stego_bytes, "image/png")},
                data={"passphrase": wrong_pass},
            )
            assert resp_wrong.status_code == 401
            assert resp_wrong.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
            assert resp_wrong.headers["cache-control"] == "no-store"
            assert resp_wrong.json()["type"] == "https://medcrypt-vault.local/errors/authentication-failed"
            assert wrong_pass not in resp_wrong.text
            assert secret_diag not in resp_wrong.text

            # 2. Tampered stego pixels (asymmetric row perturbation alters LH sub-band bits) -> 401 or 422
            arr = cv2.imdecode(np.frombuffer(stego_bytes, dtype=np.uint8), cv2.IMREAD_UNCHANGED)
            tampered = arr.copy()
            tampered[0:32:2, 0:32] ^= 0x0F
            ok, enc = cv2.imencode(".png", tampered)
            assert ok

            resp_tampered = client.post(
                "/api/v1/pipeline/extract",
                files={"stego_image": ("tampered.png", enc.tobytes(), "image/png")},
                data={"passphrase": good_pass},
            )
            assert resp_tampered.status_code in {401, 422}
            assert resp_tampered.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
            assert resp_tampered.headers["cache-control"] == "no-store"
            assert secret_diag not in resp_tampered.text

            # 3. Plain unembedded cover PNG -> RFC 7807 422 corrupt-frame-header
            resp_corrupt = client.post(
                "/api/v1/pipeline/extract",
                files={"stego_image": ("plain.png", cover_bytes, "image/png")},
                data={"passphrase": good_pass},
            )
            assert resp_corrupt.status_code == 422
            assert resp_corrupt.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
            assert resp_corrupt.headers["cache-control"] == "no-store"
            assert resp_corrupt.json()["type"] == "https://medcrypt-vault.local/errors/corrupt-frame-header"

        # Verify no fake hash rows were written to audit_logs (still only the 1 ENCODE row)
        assert app.state.audit_service.get_audit_logs().total == 1
        assert wrong_pass not in caplog.text
        assert good_pass not in caplog.text
        assert secret_diag not in caplog.text


def test_http_extract_invalid_formats_missing_fields_malformed_and_oversized(tmp_path: Path):
    """Tests unsupported image formats (400), missing/bad fields (422), malformed (400), & 413 limits."""
    app = _build_isolated_app(tmp_path)
    valid_png = _make_synthetic_image_bytes("PNG", width=64, height=64)

    with TestClient(app) as client:
        # 1. Unsupported image formats (BMP, TIFF, JPEG disguised as .png, garbage) -> 400
        for bad_bytes in (
            _make_synthetic_image_bytes("BMP", width=64, height=64, mode="RGB"),
            _make_synthetic_image_bytes("TIFF", width=64, height=64, mode="L"),
            _make_synthetic_image_bytes("JPEG", width=64, height=64, mode="RGB"),
            b"not-a-png-file",
        ):
            resp = client.post(
                "/api/v1/pipeline/extract",
                files={"stego_image": ("fake.png", bad_bytes, "image/png")},
                data={"passphrase": "SyntheticExtractPass!2026"},
            )
            assert resp.status_code == 400
            assert resp.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
            assert resp.headers["cache-control"] == "no-store"
            assert resp.json()["type"] == "https://medcrypt-vault.local/errors/invalid-image-format"

        # 2. Missing stego_image -> 422
        resp_no_img = client.post(
            "/api/v1/pipeline/extract",
            files={"passphrase": (None, b"SyntheticExtractPass!2026")},
        )
        assert resp_no_img.status_code == 422
        assert resp_no_img.headers["cache-control"] == "no-store"

        # 3. Missing passphrase -> 422
        resp_no_pass = client.post(
            "/api/v1/pipeline/extract",
            files={"stego_image": ("stego.png", valid_png, "image/png")},
        )
        assert resp_no_pass.status_code == 422
        assert resp_no_pass.headers["cache-control"] == "no-store"

        # 4. Out-of-bounds quantization_step -> 422
        for bad_step in ("1.5", "6.5", "NaN", "invalid"):
            resp_step = client.post(
                "/api/v1/pipeline/extract",
                files={"stego_image": ("stego.png", valid_png, "image/png")},
                data={"passphrase": "SyntheticExtractPass!2026", "quantization_step": bad_step},
            )
            assert resp_step.status_code == 422
            assert resp_step.headers["cache-control"] == "no-store"

        # 5. Oversized passphrase part (> 4 KiB) -> RFC 7807 413
        huge_pass = "P" * (MAX_PASSPHRASE_PART_BYTES + 256)
        resp_huge_pass = client.post(
            "/api/v1/pipeline/extract",
            files={"stego_image": ("stego.png", valid_png, "image/png")},
            data={"passphrase": huge_pass},
        )
        assert resp_huge_pass.status_code == 413
        assert resp_huge_pass.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        assert resp_huge_pass.headers["cache-control"] == "no-store"
        assert huge_pass not in resp_huge_pass.text

        # 6. Malformed multipart request -> RFC 7807 400
        resp_malformed = client.post(
            "/api/v1/pipeline/extract",
            content=b"--broken\r\nContent-Disposition: form-data; name=\"passphrase\"\r\n\r\nSecretLeakTest",
            headers={"Content-Type": "multipart/form-data; boundary=broken"},
        )
        assert resp_malformed.status_code == 400
        assert resp_malformed.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        assert resp_malformed.headers["cache-control"] == "no-store"
        assert "SecretLeakTest" not in resp_malformed.text

    # 7. Oversized total HTTP request blocked by pre-parsing ASGI middleware -> RFC 7807 413
    limited_app = _build_isolated_app(tmp_path / "asgi_ext", max_request_body_bytes=1024)
    with TestClient(limited_app) as limited_client:
        resp_asgi = limited_client.post(
            "/api/v1/pipeline/extract",
            files={"stego_image": ("stego.png", _make_synthetic_image_bytes("PNG", width=128, height=128), "image/png")},
            data={"passphrase": "SyntheticExtractPass!2026"},
        )
        assert resp_asgi.status_code == 413
        assert resp_asgi.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
        assert resp_asgi.headers["cache-control"] == "no-store"
        assert resp_asgi.json()["type"] == "https://medcrypt-vault.local/errors/payload-too-large"


# ---------------------------------------------------------------------------
# 3. Zero Tempfiles & Zero Plaintext Leakage Verification
# ---------------------------------------------------------------------------


def test_extract_zero_tempfiles_and_zero_plaintext_leakage(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
):
    """Proves extract creates 0 OS tempfiles and leaks zero synthetic PHI/passphrases."""
    app = _build_isolated_app(tmp_path)
    cover_bytes = _make_synthetic_image_bytes("PNG", width=256, height=256)

    def forbid_tempfile(*args, **kwargs):
        raise AssertionError("Temporary file creation is forbidden during /extract")

    monkeypatch.setattr(tempfile, "SpooledTemporaryFile", forbid_tempfile)
    monkeypatch.setattr(tempfile, "NamedTemporaryFile", forbid_tempfile)
    monkeypatch.setattr(tempfile, "TemporaryFile", forbid_tempfile)

    secret_patient = "SYNTHETIC_EXT_ZERO_LEAK_PATIENT"
    secret_nik = "9999666655554444"
    secret_diag = "SYNTHETIC_EXT_ZERO_LEAK_DIAGNOSIS"
    secret_pass = "SyntheticZeroLeakExt!2026"
    wrong_pass = "SyntheticWrongExt!9999"
    ehr = json.dumps(
        {
            "patient_name": secret_patient,
            "nik": secret_nik,
            "clinical_diagnosis": secret_diag,
        }
    )

    with caplog.at_level(logging.DEBUG, logger="medcrypt.api"):
        with TestClient(app) as client:
            enc_resp = client.post(
                "/api/v1/pipeline/encode",
                files={"cover_image": (f"{secret_patient}.png", cover_bytes, "image/png")},
                data={"ehr_payload": ehr, "passphrase": secret_pass},
            )
            assert enc_resp.status_code == 200
            stego_bytes = client.get(enc_resp.json()["data"]["stego_image_url"]).content

            # Valid extract -> 0 tempfiles
            ext_ok = client.post(
                "/api/v1/pipeline/extract",
                files={"stego_image": (f"{secret_patient}_stego.png", stego_bytes, "image/png")},
                data={"passphrase": secret_pass},
            )
            assert ext_ok.status_code == 200
            assert ext_ok.json()["patient_record"]["patient_name"] == secret_patient

            # Wrong passphrase extract -> 0 tempfiles, 401
            ext_fail = client.post(
                "/api/v1/pipeline/extract",
                files={"stego_image": ("stego.png", stego_bytes, "image/png")},
                data={"passphrase": wrong_pass},
            )
            assert ext_fail.status_code == 401

    # Inspect DB, WAL, all artifact files/names, logs, and error response
    disk_bytes = bytearray(app.state.db.db_path.read_bytes())
    wal_path = Path(f"{app.state.db.db_path}-wal")
    if wal_path.exists():
        disk_bytes.extend(wal_path.read_bytes())
    artifact_names = []
    for artifact in app.state.artifact_store.base_dir.iterdir():
        artifact_names.append(artifact.name)
        disk_bytes.extend(artifact.read_bytes())

    log_text = "\n".join(record.getMessage() for record in caplog.records)
    names_text = "\n".join(artifact_names)

    for secret in (secret_patient, secret_nik, secret_diag, secret_pass, wrong_pass):
        assert secret.encode("utf-8") not in disk_bytes
        assert secret not in names_text
        assert secret not in log_text
        assert secret not in ext_fail.text

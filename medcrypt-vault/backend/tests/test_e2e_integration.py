"""End-to-End Integration, Live Uvicorn Smoke & Security Regression Tests (Phase 6 Stage 9).

Verifies the complete HTTP workflow:
    Encode -> Download -> Extract -> Forensics Compare -> Forensics Artifacts -> Audit Logs
across both TestClient and a live localhost Uvicorn server process, plus
consolidated security regression & concurrent multipart memory checks.
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import tracemalloc

import cv2
from fastapi.testclient import TestClient
import httpx
import numpy as np
from PIL import Image
import pytest

from backend.api.config import APISettings
from backend.api.schemas import (
    AuditLogsResponseSchema,
    EncodeResponseSchema,
    ExtractResponseSchema,
    ForensicsCompareResponseSchema,
    PROBLEM_JSON_MEDIA_TYPE,
)
from backend.core.compression.pipeline import decompress_payload
from backend.core.security import deframe_and_decrypt, verify_original_integrity
from backend.core.steganography import extract_frame
from backend.main import create_app

VAULT_ROOT = Path(__file__).resolve().parent.parent.parent
SAMPLE_XRAY_PATH = (
    Path(__file__).resolve().parent.parent
    / "sample_data"
    / "medical_images"
    / "chest_xray_512.png"
)


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _make_synthetic_png(width: int = 256, height: int = 256, *, seed: int = 99) -> bytes:
    rng = np.random.default_rng(seed)
    arr = rng.integers(30, 220, size=(height, width), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr, mode="L").save(buf, format="PNG")
    return buf.getvalue()


@pytest.mark.parametrize("delta", ["4.0", "2.5"])
def test_e2e_full_http_lifecycle_default_and_non_default_delta(
    tmp_path: Path,
    delta: str,
):
    """Full HTTP lifecycle: Encode -> Download -> Extract -> Forensics -> Artifacts -> Audit Logs."""
    settings = APISettings(
        db_path=tmp_path / f"e2e_{delta}.db",
        artifacts_dir=tmp_path / f"artifacts_{delta}",
        artifact_ttl_seconds=3600,
    )
    app = create_app(settings)
    cover_bytes = SAMPLE_XRAY_PATH.read_bytes()

    synthetic_ehr = (
        '{\n'
        '  "patient_id": "SYN-E2E-STAGE9",\n'
        '  "patient_name": "SYNTHETIC_E2E_BETA",\n'
        '  "nik": "9999444455556666",\n'
        '  "clinical_diagnosis": "Synthetic End-to-End Verification"\n'
        '}'
    )
    raw_ehr_bytes = synthetic_ehr.encode("utf-8")
    expected_ehr_sha256 = hashlib.sha256(raw_ehr_bytes).hexdigest()
    passphrase = "SyntheticStage9Pass!2026"

    with TestClient(app) as client:
        # 1. OpenAPI & Swagger expose all 9 backend routes
        openapi = client.get("/openapi.json").json()
        expected_paths = {
            "/health",
            "/api/v1/system/health",
            "/api/v1/compress",
            "/api/v1/pipeline/encode",
            "/api/v1/pipeline/extract",
            "/api/v1/download/{file_id}",
            "/api/v1/forensics/compare",
            "/api/v1/forensics/{file_id}",
            "/api/v1/audit/logs",
        }
        assert expected_paths.issubset(set(openapi["paths"].keys()))
        assert client.get("/docs").status_code == 200

        # 2. Encode
        enc_resp = client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": ("SYNTHETIC_E2E_BETA.png", cover_bytes, "image/png")},
            data={
                "ehr_payload": synthetic_ehr,
                "passphrase": passphrase,
                "quantization_step": delta,
            },
        )
        assert enc_resp.status_code == 200
        enc = EncodeResponseSchema(**enc_resp.json())
        assert enc.data.quantization_step == float(delta)
        assert enc.data.security_metadata.sha256_hash == expected_ehr_sha256

        # 3. Download stego PNG
        dl_resp = client.get(enc.data.stego_image_url)
        assert dl_resp.status_code == 200
        assert dl_resp.headers["content-type"] == "image/png"
        assert dl_resp.headers["cache-control"] == "no-store"
        stego_bytes = dl_resp.content

        # Byte-exact payload verification at core level on downloaded PNG
        stego_arr = cv2.imdecode(np.frombuffer(stego_bytes, dtype=np.uint8), cv2.IMREAD_UNCHANGED)
        frame_bytes, _ = extract_frame(stego_arr, delta=float(delta))
        dec_comp, header = deframe_and_decrypt(frame_bytes, passphrase)
        recovered_raw_bytes = decompress_payload(dec_comp)
        assert recovered_raw_bytes == raw_ehr_bytes
        verify_original_integrity(recovered_raw_bytes, header)

        # 4. Extract via HTTP
        ext_resp = client.post(
            "/api/v1/pipeline/extract",
            files={"stego_image": ("stego.png", stego_bytes, "image/png")},
            data={"passphrase": passphrase, "quantization_step": delta},
        )
        assert ext_resp.status_code == 200
        assert ext_resp.headers["cache-control"] == "no-store"
        ext = ExtractResponseSchema(**ext_resp.json())
        assert ext.integrity.auth_tag_verified is True
        assert ext.integrity.sha256_verified is True
        assert ext.integrity.payload_sha256 == expected_ehr_sha256
        assert ext.patient_record == json.loads(synthetic_ehr)

        # 5. Forensics Compare via HTTP
        forn_resp = client.post(
            "/api/v1/forensics/compare",
            files={
                "cover_image": ("cover.png", cover_bytes, "image/png"),
                "stego_image": ("stego.png", stego_bytes, "image/png"),
            },
        )
        assert forn_resp.status_code == 200
        forn = ForensicsCompareResponseSchema(**forn_resp.json())
        assert forn.metrics.psnr_db is not None and forn.metrics.psnr_db >= 40.0
        assert forn.metrics.ssim >= 0.990
        assert len(forn.histogram.cover) == 256 and len(forn.histogram.stego) == 256

        # 6. Fetch diff & dwt visual artifacts via HTTP
        diff_resp = client.get(forn.visualization_urls.difference_map_url)
        dwt_resp = client.get(forn.visualization_urls.dwt_subband_url)
        assert diff_resp.status_code == 200 and diff_resp.content.startswith(b"\x89PNG\r\n\x1a\n")
        assert dwt_resp.status_code == 200 and dwt_resp.content.startswith(b"\x89PNG\r\n\x1a\n")
        assert diff_resp.headers["cache-control"] == "no-store"
        assert dwt_resp.headers["cache-control"] == "no-store"

        # Cross-category enforcement: stego rejected on /forensics, diff rejected on /download
        stego_id = enc.data.stego_image_url.rsplit("/", 1)[-1]
        diff_id = forn.visualization_urls.difference_map_url.rsplit("/", 1)[-1]
        assert client.get(f"/api/v1/forensics/{stego_id}").status_code == 400
        assert client.get(f"/api/v1/download/{diff_id}").status_code == 400

        # 7. Audit Logs consistency (exactly 3 rows: FORENSICS, DECODE, ENCODE)
        audit_resp = client.get("/api/v1/audit/logs")
        assert audit_resp.status_code == 200
        audit = AuditLogsResponseSchema(**audit_resp.json())
        assert audit.total == 3
        assert [item.operation_type for item in audit.items] == ["FORENSICS", "DECODE", "ENCODE"]
        assert audit.items[0].payload_sha256 == hashlib.sha256(stego_bytes).hexdigest()
        assert audit.items[1].payload_sha256 == expected_ehr_sha256
        assert audit.items[2].payload_sha256 == expected_ehr_sha256
        assert "SYNTHETIC_E2E_BETA" not in audit_resp.text


def test_live_uvicorn_server_e2e_smoke(tmp_path: Path):
    """Spawns a real localhost Uvicorn server and verifies full HTTP E2E flow over TCP."""
    port = _find_free_port()
    base_url = f"http://127.0.0.1:{port}"
    env = os.environ.copy()
    env["MEDCRYPT_DB_PATH"] = str(tmp_path / "live_smoke.db")
    env["MEDCRYPT_ARTIFACTS_DIR"] = str(tmp_path / "live_artifacts")

    proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "backend.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
        ],
        cwd=str(VAULT_ROOT),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    try:
        with httpx.Client(base_url=base_url, timeout=15.0) as client:
            started = False
            for _ in range(60):
                try:
                    r = client.get("/health")
                    if r.status_code == 200:
                        started = True
                        break
                except httpx.HTTPError:
                    time.sleep(0.15)
            assert started, f"Uvicorn failed to start: {proc.stderr.read().decode(errors='ignore')}"

            assert client.get("/api/v1/system/health").status_code == 200
            assert client.get("/openapi.json").status_code == 200
            assert client.get("/docs").status_code == 200

            cover_bytes = SAMPLE_XRAY_PATH.read_bytes()
            ehr = '{"patient_id":"SYN-LIVE-SMOKE","diagnosis":"Live Uvicorn TCP Check"}'
            passphrase = "SyntheticLivePass!2026"

            enc = client.post(
                "/api/v1/pipeline/encode",
                files={"cover_image": ("cover.png", cover_bytes, "image/png")},
                data={"ehr_payload": ehr, "passphrase": passphrase},
            )
            assert enc.status_code == 200
            stego_url = enc.json()["data"]["stego_image_url"]

            dl = client.get(stego_url)
            assert dl.status_code == 200 and dl.content.startswith(b"\x89PNG\r\n\x1a\n")

            ext = client.post(
                "/api/v1/pipeline/extract",
                files={"stego_image": ("stego.png", dl.content, "image/png")},
                data={"passphrase": passphrase},
            )
            assert ext.status_code == 200
            assert ext.json()["patient_record"] == json.loads(ehr)

            wrong = client.post(
                "/api/v1/pipeline/extract",
                files={"stego_image": ("stego.png", dl.content, "image/png")},
                data={"passphrase": "WrongLivePass!9999"},
            )
            assert wrong.status_code == 401
            assert wrong.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)

            forn = client.post(
                "/api/v1/forensics/compare",
                files={
                    "cover_image": ("cover.png", cover_bytes, "image/png"),
                    "stego_image": ("stego.png", dl.content, "image/png"),
                },
            )
            assert forn.status_code == 200
            assert client.get(forn.json()["visualization_urls"]["difference_map_url"]).status_code == 200
            assert client.get(forn.json()["visualization_urls"]["dwt_subband_url"]).status_code == 200

            audit = client.get("/api/v1/audit/logs")
            assert audit.status_code == 200
            assert audit.json()["total"] == 3
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)


def test_security_regression_zero_spool_and_bounded_multipart_memory(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
):
    """Consolidated security regression: zero tempfiles, bounded multipart memory, zero leaks."""
    settings = APISettings(
        db_path=tmp_path / "sec_reg.db",
        artifacts_dir=tmp_path / "sec_artifacts",
    )
    app = create_app(settings)
    cover_bytes = _make_synthetic_png(256, 256)

    def forbid_tempfile(*args, **kwargs):
        raise AssertionError("OS temporary file creation forbidden during multipart requests")

    monkeypatch.setattr(tempfile, "SpooledTemporaryFile", forbid_tempfile)
    monkeypatch.setattr(tempfile, "NamedTemporaryFile", forbid_tempfile)
    monkeypatch.setattr(tempfile, "TemporaryFile", forbid_tempfile)

    secret_phi = "SYNTHETIC_REGRESSION_PHI_9999000011112222"
    secret_pass = "SyntheticRegPass!2026"
    ehr = json.dumps({"patient_name": secret_phi})

    tracemalloc.start()
    try:
        with caplog.at_level(logging.DEBUG, logger="medcrypt.api"):
            with TestClient(app) as client:
                # Repeated encode + extract cycles should not leak memory across requests
                for _ in range(3):
                    r_enc = client.post(
                        "/api/v1/pipeline/encode",
                        files={"cover_image": (f"{secret_phi}.png", cover_bytes, "image/png")},
                        data={"ehr_payload": ehr, "passphrase": secret_pass},
                    )
                    assert r_enc.status_code == 200
                    stego = client.get(r_enc.json()["data"]["stego_image_url"]).content
                    r_ext = client.post(
                        "/api/v1/pipeline/extract",
                        files={"stego_image": ("stego.png", stego, "image/png")},
                        data={"passphrase": secret_pass},
                    )
                    assert r_ext.status_code == 200

                # SQLi, path traversal, and wrong passphrase remain blocked
                assert client.get("/api/v1/audit/logs?status=SUCCESS' OR '1'='1").status_code == 422
                assert client.get("/api/v1/download/..%5Csecret.png").status_code == 400
                assert client.get("/api/v1/forensics/..%5Csecret.png").status_code == 400

        _, peak_bytes = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()

    # Peak Python allocation during 256x256 encode/extract cycles stays well below 128 MiB
    assert peak_bytes < 128 * 1024 * 1024

    # Verify zero synthetic PHI/passphrase in DB, WAL, artifacts, and logs
    disk_bytes = bytearray(app.state.db.db_path.read_bytes())
    wal = Path(f"{app.state.db.db_path}-wal")
    if wal.exists():
        disk_bytes.extend(wal.read_bytes())
    for item in app.state.artifact_store.base_dir.iterdir():
        disk_bytes.extend(item.read_bytes())
        assert secret_phi not in item.name

    log_text = "\n".join(r.getMessage() for r in caplog.records)
    for forbidden in (secret_phi, secret_pass):
        assert forbidden.encode("utf-8") not in disk_bytes
        assert forbidden not in log_text

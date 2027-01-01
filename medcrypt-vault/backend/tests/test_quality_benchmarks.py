"""Phase 8 Quality Benchmarks & Multi-Modality Full-Stack QA Suite.

Validates TESTING.md thresholds (PSNR >= 40 dB, SSIM >= 0.990, BER = 0.00%,
Chi-Square p > 0.05, LL unchanged, Zero-Plaintext audit logs) across all
three synthetic radiology modalities plus the classroom demo backup PNG.
"""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from backend.api.config import APISettings
from backend.main import create_app

SAMPLE_DIR = Path(__file__).resolve().parent.parent / "sample_data"
IMAGES_DIR = SAMPLE_DIR / "medical_images"
RECORDS_DIR = SAMPLE_DIR / "patient_records"
DEMO_BACKUP_PNG = SAMPLE_DIR / "demo_backup" / "chest_xray_stego_demo.png"

MODALITY_CASES = [
    ("chest_xray_512.png", "sample_ehr_01.json", 0.0),
    ("brain_mri_512.png", "sample_ehr_02_neurology.json", 0.0),
    ("dental_xray_512.png", "sample_ehr_03_multivisit.json", 50.0),
]


@pytest.mark.parametrize("image_name,ehr_name,min_saving_pct", MODALITY_CASES)
def test_multimodality_quality_forensics_and_audit_benchmarks(
    tmp_path: Path,
    image_name: str,
    ehr_name: str,
    min_saving_pct: float,
):
    """Verify Encode -> Download -> Extract -> Forensics -> Audit on every modality."""
    settings = APISettings(
        db_path=tmp_path / f"bench_{image_name}.db",
        artifacts_dir=tmp_path / f"artifacts_{image_name}",
        artifact_ttl_seconds=3600,
    )
    app = create_app(settings)

    cover_bytes = (IMAGES_DIR / image_name).read_bytes()
    ehr_text = (RECORDS_DIR / ehr_name).read_text(encoding="utf-8")
    expected_record = json.loads(ehr_text)
    passphrase = "BenchPass!2027Secure"
    wrong_passphrase = "WrongPass!2027Denied"

    with TestClient(app) as client:
        # 1. Encode
        enc_resp = client.post(
            "/api/v1/pipeline/encode",
            files={"cover_image": (image_name, cover_bytes, "image/png")},
            data={
                "ehr_payload": ehr_text,
                "passphrase": passphrase,
                "quantization_step": "4.0",
            },
        )
        assert enc_resp.status_code == 200, enc_resp.text
        enc = enc_resp.json()["data"]

        assert enc["ll_subband_unchanged"] is True
        assert enc["image_quality_metrics"]["psnr_db"] >= 40.0
        assert enc["image_quality_metrics"]["ssim"] >= 0.990
        assert enc["forensic_metrics"]["passed"] is True
        assert enc["compression_metrics"]["reduction_percentage"] >= min_saving_pct

        # 2. Download lossless stego PNG
        dl_resp = client.get(enc["stego_image_url"])
        assert dl_resp.status_code == 200
        assert dl_resp.headers["content-type"].startswith("image/png")
        stego_bytes = dl_resp.content

        # 3. Extract with correct passphrase -> 100% lossless recovery
        ext_resp = client.post(
            "/api/v1/pipeline/extract",
            files={"stego_image": (f"stego_{image_name}", stego_bytes, "image/png")},
            data={"passphrase": passphrase, "quantization_step": "4.0"},
        )
        assert ext_resp.status_code == 200, ext_resp.text
        ext = ext_resp.json()
        assert ext["integrity"]["auth_tag_verified"] is True
        assert ext["integrity"]["sha256_verified"] is True
        # Extract does not receive original plaintext bytes, so BER is honestly None;
        # exact JSON equality + SHA-256 verification confirm lossless 0.00% error recovery.
        assert ext["integrity"]["bit_error_rate_percent"] is None
        assert ext["patient_record"] == expected_record

        # 4. Extract with wrong passphrase -> HTTP 401 fail-closed
        bad_resp = client.post(
            "/api/v1/pipeline/extract",
            files={"stego_image": (f"stego_{image_name}", stego_bytes, "image/png")},
            data={"passphrase": wrong_passphrase, "quantization_step": "4.0"},
        )
        assert bad_resp.status_code == 401
        assert passphrase not in bad_resp.text
        assert "patient_record" not in bad_resp.text

        # 5. Forensics Compare
        for_resp = client.post(
            "/api/v1/forensics/compare",
            files={
                "cover_image": (image_name, cover_bytes, "image/png"),
                "stego_image": (f"stego_{image_name}", stego_bytes, "image/png"),
            },
            data={"amplification": "20", "curve_points": "16"},
        )
        assert for_resp.status_code == 200, for_resp.text
        forensics = for_resp.json()
        assert forensics["metrics"]["meets_psnr_target"] is True
        assert forensics["metrics"]["meets_ssim_target"] is True
        assert forensics["chi_square_analysis"]["passed"] is True
        assert forensics["visualization_urls"]["difference_map_url"]
        assert forensics["visualization_urls"]["dwt_subband_url"]

        # 6. Audit Ledger Zero-Plaintext check
        audit_resp = client.get("/api/v1/audit/logs?limit=20")
        assert audit_resp.status_code == 200
        audit_body = audit_resp.text
        ops = {row["operation_type"] for row in audit_resp.json()["items"]}
        assert {"ENCODE", "DECODE", "FORENSICS"}.issubset(ops)
        assert passphrase not in audit_body
        assert wrong_passphrase not in audit_body
        if "patient_identity" in expected_record:
            assert expected_record["patient_identity"]["nik"] not in audit_body


def test_demo_backup_stego_png_recovers_sample_ehr_01(tmp_path: Path):
    """Ensure the pre-verified classroom demo backup PNG extracts cleanly."""
    assert DEMO_BACKUP_PNG.exists(), "demo backup stego PNG must exist"
    settings = APISettings(
        db_path=tmp_path / "demo_backup.db",
        artifacts_dir=tmp_path / "demo_artifacts",
        artifact_ttl_seconds=3600,
    )
    app = create_app(settings)
    expected_record = json.loads(
        (RECORDS_DIR / "sample_ehr_01.json").read_text(encoding="utf-8")
    )

    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/pipeline/extract",
            files={
                "stego_image": (
                    DEMO_BACKUP_PNG.name,
                    DEMO_BACKUP_PNG.read_bytes(),
                    "image/png",
                )
            },
            data={"passphrase": "MedCryptDemo!2027", "quantization_step": "4.0"},
        )
        assert resp.status_code == 200, resp.text
        data = resp.json()
        assert data["integrity"]["auth_tag_verified"] is True
        assert data["integrity"]["sha256_verified"] is True
        assert data["integrity"]["bit_error_rate_percent"] is None
        assert data["patient_record"] == expected_record

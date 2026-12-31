"""Unit, Benchmark & Forensic Test Suite for Phase 5 (Quality & Steganalysis).

Verifies:
- TC-QUAL-01: MSE & PSNR calculation (including identical -> inf, clinical PSNR >= 40 dB)
- TC-QUAL-02: SSIM with 11x11 Gaussian window (grayscale & 3-channel color, SSIM >= 0.990)
- BER calculation on bytes and bit arrays (exact 0.00% lossless and known bit-flip rates)
- TC-QUAL-03: Chi-Square (χ²) Pairs-of-Values steganalysis:
  * Natural & 2D-DWT stego radiographs pass (p-value > 0.05)
  * Deliberate spatial LSB replacement is detected as an anomaly (p-value <= 0.05)
- Progressive Chi-Square curve, 256-bin histograms, Amplified Difference Map (|I - I'| * 20),
  and 2D Haar DWT sub-band visualization grid
- Strict domain validation (InvalidImageFormatError / ValueError / TypeError)
- Full Phase 2 -> Phase 3 -> Phase 4 -> Phase 5 pipeline on chest_xray_512.png
"""

from __future__ import annotations

import math
from pathlib import Path

import cv2
import numpy as np
import pytest

from backend.core.compression.pipeline import compress_payload, decompress_payload
from backend.core.exceptions import InvalidImageFormatError
from backend.core.metrics import (
    CLINICAL_PSNR_THRESHOLD_DB,
    CLINICAL_SSIM_THRESHOLD,
    DEFAULT_DIFF_AMPLIFICATION,
    DEFAULT_SIGNIFICANCE_LEVEL,
    calculate_ber,
    calculate_ber_details,
    calculate_mse,
    calculate_psnr,
    calculate_ssim,
    chi_square_steganalysis,
    classify_clinical_quality,
    compute_chi_square_curve,
    compute_histogram,
    evaluate_image_quality,
    generate_difference_map,
    generate_dwt_subband_visualization,
    run_forensic_comparison,
)
from backend.core.security import deframe_and_decrypt, encrypt_and_frame, verify_original_integrity
from backend.core.steganography import DEFAULT_QUANT_STEP, embed_payload, extract_frame

SAMPLE_DIR = Path(__file__).resolve().parent.parent / "sample_data"
FAST_ITERS = 1_000


def _make_medical_phantom(height: int, width: int, *, color: bool = False) -> np.ndarray:
    """Generates a deterministic smooth medical-like phantom image."""
    rng = np.random.default_rng(123)
    yy, xx = np.ogrid[:height, :width]
    cy, cx = height / 2.0, width / 2.0
    r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / max(height, width)
    base = 175.0 * np.exp(-2.6 * r**2) + 28.0
    base += rng.normal(0.0, 2.2, size=(height, width))
    gray = np.clip(np.round(base), 10, 242).astype(np.uint8)
    if not color:
        return gray
    return cv2.merge(
        [
            gray,
            np.clip(gray // 2 + 35, 0, 255).astype(np.uint8),
            np.clip(gray, 15, 235),
        ]
    )


def _apply_spatial_lsb_replacement(image: np.ndarray, *, seed: int = 7) -> np.ndarray:
    """Applies naive 100% spatial LSB replacement to trigger PoV equalization."""
    rng = np.random.default_rng(seed)
    random_bits = rng.integers(0, 2, size=image.shape, dtype=np.uint8)
    return ((image & 0xFE) | random_bits).astype(np.uint8)


def test_mse_psnr_ssim_exact_values_and_validation():
    """Verify exact MSE, PSNR, and SSIM formulas on controlled arrays and invalid inputs."""
    img = _make_medical_phantom(128, 128)

    # Identical images -> MSE=0, PSNR=inf, SSIM=1.0
    assert calculate_mse(img, img) == 0.0
    assert math.isinf(calculate_psnr(img, img))
    assert calculate_ssim(img, img) == pytest.approx(1.0, abs=1e-6)

    # Known uniform perturbation (+1 on every pixel -> MSE=1.0, PSNR=48.1308 dB)
    shifted = np.clip(img.astype(np.int16) + 1, 0, 255).astype(np.uint8)
    expected_psnr = 10.0 * math.log10((255.0**2) / 1.0)
    assert calculate_mse(img, shifted) == pytest.approx(1.0, abs=1e-9)
    assert calculate_psnr(img, shifted) == pytest.approx(expected_psnr, abs=1e-6)
    assert calculate_ssim(img, shifted) > 0.995

    # Verdict classification tiers
    assert "SANGAT BAIK" in classify_clinical_quality(45.0, 0.998)
    assert "BAIK" in classify_clinical_quality(37.5, 0.970)
    assert "PERLU EVALUASI" in classify_clinical_quality(28.0, 0.850)

    # Invalid inputs raise domain exceptions
    with pytest.raises(InvalidImageFormatError):
        calculate_mse(img, img[:64, :64])
    with pytest.raises(InvalidImageFormatError):
        calculate_mse(img.astype(np.float32), img.astype(np.float32))
    with pytest.raises(InvalidImageFormatError):
        calculate_ssim(np.zeros((2, 2), dtype=np.uint8), np.zeros((2, 2), dtype=np.uint8))
    with pytest.raises(ValueError):
        calculate_psnr(img, shifted, max_pixel=0.0)
    with pytest.raises(ValueError):
        calculate_ssim(img, shifted, win_size=10)
    with pytest.raises(ValueError):
        calculate_ssim(img, shifted, sigma=0.0)


def test_ber_calculation_bytes_and_bit_arrays():
    """Verify Bit Error Rate (BER) on identical payloads, single-bit flips, and edge cases."""
    payload = b"MCVT-MedCrypt-Vault-EHR-2026"
    assert calculate_ber(payload, payload) == 0.0

    # Flip exactly 1 bit out of 16 bits (2 bytes) -> BER = 6.25%
    a = bytes([0b10101010, 0b00000000])
    b = bytes([0b10101011, 0b00000000])
    details = calculate_ber_details(a, b)
    assert details.total_bits == 16
    assert details.error_bits == 1
    assert details.ber_percent == pytest.approx(6.25, abs=1e-9)
    assert details.is_lossless is False
    assert details.to_dict()["error_bits"] == 1

    # Complete bit inversion -> BER = 100.0%
    bits_zero = np.zeros(64, dtype=np.uint8)
    bits_one = np.ones(64, dtype=np.uint8)
    assert calculate_ber(bits_zero, bits_one) == pytest.approx(100.0, abs=1e-9)
    assert calculate_ber(bits_zero, bits_zero) == 0.0

    # Validation errors
    with pytest.raises(ValueError):
        calculate_ber(b"", b"")
    with pytest.raises(ValueError):
        calculate_ber(b"abc", b"ab")
    with pytest.raises(ValueError):
        calculate_ber(np.array([0, 2, 1], dtype=np.uint8), np.array([0, 1, 1], dtype=np.uint8))
    with pytest.raises(TypeError):
        calculate_ber("not-bytes", b"bytes")  # type: ignore[arg-type]


def test_chi_square_detects_lsb_replacement_and_passes_natural_image():
    """TC-QUAL-03: Chi-Square PoVs passes natural radiographs and flags spatial LSB stego."""
    xray_path = SAMPLE_DIR / "medical_images" / "chest_xray_512.png"
    cover = cv2.imread(str(xray_path), cv2.IMREAD_GRAYSCALE)
    assert cover is not None

    cover_res = chi_square_steganalysis(cover)
    assert cover_res.degrees_of_freedom >= 1
    assert 0.0 <= cover_res.p_value <= 1.0
    assert cover_res.p_value + cover_res.lsb_embedding_probability == pytest.approx(1.0, abs=1e-9)
    assert cover_res.p_value > DEFAULT_SIGNIFICANCE_LEVEL
    assert cover_res.passed is True

    # Naive 100% spatial LSB replacement equalizes PoVs -> flagged as anomaly (p <= 0.05)
    lsb_stego = _apply_spatial_lsb_replacement(cover)
    lsb_res = chi_square_steganalysis(lsb_stego)
    assert lsb_res.chi_square_statistic < cover_res.chi_square_statistic
    assert lsb_res.p_value <= DEFAULT_SIGNIFICANCE_LEVEL
    assert lsb_res.passed is False
    assert "ANOMALI" in lsb_res.status

    # Invalid significance level -> ValueError
    with pytest.raises(ValueError):
        chi_square_steganalysis(cover, significance_level=1.5)


def test_difference_map_histogram_curve_and_dwt_visualization():
    """Verify amplified difference map (|I - I'| * 20), histograms, curve, and DWT grid."""
    cover = _make_medical_phantom(128, 128)
    stego = cover.copy()
    stego[10:20, 10:20] = np.clip(stego[10:20, 10:20].astype(np.int16) + 2, 0, 255).astype(
        np.uint8
    )

    diff_res = generate_difference_map(cover, stego, amplification=DEFAULT_DIFF_AMPLIFICATION)
    assert diff_res.difference_map.shape == cover.shape
    assert diff_res.difference_map.dtype == np.uint8
    assert diff_res.max_abs_diff == 2
    assert diff_res.changed_pixel_count == 100
    assert int(diff_res.difference_map[15, 15]) == 40  # 2 * 20
    assert int(diff_res.difference_map[0, 0]) == 0

    # Progressive Chi-Square curve
    curve = compute_chi_square_curve(stego, num_points=10)
    assert len(curve) == 10
    assert curve[0].sample_percent == pytest.approx(10.0)
    assert curve[-1].sample_percent == pytest.approx(100.0)
    assert curve[-1].pixel_count == cover.size

    # Histogram sums to pixel count
    hist = compute_histogram(cover)
    assert hist.shape == (256,)
    assert int(hist.sum()) == cover.size

    # DWT 2x2 sub-band visualization grid
    grid = generate_dwt_subband_visualization(cover)
    assert grid.shape == (128, 128)
    assert grid.dtype == np.uint8

    with pytest.raises(ValueError):
        generate_difference_map(cover, stego, amplification=0.0)
    with pytest.raises(ValueError):
        compute_chi_square_curve(cover, num_points=1)


def test_full_phase2_to_phase5_forensic_pipeline_on_chest_xray():
    """End-to-end verification of TC-QUAL-01, TC-QUAL-02, TC-QUAL-03, and BER=0.00%."""
    xray_path = SAMPLE_DIR / "medical_images" / "chest_xray_512.png"
    ehr_path = SAMPLE_DIR / "patient_records" / "sample_ehr_01.json"

    cover = cv2.imread(str(xray_path), cv2.IMREAD_GRAYSCALE)
    assert cover is not None
    raw_ehr = ehr_path.read_bytes()
    passphrase = "DrDimas@UHAMKA-Phase5!"

    # Phase 2 -> Phase 3 -> Phase 4
    compressed, _ = compress_payload(raw_ehr)
    frame = encrypt_and_frame(compressed, raw_ehr, passphrase, iterations=FAST_ITERS)
    embed_res = embed_payload(cover, frame, delta=DEFAULT_QUANT_STEP)

    # Lossless PNG round-trip
    ok, png_buf = cv2.imencode(".png", embed_res.stego_image)
    assert ok
    stego = cv2.imdecode(png_buf, cv2.IMREAD_GRAYSCALE)
    assert stego is not None

    # Phase 5: Unified forensic comparison
    report = run_forensic_comparison(cover, stego)

    assert report.quality.psnr_db >= CLINICAL_PSNR_THRESHOLD_DB
    assert report.quality.ssim >= CLINICAL_SSIM_THRESHOLD
    assert report.quality.meets_psnr_target is True
    assert report.quality.meets_ssim_target is True
    assert "SANGAT BAIK" in report.quality.clinical_verdict

    assert report.stego_chi_square.p_value > DEFAULT_SIGNIFICANCE_LEVEL
    assert report.stego_chi_square.passed is True
    assert "LOLOS" in report.verdict

    # JSON summary serialization check for Phase 6 API readiness
    summary = report.to_summary_dict()
    assert summary["metrics"]["psnr_db"] >= 40.0
    assert summary["metrics"]["ssim"] >= 0.990
    assert summary["chi_square_analysis"]["stego_p_value"] > 0.05
    assert len(summary["chi_square_analysis"]["curve"]) == 20
    assert len(summary["histograms"]["cover"]) == 256
    assert len(summary["histograms"]["stego"]) == 256

    # Reverse extraction -> BER = 0.00%
    extracted_frame, _ = extract_frame(stego, delta=DEFAULT_QUANT_STEP)
    assert calculate_ber(frame, extracted_frame) == 0.0
    decrypted_comp, dec_header = deframe_and_decrypt(
        extracted_frame, passphrase, iterations=FAST_ITERS
    )
    restored_ehr = decompress_payload(decrypted_comp)
    verify_original_integrity(restored_ehr, dec_header)
    assert restored_ehr == raw_ehr


def test_color_image_quality_and_forensics():
    """Verify Phase 5 metrics and forensic comparison on 3-channel color medical images."""
    color_cover = _make_medical_phantom(512, 512, color=True)
    raw = b"Color ultrasound EHR record payload " * 25
    frame = encrypt_and_frame(raw, raw, "ColorPhase5#1", iterations=FAST_ITERS)

    stego = embed_payload(color_cover, frame, delta=4.0).stego_image
    quality = evaluate_image_quality(color_cover, stego)
    assert quality.image_dimensions == (512, 512)
    assert quality.psnr_db >= CLINICAL_PSNR_THRESHOLD_DB
    assert quality.ssim >= CLINICAL_SSIM_THRESHOLD

    report = run_forensic_comparison(color_cover, stego)
    assert report.stego_chi_square.passed is True
    assert report.difference_map.difference_map.shape == color_cover.shape

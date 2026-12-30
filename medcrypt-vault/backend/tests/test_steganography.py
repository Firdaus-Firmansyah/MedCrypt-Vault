"""Unit & End-to-End Test Suite for 2D Haar DWT QIM Steganography (Phase 4).

Verifies:
- 2D Haar decomposition/reconstruction & exact LH+HL capacity calculation
- Grayscale 2D, color 3D (YCrCb luminance Y), and odd image dimensions
- LL sub-band protection & strict domain exception handling
- Full Phase 2 -> Phase 3 -> Phase 4 -> PNG encode/decode -> reverse pipeline
- Clinical fidelity targets: BER = 0.00%, PSNR >= 40.0 dB, SSIM >= 0.990
- Multi-resolution (512x512, 1024x1024, 2048x2048) and negative security tests
"""

from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
import pytest
from skimage.metrics import structural_similarity

from backend.core.compression.pipeline import compress_payload, decompress_payload
from backend.core.exceptions import (
    AuthenticationFailedError,
    CapacityExceededError,
    CorruptFrameHeaderError,
    InvalidImageFormatError,
)
from backend.core.security import (
    HEADER_SIZE_BYTES,
    deframe_and_decrypt,
    encrypt_and_frame,
    verify_original_integrity,
)
from backend.core.steganography import (
    DEFAULT_QUANT_STEP,
    bytes_to_bits,
    bits_to_bytes,
    calculate_capacity_bits,
    calculate_capacity_bytes,
    decompose_haar_2d,
    embed_payload,
    extract_frame,
    extract_raw_bytes,
    reconstruct_haar_2d,
)

SAMPLE_DIR = Path(__file__).resolve().parent.parent / "sample_data"
FAST_ITERS = 1_000


def _compute_psnr(original: np.ndarray, modified: np.ndarray) -> float:
    mse = float(np.mean((original.astype(np.float64) - modified.astype(np.float64)) ** 2))
    if mse == 0.0:
        return float("inf")
    return 10.0 * np.log10((255.0**2) / mse)


def _compute_ssim(original: np.ndarray, modified: np.ndarray) -> float:
    if original.ndim == 3:
        return float(structural_similarity(original, modified, channel_axis=2, data_range=255))
    return float(structural_similarity(original, modified, data_range=255))


def _compute_ber_percent(expected: bytes, actual: bytes) -> float:
    b1 = bytes_to_bits(expected)
    b2 = bytes_to_bits(actual)
    return float(np.mean(b1 != b2) * 100.0)


def _png_roundtrip(image: np.ndarray) -> np.ndarray:
    ok, encoded = cv2.imencode(".png", image)
    assert ok, "PNG encoding failed"
    flag = cv2.IMREAD_COLOR if image.ndim == 3 else cv2.IMREAD_GRAYSCALE
    decoded = cv2.imdecode(encoded, flag)
    assert decoded is not None, "PNG decoding failed"
    return decoded


def _make_synthetic_medical_phantom(height: int, width: int, *, color: bool = False) -> np.ndarray:
    """Creates a smooth deterministic medical-like image with optional pure 0/255 edges."""
    rng = np.random.default_rng(42)
    yy, xx = np.ogrid[:height, :width]
    cy, cx = height / 2.0, width / 2.0
    r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / max(height, width)
    base = 180.0 * np.exp(-2.8 * r**2) + 30.0
    base += rng.normal(0.0, 2.5, size=(height, width))
    gray = np.clip(np.round(base), 12, 240).astype(np.uint8)
    if not color:
        return gray
    return cv2.merge([gray, np.clip(gray // 2 + 40, 0, 255).astype(np.uint8), np.clip(gray, 15, 235)])


def test_dwt_roundtrip_and_capacity_calculations():
    """Verify exact LH+HL capacity math and Haar DWT/IDWT reconstruction."""
    img_512 = np.full((512, 512), 128, dtype=np.uint8)
    assert calculate_capacity_bits(img_512) == 131_072
    assert calculate_capacity_bytes(img_512) == 16_384

    subbands = decompose_haar_2d(img_512)
    assert subbands.ll.shape == (256, 256)
    assert subbands.lh.shape == (256, 256)
    assert subbands.hl.shape == (256, 256)
    assert subbands.hh.shape == (256, 256)
    reconstructed = reconstruct_haar_2d(subbands)
    assert np.array_equal(reconstructed, img_512)

    # Odd dimensions (513x511) pad cleanly for shape preservation; embedding uses
    # only complete non-padded 2x2 blocks (256x255) to avoid edge-padding aliasing
    odd_img = _make_synthetic_medical_phantom(513, 511)
    assert calculate_capacity_bits(odd_img) == 256 * 255 * 2
    odd_rec = reconstruct_haar_2d(decompose_haar_2d(odd_img))
    assert odd_rec.shape == odd_img.shape
    assert np.array_equal(odd_rec, odd_img)

    # Bit packing helpers round-trip cleanly
    sample = b"MCVT\x01\x00\xff\x00\xaa\x55"
    assert bits_to_bytes(bytes_to_bits(sample)) == sample
    with pytest.raises(ValueError):
        bits_to_bytes(np.array([0, 1, 0], dtype=np.uint8))


def test_embedder_protects_ll_subband_and_checks_capacity():
    """LL sub-band stays untouched on normal images; invalid inputs raise domain errors."""
    cover = _make_synthetic_medical_phantom(256, 256)
    payload = b"MCVT" + b"\x00" * 86 + b"test-payload-bytes"

    result = embed_payload(cover, payload, delta=DEFAULT_QUANT_STEP)
    assert result.ll_unchanged is True
    assert result.bits_embedded == len(payload) * 8

    # Exceed capacity -> CapacityExceededError
    small_cover = _make_synthetic_medical_phantom(64, 64)
    too_big = b"X" * (calculate_capacity_bytes(small_cover) + 1)
    with pytest.raises(CapacityExceededError):
        embed_payload(small_cover, too_big)

    # Empty payload -> ValueError
    with pytest.raises(ValueError):
        embed_payload(cover, b"")

    # Delta out of [2, 6] -> ValueError
    with pytest.raises(ValueError):
        embed_payload(cover, payload, delta=1.5)
    with pytest.raises(ValueError):
        embed_payload(cover, payload, delta=6.5)

    # Invalid image formats -> InvalidImageFormatError
    with pytest.raises(InvalidImageFormatError):
        embed_payload(np.zeros((16, 16), dtype=np.float32), payload)
    with pytest.raises(InvalidImageFormatError):
        embed_payload(np.zeros((8, 8), dtype=np.uint8), payload)
    with pytest.raises(InvalidImageFormatError):
        embed_payload(np.zeros((32, 32, 4), dtype=np.uint8), payload)


def test_end_to_end_phase2_phase3_phase4_on_chest_xray_512_png():
    """Full EHR -> Compress -> AES-GCM/MCVT -> 2D-DWT QIM -> PNG -> Reverse pipeline."""
    xray_path = SAMPLE_DIR / "medical_images" / "chest_xray_512.png"
    ehr_path = SAMPLE_DIR / "patient_records" / "sample_ehr_01.json"

    cover = cv2.imread(str(xray_path), cv2.IMREAD_GRAYSCALE)
    assert cover is not None and cover.shape == (512, 512)
    raw_ehr = ehr_path.read_bytes()
    passphrase = "DrDimas@UHAMKA-2026!"

    # Forward pipeline (Phase 2 -> Phase 3 -> Phase 4)
    compressed, _ = compress_payload(raw_ehr)
    frame = encrypt_and_frame(compressed, raw_ehr, passphrase)
    embed_res = embed_payload(cover, frame, delta=DEFAULT_QUANT_STEP)

    assert embed_res.ll_unchanged is True
    assert embed_res.stego_image.shape == cover.shape
    assert embed_res.stego_image.dtype == np.uint8

    # Lossless PNG round-trip simulating network transmission / file download
    stego_png = _png_roundtrip(embed_res.stego_image)

    # Clinical visual fidelity gates
    psnr = _compute_psnr(cover, stego_png)
    ssim = _compute_ssim(cover, stego_png)
    assert psnr >= 40.0, f"Expected PSNR >= 40.0 dB, got {psnr:.2f} dB"
    assert ssim >= 0.990, f"Expected SSIM >= 0.990, got {ssim:.5f}"

    # Reverse pipeline (Phase 4 -> Phase 3 -> Phase 2)
    extracted_frame, ext_header = extract_frame(stego_png, delta=DEFAULT_QUANT_STEP)
    assert _compute_ber_percent(frame, extracted_frame) == 0.0
    assert extracted_frame == frame
    assert ext_header.total_frame_size == len(frame)

    decrypted_comp, dec_header = deframe_and_decrypt(extracted_frame, passphrase)
    restored_ehr = decompress_payload(decrypted_comp)
    verify_original_integrity(restored_ehr, dec_header)

    assert restored_ehr == raw_ehr
    parsed = json.loads(restored_ehr.decode("utf-8"))
    assert parsed["patient_identity"]["nik"] == "3175061904990003"


@pytest.mark.parametrize("height,width", [(512, 512), (1024, 1024), (2048, 2048), (513, 511)])
def test_multiresolution_and_odd_dimensions_roundtrip(height: int, width: int):
    """Ensure BER = 0.00%, PSNR >= 40 dB, and SSIM >= 0.990 across resolutions."""
    cover = _make_synthetic_medical_phantom(height, width)
    raw = (b"Multi-resolution EHR record check. " * 40)[:1200]
    frame = encrypt_and_frame(raw, raw, "MultiRes#Key", iterations=FAST_ITERS)

    res = embed_payload(cover, frame, delta=4.0)
    stego_png = _png_roundtrip(res.stego_image)

    assert _compute_psnr(cover, stego_png) >= 40.0
    assert _compute_ssim(cover, stego_png) >= 0.990

    extracted_frame, _ = extract_frame(stego_png, delta=4.0)
    assert _compute_ber_percent(frame, extracted_frame) == 0.0
    decrypted, header = deframe_and_decrypt(extracted_frame, "MultiRes#Key", iterations=FAST_ITERS)
    verify_original_integrity(decrypted, header)
    assert decrypted == raw


def test_color_rgb_and_saturated_border_roundtrip():
    """Verify YCrCb luminance embedding on 3-channel images and 0/255 border handling."""
    # 1. Color 3-channel image (512x512x3)
    color_cover = _make_synthetic_medical_phantom(512, 512, color=True)
    raw = b"Color modality ultrasound/CT overlay record " * 25
    frame = encrypt_and_frame(raw, raw, "ColorKey#1", iterations=FAST_ITERS)

    color_res = embed_payload(color_cover, frame, delta=4.0)
    color_png = _png_roundtrip(color_res.stego_image)
    assert _compute_psnr(color_cover, color_png) >= 40.0
    assert _compute_ssim(color_cover, color_png) >= 0.990

    ext_color, _ = extract_frame(color_png, delta=4.0)
    assert _compute_ber_percent(frame, ext_color) == 0.0
    dec_color, hdr_color = deframe_and_decrypt(ext_color, "ColorKey#1", iterations=FAST_ITERS)
    verify_original_integrity(dec_color, hdr_color)
    assert dec_color == raw

    # 2. Pure black/white borders (pixel saturation walls at 0 and 255)
    sat_cover = np.zeros((256, 256), dtype=np.uint8)
    sat_cover[:, 128:] = 255
    sat_frame = encrypt_and_frame(raw[:200], raw[:200], "WallKey#1", iterations=FAST_ITERS)
    sat_res = embed_payload(sat_cover, sat_frame, delta=4.0)
    sat_png = _png_roundtrip(sat_res.stego_image)
    assert _compute_psnr(sat_cover, sat_png) >= 40.0

    ext_sat, _ = extract_frame(sat_png, delta=4.0)
    assert _compute_ber_percent(sat_frame, ext_sat) == 0.0


def test_delta_range_2_to_6_and_negative_security_cases():
    """Verify QIM across delta [2..6] plus clean rejection on unstegoed/tampered images."""
    cover = _make_synthetic_medical_phantom(512, 512)
    raw = b"Delta sweep test medical payload " * 15
    frame = encrypt_and_frame(raw, raw, "DeltaKey#9", iterations=FAST_ITERS)

    for delta in (2.0, 3.0, 4.0, 5.0, 6.0):
        res = embed_payload(cover, frame, delta=delta)
        stego_png = _png_roundtrip(res.stego_image)
        extracted, _ = extract_frame(stego_png, delta=delta)
        assert _compute_ber_percent(frame, extracted) == 0.0, f"BER > 0 at delta={delta}"
        assert _compute_psnr(cover, stego_png) >= 40.0, f"PSNR < 40 dB at delta={delta}"

    # Extract from raw un-embedded cover -> CorruptFrameHeaderError
    with pytest.raises(CorruptFrameHeaderError):
        extract_frame(cover, delta=4.0)

    # Wrong passphrase after successful extraction -> AuthenticationFailedError
    stego = embed_payload(cover, frame, delta=4.0).stego_image
    extracted_ok, _ = extract_frame(stego, delta=4.0)
    with pytest.raises(AuthenticationFailedError):
        deframe_and_decrypt(extracted_ok, "WrongKey#9", iterations=FAST_ITERS)

    # Tamper pixels non-uniformly across rows within 2x2 blocks in LH header region
    # (uniform DC shifts leave LH/HL intact; +6 on even rows shifts LH by +3 mod 4, flipping bits)
    tampered = stego.copy()
    even_rows = tampered[0:4:2, 0:8].astype(np.int16)
    tampered[0:4:2, 0:8] = np.where(even_rows < 245, even_rows + 6, even_rows - 6).astype(np.uint8)
    with pytest.raises((CorruptFrameHeaderError, AuthenticationFailedError)):
        bad_frame, _ = extract_frame(tampered, delta=4.0)
        deframe_and_decrypt(bad_frame, "DeltaKey#9", iterations=FAST_ITERS)

    # Verify extract_raw_bytes matches exact leading bytes
    raw_prefix = extract_raw_bytes(stego, HEADER_SIZE_BYTES, delta=4.0)
    assert raw_prefix == frame[:HEADER_SIZE_BYTES]

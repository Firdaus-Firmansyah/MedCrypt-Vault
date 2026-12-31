"""Image Quality, Visual Fidelity & Bit Error Rate Metrics (Phase 5).

Provides pure, vectorized mathematical evaluators for medical steganography:
- Mean Squared Error (MSE)
- Peak Signal-to-Noise Ratio (PSNR, clinical target >= 40.0 dB)
- Structural Similarity Index (SSIM, 11x11 Gaussian window, clinical target >= 0.990)
- Bit Error Rate (BER, target = 0.00%)
- Integrated ImageQualityReport combining fidelity and spatial Shannon entropy.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Dict, Tuple, Union

import cv2
import numpy as np
from skimage.metrics import structural_similarity

from backend.core.compression.entropy import calculate_image_entropy
from backend.core.exceptions import InvalidImageFormatError

MAX_PIXEL_VALUE: float = 255.0
CLINICAL_PSNR_THRESHOLD_DB: float = 40.0
CLINICAL_SSIM_THRESHOLD: float = 0.990
SSIM_GAUSSIAN_WIN_SIZE: int = 11
SSIM_GAUSSIAN_SIGMA: float = 1.5

BitSequence = Union[bytes, bytearray, np.ndarray]


@dataclass(frozen=True)
class BERReport:
    """Detailed Bit Error Rate comparison between original and extracted payloads.

    Attributes:
        total_bits: Total number of bits compared.
        error_bits: Number of mismatched bits.
        ber_ratio: Fraction of erroneous bits in [0.0, 1.0].
        ber_percent: Percentage of erroneous bits in [0.0, 100.0].
        is_lossless: True when error_bits == 0 (BER == 0.00%).
    """

    total_bits: int
    error_bits: int
    ber_ratio: float
    ber_percent: float
    is_lossless: bool

    def to_dict(self) -> Dict[str, Any]:
        """Serializes report fields to a JSON-compatible dictionary."""
        return {
            "total_bits": self.total_bits,
            "error_bits": self.error_bits,
            "ber_ratio": round(self.ber_ratio, 8),
            "ber_percent": round(self.ber_percent, 4),
            "is_lossless": self.is_lossless,
        }


@dataclass(frozen=True)
class ImageQualityReport:
    """Comprehensive clinical visual-fidelity evaluation between cover and stego images.

    Attributes:
        image_dimensions: (height, width) of the evaluated images.
        mse: Mean Squared Error between cover and stego pixel arrays.
        psnr_db: Peak Signal-to-Noise Ratio in decibels (inf if identical).
        ssim: Structural Similarity Index in [-1.0, 1.0] (11x11 Gaussian window).
        entropy_cover: Spatial Shannon entropy of the cover luminance plane.
        entropy_stego: Spatial Shannon entropy of the stego luminance plane.
        entropy_difference: Absolute difference |entropy_stego - entropy_cover|.
        meets_psnr_target: True if psnr_db >= 40.0 dB.
        meets_ssim_target: True if ssim >= 0.990.
        clinical_verdict: Human-readable Indonesian clinical quality verdict.
    """

    image_dimensions: Tuple[int, int]
    mse: float
    psnr_db: float
    ssim: float
    entropy_cover: float
    entropy_stego: float
    entropy_difference: float
    meets_psnr_target: bool
    meets_ssim_target: bool
    clinical_verdict: str

    def to_dict(self) -> Dict[str, Any]:
        """Serializes quality metrics to a JSON-compatible dictionary."""
        psnr_val: float | None = None if math.isinf(self.psnr_db) else round(self.psnr_db, 4)
        return {
            "image_dimensions": [self.image_dimensions[0], self.image_dimensions[1]],
            "mse": round(self.mse, 6),
            "psnr_db": psnr_val,
            "ssim": round(self.ssim, 6),
            "entropy_cover": round(self.entropy_cover, 4),
            "entropy_stego": round(self.entropy_stego, 4),
            "entropy_difference": round(self.entropy_difference, 4),
            "meets_psnr_target": self.meets_psnr_target,
            "meets_ssim_target": self.meets_ssim_target,
            "clinical_verdict": self.clinical_verdict,
        }


def validate_image_array(image: np.ndarray, *, label: str = "Image") -> None:
    """Validates that an image is a non-empty uint8 2D grayscale or 3-channel array.

    Args:
        image: Candidate NumPy image array.
        label: Descriptive label used in error messages.

    Raises:
        InvalidImageFormatError: If image is not a valid uint8 2D/3-channel ndarray.
    """
    if not isinstance(image, np.ndarray):
        raise InvalidImageFormatError(
            f"{label} must be a NumPy ndarray, got {type(image).__name__}."
        )
    if image.size == 0:
        raise InvalidImageFormatError(f"{label} array cannot be empty.")
    if image.dtype != np.uint8:
        raise InvalidImageFormatError(
            f"{label} dtype must be uint8, got {image.dtype}."
        )
    if image.ndim == 2:
        return
    if image.ndim == 3 and image.shape[2] == 3:
        return
    raise InvalidImageFormatError(
        f"{label} must be 2D grayscale (H, W) or 3-channel color (H, W, 3), "
        f"got shape {image.shape}."
    )


def validate_image_pair(cover: np.ndarray, stego: np.ndarray) -> None:
    """Validates that cover and stego images are compatible uint8 arrays of equal shape.

    Args:
        cover: Original cover image array.
        stego: Stego image array to compare against cover.

    Raises:
        InvalidImageFormatError: If either image is invalid or shapes do not match.
    """
    validate_image_array(cover, label="Cover image")
    validate_image_array(stego, label="Stego image")
    if cover.shape != stego.shape:
        raise InvalidImageFormatError(
            f"Cover image shape {cover.shape} does not match stego image shape {stego.shape}."
        )


def _to_luminance_plane(image: np.ndarray) -> np.ndarray:
    """Returns the 2D grayscale plane or YCrCb luminance (Y) channel for 3-channel images."""
    if image.ndim == 2:
        return image
    return cv2.cvtColor(image, cv2.COLOR_BGR2YCrCb)[:, :, 0]


def calculate_mse(cover: np.ndarray, stego: np.ndarray) -> float:
    """Calculates the Mean Squared Error (MSE) between cover and stego images.

    Formula:
        MSE = (1 / N) * SUM( (I(x, y) - I'(x, y))^2 )

    Args:
        cover: Original uint8 cover image (2D grayscale or 3-channel color).
        stego: Modified uint8 stego image with identical shape to cover.

    Returns:
        float: Non-negative Mean Squared Error value (0.0 for identical images).

    Raises:
        InvalidImageFormatError: If images are invalid or have mismatched shapes.
    """
    validate_image_pair(cover, stego)
    diff = cover.astype(np.float64) - stego.astype(np.float64)
    return float(np.mean(diff * diff))


def calculate_psnr(
    cover: np.ndarray,
    stego: np.ndarray,
    *,
    max_pixel: float = MAX_PIXEL_VALUE,
) -> float:
    """Calculates the Peak Signal-to-Noise Ratio (PSNR) in decibels (dB).

    Formula:
        PSNR = 10 * log10( MAX_I^2 / MSE )

    Args:
        cover: Original uint8 cover image.
        stego: Modified uint8 stego image with identical shape to cover.
        max_pixel: Maximum possible pixel intensity (default 255.0 for 8-bit images).

    Returns:
        float: PSNR in decibels. Returns float('inf') when MSE == 0.0.

    Raises:
        InvalidImageFormatError: If images are invalid or have mismatched shapes.
        ValueError: If max_pixel is not strictly positive.
    """
    if not math.isfinite(max_pixel) or max_pixel <= 0.0:
        raise ValueError(f"max_pixel must be finite and positive, got {max_pixel}.")
    mse = calculate_mse(cover, stego)
    if mse == 0.0:
        return float("inf")
    return float(10.0 * math.log10((max_pixel * max_pixel) / mse))


def calculate_ssim(
    cover: np.ndarray,
    stego: np.ndarray,
    *,
    win_size: int = SSIM_GAUSSIAN_WIN_SIZE,
    sigma: float = SSIM_GAUSSIAN_SIGMA,
) -> float:
    """Calculates the Structural Similarity Index (SSIM) using an 11x11 Gaussian window.

    Follows Wang et al. (2004) with Gaussian weights (sigma=1.5, win_size=11)
    and data_range=255 for 8-bit medical radiographs.

    Args:
        cover: Original uint8 cover image (2D grayscale or 3-channel color).
        stego: Modified uint8 stego image with identical shape to cover.
        win_size: Odd side length of the Gaussian sliding window (default 11).
        sigma: Standard deviation of the Gaussian kernel (default 1.5).

    Returns:
        float: Mean SSIM score in [-1.0, 1.0] (clinical target >= 0.990).

    Raises:
        InvalidImageFormatError: If images are invalid, mismatched, or smaller than 3x3.
        ValueError: If win_size is not an odd integer >= 3 or sigma <= 0.
    """
    validate_image_pair(cover, stego)
    if (
        isinstance(win_size, bool)
        or not isinstance(win_size, int)
        or win_size < 3
        or win_size % 2 == 0
    ):
        raise ValueError(f"win_size must be an odd integer >= 3, got {win_size}.")
    if not math.isfinite(sigma) or sigma <= 0.0:
        raise ValueError(f"sigma must be finite and positive, got {sigma}.")

    min_dim = min(cover.shape[0], cover.shape[1])
    if min_dim < 3:
        raise InvalidImageFormatError(
            f"Image dimensions must be at least 3x3 for SSIM, got {cover.shape[:2]}."
        )

    effective_win = min(win_size, min_dim if min_dim % 2 == 1 else min_dim - 1)
    channel_axis = 2 if cover.ndim == 3 else None

    score = structural_similarity(
        cover,
        stego,
        win_size=effective_win,
        gaussian_weights=True,
        sigma=sigma,
        use_sample_covariance=False,
        data_range=MAX_PIXEL_VALUE,
        channel_axis=channel_axis,
    )
    return float(score)


def _normalize_bit_sequence(data: BitSequence, *, label: str) -> np.ndarray:
    """Converts bytes/bytearray or a binary ndarray into a flat 1D uint8 bit array."""
    if isinstance(data, (bytes, bytearray)):
        if len(data) == 0:
            raise ValueError(f"{label} byte sequence cannot be empty.")
        raw = np.frombuffer(data, dtype=np.uint8)
        return np.unpackbits(raw, bitorder="big")

    if isinstance(data, np.ndarray):
        if data.size == 0:
            raise ValueError(f"{label} bit array cannot be empty.")
        flat = np.asarray(data).ravel()
        if not np.all((flat == 0) | (flat == 1)):
            raise ValueError(f"{label} bit array must contain only binary values 0 or 1.")
        return flat.astype(np.uint8, copy=False)

    raise TypeError(
        f"{label} must be bytes, bytearray, or np.ndarray, got {type(data).__name__}."
    )


def calculate_ber_details(
    original: BitSequence,
    extracted: BitSequence,
) -> BERReport:
    """Calculates detailed Bit Error Rate (BER) statistics between original and extracted bits.

    Args:
        original: Ground-truth payload as bytes/bytearray or binary bit array ({0, 1}).
        extracted: Extracted payload as bytes/bytearray or binary bit array ({0, 1}).

    Returns:
        BERReport: Total bits, error bits, BER ratio, BER percentage, and lossless flag.

    Raises:
        ValueError: If inputs are empty, contain non-binary values, or differ in bit length.
        TypeError: If inputs are not bytes, bytearray, or numpy.ndarray.
    """
    orig_bits = _normalize_bit_sequence(original, label="Original data")
    ext_bits = _normalize_bit_sequence(extracted, label="Extracted data")

    if orig_bits.size != ext_bits.size:
        raise ValueError(
            f"Bit length mismatch: original has {orig_bits.size} bits, "
            f"extracted has {ext_bits.size} bits."
        )

    total_bits = int(orig_bits.size)
    error_bits = int(np.count_nonzero(orig_bits != ext_bits))
    ber_ratio = error_bits / total_bits
    ber_percent = ber_ratio * 100.0

    return BERReport(
        total_bits=total_bits,
        error_bits=error_bits,
        ber_ratio=ber_ratio,
        ber_percent=ber_percent,
        is_lossless=(error_bits == 0),
    )


def calculate_ber(original: BitSequence, extracted: BitSequence) -> float:
    """Calculates the Bit Error Rate (BER) in percent (0.0 to 100.0).

    Formula:
        BER (%) = (count(bit_orig != bit_ext) / total_bits) * 100

    Args:
        original: Ground-truth payload bytes or binary bit array.
        extracted: Extracted payload bytes or binary bit array.

    Returns:
        float: BER percentage (0.00% indicates lossless extraction).
    """
    return calculate_ber_details(original, extracted).ber_percent


def classify_clinical_quality(psnr_db: float, ssim: float) -> str:
    """Classifies stego image visual quality against clinical radiology thresholds.

    Args:
        psnr_db: PSNR value in decibels.
        ssim: SSIM score in [-1.0, 1.0].

    Returns:
        str: Clinical quality verdict string.
    """
    if psnr_db >= CLINICAL_PSNR_THRESHOLD_DB and ssim >= CLINICAL_SSIM_THRESHOLD:
        return "SANGAT BAIK (Bebas Distorsi Klinis)"
    if psnr_db >= 35.0 and ssim >= 0.950:
        return "BAIK (Distorsi Minor)"
    return "PERLU EVALUASI (Distorsi Terdeteksi)"


def evaluate_image_quality(cover: np.ndarray, stego: np.ndarray) -> ImageQualityReport:
    """Runs the full clinical image-fidelity suite (MSE, PSNR, SSIM, Entropy).

    Args:
        cover: Original uint8 cover image.
        stego: Stego uint8 image of matching dimensions.

    Returns:
        ImageQualityReport: Consolidated fidelity metrics and clinical verdict.
    """
    validate_image_pair(cover, stego)

    mse = calculate_mse(cover, stego)
    psnr_db = float("inf") if mse == 0.0 else float(10.0 * math.log10((MAX_PIXEL_VALUE**2) / mse))
    ssim = calculate_ssim(cover, stego)

    cover_lum = _to_luminance_plane(cover)
    stego_lum = _to_luminance_plane(stego)
    entropy_cover = calculate_image_entropy(cover_lum)
    entropy_stego = calculate_image_entropy(stego_lum)
    entropy_diff = abs(entropy_stego - entropy_cover)

    meets_psnr = psnr_db >= CLINICAL_PSNR_THRESHOLD_DB
    meets_ssim = ssim >= CLINICAL_SSIM_THRESHOLD
    verdict = classify_clinical_quality(psnr_db, ssim)

    return ImageQualityReport(
        image_dimensions=(int(cover.shape[0]), int(cover.shape[1])),
        mse=mse,
        psnr_db=psnr_db,
        ssim=ssim,
        entropy_cover=entropy_cover,
        entropy_stego=entropy_stego,
        entropy_difference=entropy_diff,
        meets_psnr_target=meets_psnr,
        meets_ssim_target=meets_ssim,
        clinical_verdict=verdict,
    )

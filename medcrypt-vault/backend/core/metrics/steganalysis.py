"""Forensic Steganalysis & Visual Difference Analytics Engine (Phase 5).

Provides pure, vectorized forensic inspection tools for MedCrypt-Vault:
- Chi-Square (χ²) Pairs-of-Values (PoVs) steganalysis (Westfeld & Pfitzmann)
- Progressive Chi-Square forensic curve for frontend Recharts plotting
- Amplified Difference Map (|I - I'| * amplification, default 20x)
- 256-bin pixel intensity histogram comparison
- 2D Haar DWT sub-band visualization grid (LL, HL, LH, HH)
- Unified cover-vs-stego forensic comparison report
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Dict, List

import cv2
import numpy as np
from scipy.stats import chi2

from backend.core.metrics.quality import (
    ImageQualityReport,
    evaluate_image_quality,
    validate_image_array,
    validate_image_pair,
)
from backend.core.steganography.dwt import decompose_haar_2d

DEFAULT_SIGNIFICANCE_LEVEL: float = 0.05
DEFAULT_DIFF_AMPLIFICATION: float = 20.0
DEFAULT_CURVE_POINTS: int = 20


@dataclass(frozen=True)
class ChiSquareResult:
    """Result of Chi-Square (χ²) Pairs-of-Values (PoVs) steganalysis.

    In Westfeld & Pfitzmann's PoV attack, spatial LSB replacement equalizes
    adjacent histogram bins (2k, 2k+1), driving the χ² statistic toward 0 and
    making `lsb_embedding_probability = chi2.sf(stat, df)` approach 1.0.
    Correspondingly, `p_value = chi2.cdf(stat, df) = 1 - lsb_embedding_probability`
    represents the forensic naturalness score:
        - p_value > 0.05  -> Natural / DWT-stego image (no LSB PoV equalization)
        - p_value <= 0.05 -> Statistical anomaly detected (LSB-like equalization)

    Attributes:
        chi_square_statistic: Summed Pearson χ² statistic across active PoVs.
        degrees_of_freedom: Degrees of freedom (active_pairs - 1, min 1).
        active_pairs: Number of non-empty (2k, 2k+1) Pairs of Values (0..128).
        p_value: Naturalness p-value in [0.0, 1.0] (target > 0.05).
        lsb_embedding_probability: Westfeld-Pfitzmann LSB detection probability (1 - p_value).
        significance_level: Decision threshold alpha (default 0.05).
        passed: True when p_value > significance_level.
        status: Indonesian forensic status label.
    """

    chi_square_statistic: float
    degrees_of_freedom: int
    active_pairs: int
    p_value: float
    lsb_embedding_probability: float
    significance_level: float
    passed: bool
    status: str

    def to_dict(self) -> Dict[str, Any]:
        """Serializes Chi-Square result to a JSON-compatible dictionary."""
        return {
            "chi_square_statistic": round(self.chi_square_statistic, 4),
            "degrees_of_freedom": self.degrees_of_freedom,
            "active_pairs": self.active_pairs,
            "p_value": round(self.p_value, 6),
            "lsb_embedding_probability": round(self.lsb_embedding_probability, 6),
            "significance_level": self.significance_level,
            "passed": self.passed,
            "steganalysis_status": self.status,
        }


@dataclass(frozen=True)
class ChiSquareCurvePoint:
    """Single sample point along a progressive pixel-fraction Chi-Square scan."""

    sample_percent: float
    pixel_count: int
    chi_square_statistic: float
    degrees_of_freedom: int
    p_value: float
    lsb_embedding_probability: float

    def to_dict(self) -> Dict[str, Any]:
        """Serializes curve point for frontend Recharts consumption."""
        return {
            "sample_percent": round(self.sample_percent, 2),
            "pixel_count": self.pixel_count,
            "chi_square_statistic": round(self.chi_square_statistic, 4),
            "degrees_of_freedom": self.degrees_of_freedom,
            "p_value": round(self.p_value, 6),
            "lsb_embedding_probability": round(self.lsb_embedding_probability, 6),
        }


@dataclass(frozen=True)
class DifferenceMapResult:
    """Amplified spatial difference map (|I - I'| * amplification) and statistics."""

    difference_map: np.ndarray
    amplification_factor: float
    max_abs_diff: int
    mean_abs_diff: float
    changed_pixel_count: int
    total_pixels: int
    changed_pixel_percent: float

    def stats_dict(self) -> Dict[str, Any]:
        """Serializes scalar difference statistics without raw image array."""
        return {
            "amplification_factor": self.amplification_factor,
            "max_abs_diff": self.max_abs_diff,
            "mean_abs_diff": round(self.mean_abs_diff, 6),
            "changed_pixel_count": self.changed_pixel_count,
            "total_pixels": self.total_pixels,
            "changed_pixel_percent": round(self.changed_pixel_percent, 4),
        }


@dataclass(frozen=True)
class ForensicComparisonReport:
    """End-to-end forensic comparison between a cover radiograph and a stego image."""

    quality: ImageQualityReport
    cover_chi_square: ChiSquareResult
    stego_chi_square: ChiSquareResult
    chi_square_curve: List[ChiSquareCurvePoint]
    difference_map: DifferenceMapResult
    cover_histogram: np.ndarray
    stego_histogram: np.ndarray
    verdict: str

    def to_summary_dict(self) -> Dict[str, Any]:
        """Serializes forensic comparison metadata (excluding raw image buffers)."""
        return {
            "metrics": self.quality.to_dict(),
            "chi_square_analysis": {
                "cover_chi_square": round(self.cover_chi_square.chi_square_statistic, 4),
                "stego_chi_square": round(self.stego_chi_square.chi_square_statistic, 4),
                "degrees_of_freedom": self.stego_chi_square.degrees_of_freedom,
                "cover_p_value": round(self.cover_chi_square.p_value, 6),
                "stego_p_value": round(self.stego_chi_square.p_value, 6),
                "detection_threshold": self.stego_chi_square.significance_level,
                "passed": self.stego_chi_square.passed,
                "verdict": self.verdict,
                "curve": [pt.to_dict() for pt in self.chi_square_curve],
            },
            "difference_stats": self.difference_map.stats_dict(),
            "histograms": {
                "cover": self.cover_histogram.tolist(),
                "stego": self.stego_histogram.tolist(),
            },
        }


def _extract_luminance_plane(image: np.ndarray) -> np.ndarray:
    """Validates an image and extracts its 2D grayscale or YCrCb luminance plane."""
    validate_image_array(image, label="Image")
    if image.ndim == 2:
        return image
    return cv2.cvtColor(image, cv2.COLOR_BGR2YCrCb)[:, :, 0]


def compute_histogram(image: np.ndarray) -> np.ndarray:
    """Computes the 256-bin pixel intensity histogram of an image's luminance plane.

    Args:
        image: Validated uint8 2D grayscale or 3-channel color image.

    Returns:
        np.ndarray: 1D int64 array of length 256 containing intensity counts.
    """
    plane = _extract_luminance_plane(image)
    return np.bincount(plane.ravel(), minlength=256).astype(np.int64)


def _chi_square_from_histogram(
    hist: np.ndarray,
    *,
    significance_level: float,
) -> ChiSquareResult:
    """Computes Chi-Square PoVs statistics directly from a 256-bin histogram."""
    even_counts = hist[0::2].astype(np.float64)
    odd_counts = hist[1::2].astype(np.float64)
    expected = (even_counts + odd_counts) * 0.5

    active_mask = expected > 0.0
    active_pairs = int(np.count_nonzero(active_mask))

    if active_pairs == 0:
        chi2_stat = 0.0
        df = 1
    else:
        diff = even_counts[active_mask] - expected[active_mask]
        chi2_stat = float(np.sum((diff * diff) / expected[active_mask]))
        df = max(active_pairs - 1, 1)

    lsb_prob = float(chi2.sf(chi2_stat, df))
    p_value = float(chi2.cdf(chi2_stat, df))
    passed = bool(p_value > significance_level)
    status = (
        "LOLOS (Tidak Terdeteksi Anomali)"
        if passed
        else "TERDETEKSI ANOMALI (Indikasi Steganografi LSB)"
    )

    return ChiSquareResult(
        chi_square_statistic=chi2_stat,
        degrees_of_freedom=df,
        active_pairs=active_pairs,
        p_value=p_value,
        lsb_embedding_probability=lsb_prob,
        significance_level=significance_level,
        passed=passed,
        status=status,
    )


def chi_square_steganalysis(
    image: np.ndarray,
    *,
    significance_level: float = DEFAULT_SIGNIFICANCE_LEVEL,
) -> ChiSquareResult:
    """Runs Chi-Square (χ²) Pairs-of-Values (PoVs) steganalysis on an image.

    Evaluates whether adjacent intensity pairs (2k, 2k+1) in the luminance
    histogram have been statistically equalized by spatial LSB replacement:
        χ² = SUM_{k=0}^{127} (h_{2k} - h*_{2k})^2 / h*_{2k},
        h*_{2k} = (h_{2k} + h_{2k+1}) / 2

    Args:
        image: uint8 2D grayscale or 3-channel color image.
        significance_level: Alpha threshold in (0, 1) (default 0.05).

    Returns:
        ChiSquareResult: χ² statistic, degrees of freedom, p-value, and verdict.

    Raises:
        InvalidImageFormatError: If image format or dtype is invalid.
        ValueError: If significance_level is outside (0, 1).
    """
    if not (0.0 < significance_level < 1.0):
        raise ValueError(
            f"significance_level must be strictly between 0 and 1, got {significance_level}."
        )
    hist = compute_histogram(image)
    return _chi_square_from_histogram(hist, significance_level=significance_level)


def compute_chi_square_curve(
    image: np.ndarray,
    *,
    num_points: int = DEFAULT_CURVE_POINTS,
    significance_level: float = DEFAULT_SIGNIFICANCE_LEVEL,
) -> List[ChiSquareCurvePoint]:
    """Computes a progressive Chi-Square curve across cumulative pixel fractions.

    Args:
        image: uint8 2D grayscale or 3-channel color image.
        num_points: Number of cumulative sample points from (100/num_points)% to 100%.
        significance_level: Alpha threshold in (0, 1).

    Returns:
        List[ChiSquareCurvePoint]: Ordered progressive scan points for plotting.

    Raises:
        ValueError: If num_points < 2 or significance_level is invalid.
    """
    if isinstance(num_points, bool) or not isinstance(num_points, int) or num_points < 2:
        raise ValueError(f"num_points must be >= 2, got {num_points}.")
    if not (0.0 < significance_level < 1.0):
        raise ValueError(
            f"significance_level must be strictly between 0 and 1, got {significance_level}."
        )

    plane_flat = _extract_luminance_plane(image).ravel()
    total_pixels = int(plane_flat.size)
    points: List[ChiSquareCurvePoint] = []
    cumulative_hist = np.zeros(256, dtype=np.int64)
    prev_count = 0

    for idx in range(1, num_points + 1):
        fraction = idx / num_points
        count = max(1, min(total_pixels, int(round(total_pixels * fraction))))
        if count > prev_count:
            cumulative_hist += np.bincount(
                plane_flat[prev_count:count], minlength=256
            ).astype(np.int64)
            prev_count = count
        res = _chi_square_from_histogram(
            cumulative_hist, significance_level=significance_level
        )
        points.append(
            ChiSquareCurvePoint(
                sample_percent=fraction * 100.0,
                pixel_count=count,
                chi_square_statistic=res.chi_square_statistic,
                degrees_of_freedom=res.degrees_of_freedom,
                p_value=res.p_value,
                lsb_embedding_probability=res.lsb_embedding_probability,
            )
        )

    return points


def generate_difference_map(
    cover: np.ndarray,
    stego: np.ndarray,
    *,
    amplification: float = DEFAULT_DIFF_AMPLIFICATION,
) -> DifferenceMapResult:
    """Generates an amplified absolute pixel difference map (|I - I'| * amplification).

    Args:
        cover: Original uint8 cover image.
        stego: Modified uint8 stego image with matching shape.
        amplification: Multiplication factor to make subtle distortions visible
            (default 20.0 per TRD specification).

    Returns:
        DifferenceMapResult: Clipped uint8 amplified difference image and statistics.

    Raises:
        InvalidImageFormatError: If images are invalid or shapes differ.
        ValueError: If amplification <= 0.
    """
    validate_image_pair(cover, stego)
    if not math.isfinite(amplification) or amplification <= 0.0:
        raise ValueError(f"amplification must be finite and positive, got {amplification}.")

    abs_diff = np.abs(cover.astype(np.int16) - stego.astype(np.int16))
    amplified = np.clip(np.round(abs_diff.astype(np.float64) * amplification), 0, 255).astype(
        np.uint8
    )

    if abs_diff.ndim == 3:
        changed_mask = np.any(abs_diff > 0, axis=2)
    else:
        changed_mask = abs_diff > 0

    total_pixels = int(cover.shape[0] * cover.shape[1])
    changed_count = int(np.count_nonzero(changed_mask))
    changed_percent = (changed_count / total_pixels) * 100.0

    return DifferenceMapResult(
        difference_map=amplified,
        amplification_factor=float(amplification),
        max_abs_diff=int(np.max(abs_diff)),
        mean_abs_diff=float(np.mean(abs_diff)),
        changed_pixel_count=changed_count,
        total_pixels=total_pixels,
        changed_pixel_percent=changed_percent,
    )


def _normalize_subband_u8(subband: np.ndarray, *, use_abs: bool = False) -> np.ndarray:
    """Normalizes a float64 DWT sub-band matrix into [0, 255] uint8 for visual display."""
    arr = np.abs(subband) if use_abs else subband
    min_val = float(np.min(arr))
    max_val = float(np.max(arr))
    if max_val - min_val < 1e-12:
        return np.zeros(arr.shape, dtype=np.uint8)
    scaled = (arr - min_val) / (max_val - min_val) * 255.0
    return np.clip(np.round(scaled), 0, 255).astype(np.uint8)


def generate_dwt_subband_visualization(image: np.ndarray) -> np.ndarray:
    """Builds a 2x2 visual montage of 1-level 2D Haar DWT sub-bands ([LL|HL] / [LH|HH]).

    Args:
        image: Validated uint8 2D grayscale or 3-channel color image.

    Returns:
        np.ndarray: 2D uint8 visualization grid with shape (2 * sub_H, 2 * sub_W).
    """
    subbands = decompose_haar_2d(image)
    ll_u8 = _normalize_subband_u8(subbands.ll, use_abs=False)
    hl_u8 = _normalize_subband_u8(subbands.hl, use_abs=True)
    lh_u8 = _normalize_subband_u8(subbands.lh, use_abs=True)
    hh_u8 = _normalize_subband_u8(subbands.hh, use_abs=True)

    top_row = np.hstack([ll_u8, hl_u8])
    bottom_row = np.hstack([lh_u8, hh_u8])
    return np.vstack([top_row, bottom_row])


def run_forensic_comparison(
    cover: np.ndarray,
    stego: np.ndarray,
    *,
    amplification: float = DEFAULT_DIFF_AMPLIFICATION,
    significance_level: float = DEFAULT_SIGNIFICANCE_LEVEL,
    curve_points: int = DEFAULT_CURVE_POINTS,
) -> ForensicComparisonReport:
    """Runs complete forensic & quality analytics comparing cover and stego images.

    Combines clinical fidelity metrics (MSE, PSNR, SSIM, Shannon entropy),
    Chi-Square PoVs steganalysis on both images, progressive Chi-Square curve,
    256-bin histograms, and the amplified difference map.

    Args:
        cover: Original uint8 cover image.
        stego: Stego uint8 image of matching shape.
        amplification: Difference map amplification factor (default 20.0).
        significance_level: Chi-Square alpha threshold (default 0.05).
        curve_points: Number of points for progressive Chi-Square curve (default 20).

    Returns:
        ForensicComparisonReport: Structured forensic comparison output.
    """
    if not (0.0 < significance_level < 1.0):
        raise ValueError(
            f"significance_level must be strictly between 0 and 1, got {significance_level}."
        )
    validate_image_pair(cover, stego)

    quality = evaluate_image_quality(cover, stego)
    cover_hist = compute_histogram(cover)
    stego_hist = compute_histogram(stego)
    cover_chi2 = _chi_square_from_histogram(cover_hist, significance_level=significance_level)
    stego_chi2 = _chi_square_from_histogram(stego_hist, significance_level=significance_level)
    curve = compute_chi_square_curve(
        stego,
        num_points=curve_points,
        significance_level=significance_level,
    )
    diff_map = generate_difference_map(cover, stego, amplification=amplification)

    if stego_chi2.passed:
        verdict = "LOLOS UJI FORENSIK (Tidak Ditemukan Indikasi Steganografi LSB)"
    else:
        verdict = "TERDETEKSI ANOMALI FORENSIK (Indikasi Modifikasi Histogram LSB)"

    return ForensicComparisonReport(
        quality=quality,
        cover_chi_square=cover_chi2,
        stego_chi_square=stego_chi2,
        chi_square_curve=curve,
        difference_map=diff_map,
        cover_histogram=cover_hist,
        stego_histogram=stego_hist,
        verdict=verdict,
    )

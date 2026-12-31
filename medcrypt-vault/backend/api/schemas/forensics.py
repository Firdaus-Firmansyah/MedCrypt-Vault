"""Pydantic v2 request and response contracts for ``POST /api/v1/forensics/compare``.

Aligned with ``docs/API.md`` Section 2.3, Phase 5 ``backend.core.metrics``
(``ImageQualityReport``, ``ChiSquareResult``, ``ChiSquareCurvePoint``,
``DifferenceMapResult``, ``ForensicComparisonReport``), and Phase 7 Recharts
visualization requirements (``chi_square_curve`` and 256-bin ``histogram``).
"""

from __future__ import annotations

from typing import Any, List, Literal, Optional, Tuple

from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.api.schemas.common import (
    ensure_finite_float,
    ensure_strict_int,
    normalize_nullable_psnr,
)
from backend.core.metrics.steganalysis import (
    DEFAULT_CURVE_POINTS,
    DEFAULT_DIFF_AMPLIFICATION,
    DEFAULT_SIGNIFICANCE_LEVEL,
    ForensicComparisonReport,
)

HISTOGRAM_BIN_COUNT: int = 256


class ForensicsCompareRequestSchema(BaseModel):
    """Optional tuning parameters for ``POST /api/v1/forensics/compare``."""

    model_config = ConfigDict(extra="forbid")

    amplification: float = Field(
        default=DEFAULT_DIFF_AMPLIFICATION,
        gt=0.0,
        le=100.0,
        description="Difference map amplification multiplier (default: 20.0).",
    )
    curve_points: int = Field(
        default=DEFAULT_CURVE_POINTS,
        ge=2,
        le=100,
        description="Number of cumulative points along the progressive Chi-Square curve.",
    )
    significance_level: float = Field(
        default=DEFAULT_SIGNIFICANCE_LEVEL,
        gt=0.0,
        lt=1.0,
        description="Chi-Square alpha threshold (default: 0.05).",
    )

    @field_validator("amplification", "significance_level", mode="before")
    @classmethod
    def _finite_floats(cls, value: Any) -> float:
        return ensure_finite_float(value)

    @field_validator("curve_points", mode="before")
    @classmethod
    def _strict_curve_points(cls, value: Any) -> int:
        return ensure_strict_int(value, field_name="curve_points")


class ForensicsMetricsSchema(BaseModel):
    """Objective visual fidelity and spatial entropy metrics."""

    model_config = ConfigDict(extra="forbid")

    image_dimensions: Tuple[int, int]
    mse: float = Field(..., ge=0.0)
    psnr_db: Optional[float] = Field(
        default=None,
        description="PSNR in dB; null when cover and stego are identical (MSE=0).",
    )
    ssim: float = Field(..., ge=-1.0, le=1.0)
    entropy_cover: float = Field(..., ge=0.0, le=8.0)
    entropy_stego: float = Field(..., ge=0.0, le=8.0)
    entropy_difference: float = Field(..., ge=0.0, le=8.0)
    meets_psnr_target: bool
    meets_ssim_target: bool
    clinical_verdict: str
    bit_error_rate_percent: Optional[float] = Field(
        default=None,
        ge=0.0,
        le=100.0,
        description="Measured BER (%) ONLY when actual bit comparison was performed; null otherwise.",
    )

    @field_validator("image_dimensions", mode="before")
    @classmethod
    def _validate_dims(cls, value: Any) -> Tuple[int, int]:
        if not isinstance(value, (list, tuple)) or len(value) != 2:
            raise ValueError("image_dimensions must be a 2-element [height, width] pair.")
        h = ensure_strict_int(value[0], field_name="height")
        w = ensure_strict_int(value[1], field_name="width")
        if h <= 0 or w <= 0:
            raise ValueError("image_dimensions entries must be positive integers.")
        return (h, w)

    @field_validator(
        "mse",
        "ssim",
        "entropy_cover",
        "entropy_stego",
        "entropy_difference",
        mode="before",
    )
    @classmethod
    def _finite_metrics(cls, value: Any) -> float:
        return ensure_finite_float(value)

    @field_validator("psnr_db", mode="before")
    @classmethod
    def _normalize_psnr(cls, value: Any) -> Optional[float]:
        return normalize_nullable_psnr(value)

    @field_validator("bit_error_rate_percent", mode="before")
    @classmethod
    def _opt_ber(cls, value: Any) -> Optional[float]:
        return None if value is None else ensure_finite_float(value, field_name="bit_error_rate_percent")


class ChiSquareCurvePointSchema(BaseModel):
    """Single point on the progressive Chi-Square steganalysis curve for Recharts."""

    model_config = ConfigDict(extra="forbid")

    sample_percent: float = Field(..., gt=0.0, le=100.0)
    pixel_count: int = Field(..., ge=1)
    chi_square_statistic: float = Field(..., ge=0.0)
    degrees_of_freedom: int = Field(..., ge=1)
    p_value: float = Field(..., ge=0.0, le=1.0)
    lsb_embedding_probability: float = Field(..., ge=0.0, le=1.0)

    @field_validator("pixel_count", "degrees_of_freedom", mode="before")
    @classmethod
    def _strict_ints(cls, value: Any) -> int:
        return ensure_strict_int(value)

    @field_validator(
        "sample_percent",
        "chi_square_statistic",
        "p_value",
        "lsb_embedding_probability",
        mode="before",
    )
    @classmethod
    def _finite_floats(cls, value: Any) -> float:
        return ensure_finite_float(value)


class ChiSquareAnalysisSchema(BaseModel):
    """Summary of cover vs stego Chi-Square Pairs-of-Values (PoVs) steganalysis."""

    model_config = ConfigDict(extra="forbid")

    cover_chi_square: float = Field(..., ge=0.0)
    stego_chi_square: float = Field(..., ge=0.0)
    degrees_of_freedom: int = Field(..., ge=1)
    cover_p_value: float = Field(..., ge=0.0, le=1.0)
    stego_p_value: float = Field(..., ge=0.0, le=1.0)
    detection_threshold: float = Field(..., gt=0.0, lt=1.0)
    passed: bool
    verdict: str

    @field_validator("degrees_of_freedom", mode="before")
    @classmethod
    def _strict_df(cls, value: Any) -> int:
        return ensure_strict_int(value, field_name="degrees_of_freedom")

    @field_validator(
        "cover_chi_square",
        "stego_chi_square",
        "cover_p_value",
        "stego_p_value",
        "detection_threshold",
        mode="before",
    )
    @classmethod
    def _finite_floats(cls, value: Any) -> float:
        return ensure_finite_float(value)


class DifferenceMapStatsSchema(BaseModel):
    """Scalar statistics describing the amplified spatial difference map."""

    model_config = ConfigDict(extra="forbid")

    amplification_factor: float = Field(..., gt=0.0)
    max_abs_diff: int = Field(..., ge=0, le=255)
    mean_abs_diff: float = Field(..., ge=0.0)
    changed_pixel_count: int = Field(..., ge=0)
    total_pixels: int = Field(..., ge=1)
    changed_pixel_percent: float = Field(..., ge=0.0, le=100.0)

    @field_validator("max_abs_diff", "changed_pixel_count", "total_pixels", mode="before")
    @classmethod
    def _strict_ints(cls, value: Any) -> int:
        return ensure_strict_int(value)

    @field_validator(
        "amplification_factor",
        "mean_abs_diff",
        "changed_pixel_percent",
        mode="before",
    )
    @classmethod
    def _finite_floats(cls, value: Any) -> float:
        return ensure_finite_float(value)


class HistogramComparisonSchema(BaseModel):
    """256-bin luminance intensity histograms for cover and stego images."""

    model_config = ConfigDict(extra="forbid")

    cover: List[int] = Field(..., min_length=HISTOGRAM_BIN_COUNT, max_length=HISTOGRAM_BIN_COUNT)
    stego: List[int] = Field(..., min_length=HISTOGRAM_BIN_COUNT, max_length=HISTOGRAM_BIN_COUNT)

    @field_validator("cover", "stego", mode="before")
    @classmethod
    def _validate_histogram_bins(cls, value: Any) -> List[int]:
        if hasattr(value, "tolist"):
            value = value.tolist()
        if not isinstance(value, (list, tuple)) or len(value) != HISTOGRAM_BIN_COUNT:
            raise ValueError(f"Histogram must contain exactly {HISTOGRAM_BIN_COUNT} bins.")
        bins: List[int] = []
        for idx, count in enumerate(value):
            int_count = ensure_strict_int(count, field_name=f"bin[{idx}]")
            if int_count < 0:
                raise ValueError("Histogram bin counts must be non-negative integers.")
            bins.append(int_count)
        return bins


class ForensicsVisualizationUrlsSchema(BaseModel):
    """Download/preview URLs for generated forensic PNG artifacts."""

    model_config = ConfigDict(extra="forbid")

    difference_map_url: str = Field(..., min_length=1)
    dwt_subband_url: str = Field(..., min_length=1)


class ForensicsCompareResponseSchema(BaseModel):
    """Top-level 200 OK response contract for ``POST /api/v1/forensics/compare``."""

    model_config = ConfigDict(extra="forbid")

    status: Literal["success"] = "success"
    execution_time_ms: float = Field(..., ge=0.0)
    metrics: ForensicsMetricsSchema
    chi_square_analysis: ChiSquareAnalysisSchema
    chi_square_curve: List[ChiSquareCurvePointSchema] = Field(..., min_length=2)
    histogram: HistogramComparisonSchema
    difference_stats: DifferenceMapStatsSchema
    visualization_urls: ForensicsVisualizationUrlsSchema

    @field_validator("execution_time_ms", mode="before")
    @classmethod
    def _finite_duration(cls, value: Any) -> float:
        return ensure_finite_float(value, field_name="execution_time_ms")

    @classmethod
    def from_report(
        cls,
        report: ForensicComparisonReport,
        *,
        difference_map_url: str,
        dwt_subband_url: str,
        execution_time_ms: float,
        bit_error_rate_percent: Optional[float] = None,
    ) -> ForensicsCompareResponseSchema:
        """Builds a validated API response directly from a Phase 5 ``ForensicComparisonReport``."""
        summary = report.to_summary_dict()
        metrics_payload = dict(summary["metrics"])
        metrics_payload["bit_error_rate_percent"] = bit_error_rate_percent

        chi_payload = dict(summary["chi_square_analysis"])
        curve_payload = chi_payload.pop("curve")

        return cls(
            execution_time_ms=execution_time_ms,
            metrics=ForensicsMetricsSchema(**metrics_payload),
            chi_square_analysis=ChiSquareAnalysisSchema(**chi_payload),
            chi_square_curve=[ChiSquareCurvePointSchema(**pt) for pt in curve_payload],
            histogram=HistogramComparisonSchema(
                cover=summary["histograms"]["cover"],
                stego=summary["histograms"]["stego"],
            ),
            difference_stats=DifferenceMapStatsSchema(**summary["difference_stats"]),
            visualization_urls=ForensicsVisualizationUrlsSchema(
                difference_map_url=difference_map_url,
                dwt_subband_url=dwt_subband_url,
            ),
        )

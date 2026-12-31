"""Forensic Quality & Steganalysis Orchestration Service (Phase 6 Stage 4).

Integrates Phase 5 pure forensic analytics (``run_forensic_comparison`` and
``generate_dwt_subband_visualization``) with upload validation, atomic PNG
artifact storage, and Zero-Plaintext audit logging.

Note on scientific interpretation:
    Objective fidelity metrics (MSE, PSNR, SSIM) and first-order Chi-Square
    Pairs-of-Values tests measure specific mathematical distortion and LSB
    histogram anomalies; they do not by themselves guarantee clinical diagnostic
    safety or universal undetectability against all steganalysis methods.
"""

from __future__ import annotations

import time
from typing import Optional

from backend.api.schemas.forensics import (
    ForensicsCompareRequestSchema,
    ForensicsCompareResponseSchema,
)
from backend.api.services.artifact_store import ArtifactStore, StoredArtifact
from backend.api.services.audit_service import AuditService
from backend.api.services.upload_validation import (
    MAX_IMAGE_UPLOAD_BYTES,
    validate_cover_image_bytes,
    validate_stego_image_bytes,
)
from backend.core.metrics import (
    generate_dwt_subband_visualization,
    run_forensic_comparison,
)


class ForensicsService:
    """Orchestrates cover-vs-stego quality evaluation and visual diff generation."""

    def __init__(
        self,
        *,
        audit_service: AuditService,
        artifact_store: ArtifactStore,
    ) -> None:
        self._audit_service = audit_service
        self._artifact_store = artifact_store

    def compare(
        self,
        *,
        cover_image_bytes: bytes,
        stego_image_bytes: bytes,
        request: Optional[ForensicsCompareRequestSchema] = None,
        max_image_bytes: int = MAX_IMAGE_UPLOAD_BYTES,
    ) -> ForensicsCompareResponseSchema:
        """Compares a cover radiograph against a lossless PNG stego image."""
        start_time = time.perf_counter()
        active_req = request or ForensicsCompareRequestSchema()

        # 1. Validate both uploads strictly (cover: PNG/TIFF/BMP; stego: lossless PNG)
        validated_cover = validate_cover_image_bytes(
            cover_image_bytes,
            max_bytes=max_image_bytes,
        )
        validated_stego = validate_stego_image_bytes(
            stego_image_bytes,
            max_bytes=max_image_bytes,
            role="forensics",
        )

        # 2. Run Phase 5 actual forensic analytics and DWT sub-band montage
        report = run_forensic_comparison(
            validated_cover.image,
            validated_stego.image,
            amplification=active_req.amplification,
            significance_level=active_req.significance_level,
            curve_points=active_req.curve_points,
        )
        dwt_grid = generate_dwt_subband_visualization(validated_stego.image)

        diff_artifact: StoredArtifact | None = None
        dwt_artifact: StoredArtifact | None = None

        try:
            # 3. Store lossless visual PNG artifacts atomically
            diff_artifact = self._artifact_store.save_png_artifact(
                report.difference_map.difference_map,
                category="diff",
            )
            dwt_artifact = self._artifact_store.save_png_artifact(
                dwt_grid,
                category="dwt",
            )

            elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 4)

            # BER is None: comparing two images does not extract/compare payload bits
            response = ForensicsCompareResponseSchema.from_report(
                report,
                difference_map_url=diff_artifact.url,
                dwt_subband_url=dwt_artifact.url,
                execution_time_ms=elapsed_ms,
                bit_error_rate_percent=None,
            )

            # 4. Persist Zero-Plaintext forensic audit metadata (artifact SHA-256)
            self._audit_service.record_forensics_activity(
                image_filename=validated_stego.audit_filename,
                image_width=validated_stego.width,
                image_height=validated_stego.height,
                artifact_sha256=validated_stego.sha256_hex,
                status="SUCCESS",
                execution_time_ms=elapsed_ms,
                psnr_db=report.quality.psnr_db,
                ssim_score=round(report.quality.ssim, 6),
                mse_score=round(report.quality.mse, 6),
                chi_square_p_val=round(report.stego_chi_square.p_value, 6),
            )
            return response
        except Exception:
            if diff_artifact is not None:
                self._artifact_store.delete_artifact(diff_artifact.artifact_id)
            if dwt_artifact is not None:
                self._artifact_store.delete_artifact(dwt_artifact.artifact_id)
            raise

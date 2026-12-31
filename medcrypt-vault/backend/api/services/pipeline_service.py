"""Encode and Extract Pipeline Orchestration Service (Phase 6 Stage 4).

Orchestrates the pure Phase 2–5 core modules without modifying core algorithms:
- Encode: upload validation -> LZ77 + Canonical Huffman -> early capacity check
  -> AES-256-GCM + 90-byte MCVT framing -> 2D Haar DWT QIM embedding ->
  quality & Chi-Square evaluation -> lossless PNG artifact storage ->
  Zero-Plaintext audit logging -> ``EncodeResponseSchema``.
- Extract: lossless PNG validation -> 2D-DWT frame extraction ->
  AES-256-GCM authentication & decryption -> decompression -> Layer 2 SHA-256
  integrity verification -> original JSON recovery -> Zero-Plaintext audit
  logging -> ``ExtractResponseSchema``.

Security & Schema Notes:
- Preserves original UTF-8 EHR JSON bytes verbatim (no unnecessary JSON
  re-serialization before compression/hashing).
- Applies ``zeroize_buffer()`` to mutable ``bytearray`` copies in ``finally``
  blocks as best-effort defense-in-depth (without claiming complete CPython
  heap erasure for immutable ``str``/``bytes`` objects).
- Never fabricates BER (uses ``None`` when original reference bits are absent)
  and never fabricates dummy SHA-256 hashes when extract fails authentication
  or encounters a corrupt header (because ``audit_logs.payload_sha256`` is
  ``NOT NULL`` in ``docs/DATABASE.md``).
"""

from __future__ import annotations

import json
import logging
import time
from typing import Any

from backend.api.schemas.pipeline import (
    CompressionMetricsSchema,
    EncodeDataSchema,
    EncodeRequestSchema,
    EncodeResponseSchema,
    ExtractIntegritySchema,
    ExtractRequestSchema,
    ExtractResponseSchema,
    ForensicMetricsSummarySchema,
    ImageQualityMetricsSchema,
    SecurityMetadataSchema,
)
from backend.api.services.artifact_store import ArtifactStore, StoredArtifact
from backend.api.services.audit_service import AuditService
from backend.api.services.upload_validation import (
    MAX_IMAGE_UPLOAD_BYTES,
    validate_cover_image_bytes,
    validate_stego_image_bytes,
)
from backend.core.compression.pipeline import compress_payload, decompress_payload
from backend.core.exceptions import (
    AuthenticationFailedError,
    CapacityExceededError,
    CompressionError,
    CorruptFrameHeaderError,
)
from backend.core.metrics import chi_square_steganalysis, evaluate_image_quality
from backend.core.security import (
    HEADER_SIZE_BYTES,
    PBKDF2_ITERATIONS,
    compute_sha256,
    deframe_and_decrypt,
    encrypt_and_frame,
    verify_original_integrity,
    zeroize_buffer,
)
from backend.core.steganography import (
    calculate_capacity_bytes,
    embed_payload,
    extract_frame,
)

logger = logging.getLogger("medcrypt.api.pipeline")


def _reject_json_constant(constant: str) -> Any:
    raise ValueError(f"Invalid JSON constant: {constant!r}")


class PipelineService:
    """Orchestrates end-to-end medical EHR encode and extract workflows."""

    def __init__(
        self,
        *,
        audit_service: AuditService,
        artifact_store: ArtifactStore,
        pbkdf2_iterations: int = PBKDF2_ITERATIONS,
    ) -> None:
        self._audit_service = audit_service
        self._artifact_store = artifact_store
        self._pbkdf2_iterations = pbkdf2_iterations

    def encode(
        self,
        *,
        cover_image_bytes: bytes,
        request: EncodeRequestSchema,
        max_image_bytes: int = MAX_IMAGE_UPLOAD_BYTES,
    ) -> EncodeResponseSchema:
        """Executes the full compress -> encrypt/frame -> 2D-DWT embed -> evaluate pipeline."""
        start_time = time.perf_counter()

        # 1. Validate & decode cover radiograph (PNG/TIFF/BMP, magic bytes, bomb guard)
        validated_cover = validate_cover_image_bytes(
            cover_image_bytes,
            max_bytes=max_image_bytes,
        )

        # 2. Extract raw UTF-8 EHR bytes verbatim (zero re-serialization)
        raw_ehr_bytes = request.get_raw_ehr_bytes()
        raw_ehr_buf = bytearray(raw_ehr_bytes)
        passphrase_buf = bytearray(request.get_passphrase().encode("utf-8"))
        stored_stego: StoredArtifact | None = None

        try:
            payload_sha256_hex = compute_sha256(raw_ehr_bytes).hex()

            # 3. Phase 2: Adaptive Hybrid Compression (LZ77 + Canonical Huffman) once
            compressed_bytes, comp_metrics = compress_payload(raw_ehr_bytes)

            # 4. Early capacity check before running 600k-iteration PBKDF2 + AES-GCM
            required_frame_bytes = HEADER_SIZE_BYTES + len(compressed_bytes)
            capacity_bytes = calculate_capacity_bytes(validated_cover.image)
            if required_frame_bytes > capacity_bytes:
                elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 4)
                self._audit_service.record_encode_activity(
                    image_filename=validated_cover.audit_filename,
                    image_width=validated_cover.width,
                    image_height=validated_cover.height,
                    payload_sha256=payload_sha256_hex,
                    status="CAPACITY_EXCEEDED",
                    execution_time_ms=elapsed_ms,
                    raw_payload_bytes=comp_metrics["original_size_bytes"],
                    compressed_payload_bytes=comp_metrics["compressed_size_bytes"],
                    compression_ratio=comp_metrics["compression_ratio"],
                )
                raise CapacityExceededError(
                    "Ukuran frame terkompresi melebihi kapasitas sub-band DWT citra.",
                    details={
                        "required_bytes": required_frame_bytes,
                        "capacity_bytes": capacity_bytes,
                    },
                )

            # 5. Phase 3: AES-256-GCM + PBKDF2-HMAC-SHA256 + 90-byte MCVT frame once
            frame_bytes = encrypt_and_frame(
                compressed_data=compressed_bytes,
                original_data=raw_ehr_bytes,
                passphrase=bytes(passphrase_buf),
                iterations=self._pbkdf2_iterations,
            )

            # 6. Phase 4: 2D Haar DWT QIM embedding with user quantization_step
            embed_result = embed_payload(
                validated_cover.image,
                frame_bytes,
                delta=request.quantization_step,
            )

            # 7. Phase 5: Actual visual quality & Chi-Square forensic metrics
            quality_report = evaluate_image_quality(
                validated_cover.image,
                embed_result.stego_image,
            )
            stego_chi2 = chi_square_steganalysis(embed_result.stego_image)

            # 8. Store lossless stego PNG artifact (cleaned up automatically if later step fails)
            stored_stego = self._artifact_store.save_png_artifact(
                embed_result.stego_image,
                category="stego",
            )

            elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 4)

            response = EncodeResponseSchema(
                data=EncodeDataSchema(
                    stego_image_url=stored_stego.url,
                    execution_time_ms=elapsed_ms,
                    quantization_step=embed_result.quant_step,
                    capacity_utilization_percent=embed_result.utilization_percent,
                    ll_subband_unchanged=embed_result.ll_unchanged,
                    compression_metrics=CompressionMetricsSchema(
                        raw_size_bytes=comp_metrics["original_size_bytes"],
                        compressed_size_bytes=comp_metrics["compressed_size_bytes"],
                        reduction_percentage=comp_metrics["space_saving_percent"],
                        compression_ratio=comp_metrics["compression_ratio"],
                        payload_shannon_entropy=comp_metrics["compressed_entropy"],
                        original_shannon_entropy=comp_metrics["original_entropy"],
                    ),
                    image_quality_metrics=ImageQualityMetricsSchema(
                        image_dimensions=quality_report.image_dimensions,
                        mse=round(quality_report.mse, 6),
                        psnr_db=quality_report.psnr_db,
                        ssim=round(quality_report.ssim, 6),
                        clinical_verdict=quality_report.clinical_verdict,
                        meets_psnr_target=quality_report.meets_psnr_target,
                        meets_ssim_target=quality_report.meets_ssim_target,
                    ),
                    forensic_metrics=ForensicMetricsSummarySchema(
                        chi_square_statistic=round(stego_chi2.chi_square_statistic, 4),
                        degrees_of_freedom=stego_chi2.degrees_of_freedom,
                        p_value=round(stego_chi2.p_value, 6),
                        steganalysis_status=stego_chi2.status,
                        passed=stego_chi2.passed,
                    ),
                    security_metadata=SecurityMetadataSchema(
                        sha256_hash=payload_sha256_hex,
                        header_size_bytes=HEADER_SIZE_BYTES,
                    ),
                )
            )

            # 9. Persist Zero-Plaintext audit metadata
            self._audit_service.record_encode_activity(
                image_filename=validated_cover.audit_filename,
                image_width=validated_cover.width,
                image_height=validated_cover.height,
                payload_sha256=payload_sha256_hex,
                status="SUCCESS",
                execution_time_ms=elapsed_ms,
                raw_payload_bytes=comp_metrics["original_size_bytes"],
                compressed_payload_bytes=comp_metrics["compressed_size_bytes"],
                compression_ratio=comp_metrics["compression_ratio"],
                psnr_db=quality_report.psnr_db,
                ssim_score=round(quality_report.ssim, 6),
                mse_score=round(quality_report.mse, 6),
                chi_square_p_val=round(stego_chi2.p_value, 6),
            )
            return response
        except Exception:
            if stored_stego is not None:
                self._artifact_store.delete_artifact(stored_stego.artifact_id)
            raise
        finally:
            zeroize_buffer(raw_ehr_buf)
            zeroize_buffer(passphrase_buf)

    def extract(
        self,
        *,
        stego_image_bytes: bytes,
        request: ExtractRequestSchema,
        max_image_bytes: int = MAX_IMAGE_UPLOAD_BYTES,
    ) -> ExtractResponseSchema:
        """Executes the full 2D-DWT extract -> AES-GCM decrypt -> decompress -> verify pipeline."""
        start_time = time.perf_counter()

        # 1. Validate lossless PNG stego image strictly
        validated_stego = validate_stego_image_bytes(
            stego_image_bytes,
            max_bytes=max_image_bytes,
        )

        passphrase_buf = bytearray(request.get_passphrase().encode("utf-8"))
        recovered_buf: bytearray | None = None

        try:
            # 2. Phase 4: Extract MCVT frame using matching quantization_step
            try:
                frame_bytes, _ = extract_frame(
                    validated_stego.image,
                    delta=request.quantization_step,
                )
            except CorruptFrameHeaderError:
                self._log_unpersisted_decode_failure(
                    status="CORRUPT_DATA",
                    audit_filename=validated_stego.audit_filename,
                    elapsed_ms=(time.perf_counter() - start_time) * 1000.0,
                )
                raise

            # 3. Phase 3: AES-256-GCM authentication & decryption
            try:
                decrypted_compressed, header = deframe_and_decrypt(
                    frame_bytes,
                    bytes(passphrase_buf),
                    iterations=self._pbkdf2_iterations,
                    strict_length=True,
                )
            except AuthenticationFailedError:
                self._log_unpersisted_decode_failure(
                    status="AUTH_FAILED",
                    audit_filename=validated_stego.audit_filename,
                    elapsed_ms=(time.perf_counter() - start_time) * 1000.0,
                )
                raise
            except CorruptFrameHeaderError:
                self._log_unpersisted_decode_failure(
                    status="CORRUPT_DATA",
                    audit_filename=validated_stego.audit_filename,
                    elapsed_ms=(time.perf_counter() - start_time) * 1000.0,
                )
                raise

            # 4. Phase 2: Decompress payload back to exact original bytes
            try:
                recovered_bytes = decompress_payload(decrypted_compressed)
            except Exception as exc:
                self._log_unpersisted_decode_failure(
                    status="CORRUPT_DATA",
                    audit_filename=validated_stego.audit_filename,
                    elapsed_ms=(time.perf_counter() - start_time) * 1000.0,
                )
                raise CompressionError(
                    "Payload terdekripsi gagal didekompresi."
                ) from exc

            recovered_buf = bytearray(recovered_bytes)

            # 5. Layer 2 dual integrity verification (original length + SHA-256 digest)
            try:
                verify_original_integrity(recovered_bytes, header)
            except AuthenticationFailedError:
                self._log_unpersisted_decode_failure(
                    status="AUTH_FAILED",
                    audit_filename=validated_stego.audit_filename,
                    elapsed_ms=(time.perf_counter() - start_time) * 1000.0,
                )
                raise

            # 6. Recover original JSON object (only after full auth & SHA-256 verification)
            try:
                recovered_text = recovered_bytes.decode("utf-8")
                patient_record = json.loads(
                    recovered_text,
                    parse_constant=_reject_json_constant,
                )
            except (UnicodeDecodeError, ValueError) as exc:
                raise CorruptFrameHeaderError(
                    "Payload terpulihkan bukan dokumen JSON UTF-8 yang valid."
                ) from exc

            if not isinstance(patient_record, dict) or not patient_record:
                raise CorruptFrameHeaderError(
                    "Payload terpulihkan harus berupa objek JSON non-kosong."
                )

            verified_sha256_hex = header.sha256_hash.hex()
            elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 4)
            compression_ratio = (
                round(len(recovered_bytes) / header.compressed_size, 4)
                if header.compressed_size > 0
                else None
            )

            # 7. Persist Zero-Plaintext audit metadata for verified extraction
            self._audit_service.record_extract_activity(
                image_filename=validated_stego.audit_filename,
                image_width=validated_stego.width,
                image_height=validated_stego.height,
                payload_sha256=verified_sha256_hex,
                status="SUCCESS",
                execution_time_ms=elapsed_ms,
                raw_payload_bytes=len(recovered_bytes),
                compressed_payload_bytes=header.compressed_size,
                compression_ratio=compression_ratio,
            )

            # BER is None when no external original-bit reference is supplied (never fabricated)
            return ExtractResponseSchema(
                execution_time_ms=elapsed_ms,
                integrity=ExtractIntegritySchema(
                    sha256_verified=True,
                    auth_tag_verified=True,
                    bit_error_rate_percent=None,
                    payload_sha256=verified_sha256_hex,
                ),
                patient_record=patient_record,
            )
        finally:
            zeroize_buffer(passphrase_buf)
            if recovered_buf is not None:
                zeroize_buffer(recovered_buf)

    @staticmethod
    def _log_unpersisted_decode_failure(
        *,
        status: str,
        audit_filename: str,
        elapsed_ms: float,
    ) -> None:
        """Logs sanitized decode failure without fabricating a fake payload_sha256.

        ``audit_logs.payload_sha256`` carries a ``TEXT NOT NULL`` constraint in
        ``docs/DATABASE.md``, while failed/unauthenticated extractions do not
        have a verified EHR payload hash. Rather than fabricating a dummy hash,
        this records safe operational telemetry and preserves schema honesty.
        """
        logger.warning(
            "Decode failed before verified EHR payload was available: "
            "status=%s artifact=%s elapsed_ms=%.2f audit_db_persisted=false "
            "reason=payload_sha256_not_null_schema_conflict",
            status,
            audit_filename,
            elapsed_ms,
        )

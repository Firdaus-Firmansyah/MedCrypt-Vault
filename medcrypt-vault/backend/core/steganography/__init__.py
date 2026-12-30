"""Steganography and frequency-domain transformation package (Phase 4)."""

from .dwt import (
    DWTSubbands,
    MIN_IMAGE_DIMENSION,
    WAVELET_NAME,
    bits_to_bytes,
    bytes_to_bits,
    calculate_capacity_bits,
    calculate_capacity_bytes,
    decompose_haar_2d,
    reconstruct_haar_2d,
    validate_cover_image,
)
from .embedder import (
    DEFAULT_QUANT_STEP,
    DWTEmbedder,
    EmbeddingResult,
    MAX_QUANT_STEP,
    MIN_QUANT_STEP,
    embed_payload,
    validate_quant_step,
)
from .extractor import (
    DWTExtractor,
    extract_frame,
    extract_raw_bits,
    extract_raw_bytes,
)

__all__ = [
    "DEFAULT_QUANT_STEP",
    "DWTEmbedder",
    "DWTExtractor",
    "DWTSubbands",
    "EmbeddingResult",
    "MAX_QUANT_STEP",
    "MIN_IMAGE_DIMENSION",
    "MIN_QUANT_STEP",
    "WAVELET_NAME",
    "bits_to_bytes",
    "bytes_to_bits",
    "calculate_capacity_bits",
    "calculate_capacity_bytes",
    "decompose_haar_2d",
    "embed_payload",
    "extract_frame",
    "extract_raw_bits",
    "extract_raw_bytes",
    "reconstruct_haar_2d",
    "validate_cover_image",
    "validate_quant_step",
]

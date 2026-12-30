"""2D-DWT Quantization Index Modulation (QIM) Extractor (Phase 4).

Performs two-stage extraction aligned with the 90-byte MCVT binary frame header
from Phase 3 (backend/core/security/framing.py):
    Stage 1: Read the leading 720 bits (90 bytes) from LH (then HL) and validate
             the MCVT signature & protocol version via peek_frame_header().
    Stage 2: Determine exact total_frame_size (90 + compressed_size), verify
             bounds against image capacity, extract all required bits, and
             validate frame structure via unpack_frame(strict_length=True).
"""

from __future__ import annotations

from typing import Tuple

import numpy as np

from backend.core.exceptions import CorruptFrameHeaderError
from backend.core.security.framing import (
    FrameHeader,
    HEADER_SIZE_BYTES,
    peek_frame_header,
    unpack_frame,
)
from .dwt import (
    bits_to_bytes,
    calculate_capacity_bits,
    decompose_haar_2d,
    usable_subband_shape,
    validate_cover_image,
)
from .embedder import (
    DEFAULT_QUANT_STEP,
    _qim_extract_flat,
    _split_lh_hl_slices,
    validate_quant_step,
)


def extract_raw_bits(
    stego_image: np.ndarray,
    num_bits: int,
    delta: float = DEFAULT_QUANT_STEP,
) -> np.ndarray:
    """Extracts the first num_bits QIM-encoded bits from LH (then HL) sub-bands.

    Args:
        stego_image: Input uint8 stego image (2D grayscale or 3-channel color).
        num_bits: Number of bits to read sequentially from LH then HL.
        delta: QIM quantization step used during embedding (default: 4.0).

    Returns:
        np.ndarray: 1D uint8 array of extracted bits in {0, 1}.

    Raises:
        InvalidImageFormatError: If stego_image format/dtype/size is invalid.
        ValueError: If num_bits is negative or delta is out of range.
        CorruptFrameHeaderError: If num_bits exceeds available sub-band capacity.
    """
    validate_cover_image(stego_image)
    quant_step = validate_quant_step(delta)
    if num_bits < 0:
        raise ValueError(f"num_bits must be non-negative, got {num_bits}.")
    if num_bits == 0:
        return np.empty(0, dtype=np.uint8)

    capacity_bits = calculate_capacity_bits(stego_image)
    if num_bits > capacity_bits:
        raise CorruptFrameHeaderError(
            f"Requested {num_bits} bits exceeds image DWT capacity of {capacity_bits} bits.",
            details={"requested_bits": num_bits, "capacity_bits": capacity_bits},
        )

    subbands = decompose_haar_2d(stego_image)
    uh, uw = usable_subband_shape(subbands.original_shape)
    lh_flat = subbands.lh[:uh, :uw].ravel(order="C")
    hl_flat = subbands.hl[:uh, :uw].ravel(order="C")
    lh_count, hl_count = _split_lh_hl_slices(lh_flat.size, num_bits)

    parts = [_qim_extract_flat(lh_flat[:lh_count], quant_step)]
    if hl_count > 0:
        parts.append(_qim_extract_flat(hl_flat[:hl_count], quant_step))
    return np.concatenate(parts)


def extract_raw_bytes(
    stego_image: np.ndarray,
    num_bytes: int,
    delta: float = DEFAULT_QUANT_STEP,
) -> bytes:
    """Extracts the first num_bytes from LH (then HL) sub-bands.

    Args:
        stego_image: Input uint8 stego image.
        num_bytes: Number of whole bytes to extract.
        delta: QIM quantization step used during embedding (default: 4.0).

    Returns:
        bytes: Extracted byte sequence.
    """
    if num_bytes < 0:
        raise ValueError(f"num_bytes must be non-negative, got {num_bytes}.")
    bits = extract_raw_bits(stego_image, num_bytes * 8, delta=delta)
    return bits_to_bytes(bits)


class DWTExtractor:
    """Two-stage 2D Haar DWT QIM extractor for MCVT-framed payloads."""

    def __init__(self, delta: float = DEFAULT_QUANT_STEP) -> None:
        """Initializes the extractor with a validated quantization step delta.

        Args:
            delta: QIM quantization step in [2.0, 6.0] (default: 4.0).
        """
        self.delta = validate_quant_step(delta)

    def extract(self, stego_image: np.ndarray) -> Tuple[bytes, FrameHeader]:
        """Extracts and structurally validates an MCVT binary frame from stego_image.

        Args:
            stego_image: Input uint8 stego image (lossless PNG decoded).

        Returns:
            Tuple[bytes, FrameHeader]: (full_frame_bytes, parsed_header).

        Raises:
            InvalidImageFormatError: If stego_image format/dtype/size is invalid.
            CorruptFrameHeaderError: If MCVT magic header is missing/invalid,
                version is unsupported, or declared size exceeds image capacity.
        """
        validate_cover_image(stego_image)
        capacity_bits = calculate_capacity_bits(stego_image)
        header_bits = HEADER_SIZE_BYTES * 8

        if capacity_bits < header_bits:
            raise CorruptFrameHeaderError(
                f"Image capacity ({capacity_bits} bits) is too small to hold the "
                f"{HEADER_SIZE_BYTES}-byte MCVT header ({header_bits} bits)."
            )

        # Single Haar decomposition reused for both Stage 1 and Stage 2
        subbands = decompose_haar_2d(stego_image)
        uh, uw = usable_subband_shape(subbands.original_shape)
        lh_flat = subbands.lh[:uh, :uw].ravel(order="C")
        hl_flat = subbands.hl[:uh, :uw].ravel(order="C")

        # Stage 1: Parse leading 90-byte MCVT header
        lh_hdr_count, hl_hdr_count = _split_lh_hl_slices(lh_flat.size, header_bits)
        hdr_bit_parts = [_qim_extract_flat(lh_flat[:lh_hdr_count], self.delta)]
        if hl_hdr_count > 0:
            hdr_bit_parts.append(_qim_extract_flat(hl_flat[:hl_hdr_count], self.delta))
        header_bytes = bits_to_bytes(np.concatenate(hdr_bit_parts))
        header = peek_frame_header(header_bytes)

        # Stage 2: Extract exact full frame based on declared compressed_size
        total_bytes = header.total_frame_size
        total_bits = total_bytes * 8
        if total_bits > capacity_bits:
            raise CorruptFrameHeaderError(
                "Declared MCVT frame size exceeds image embedding capacity.",
                details={
                    "declared_frame_bytes": total_bytes,
                    "capacity_bytes": capacity_bits // 8,
                },
            )

        lh_count, hl_count = _split_lh_hl_slices(lh_flat.size, total_bits)
        frame_bit_parts = [_qim_extract_flat(lh_flat[:lh_count], self.delta)]
        if hl_count > 0:
            frame_bit_parts.append(_qim_extract_flat(hl_flat[:hl_count], self.delta))
        frame_bytes = bits_to_bytes(np.concatenate(frame_bit_parts))

        validated_header, _ = unpack_frame(frame_bytes, strict_length=True)
        return frame_bytes, validated_header


def extract_frame(
    stego_image: np.ndarray,
    delta: float = DEFAULT_QUANT_STEP,
) -> Tuple[bytes, FrameHeader]:
    """Convenience wrapper to extract a validated MCVT frame from a stego image.

    Args:
        stego_image: Input uint8 stego image.
        delta: QIM quantization step used during embedding (default: 4.0).

    Returns:
        Tuple[bytes, FrameHeader]: (full_frame_bytes, parsed_header).
    """
    return DWTExtractor(delta=delta).extract(stego_image)

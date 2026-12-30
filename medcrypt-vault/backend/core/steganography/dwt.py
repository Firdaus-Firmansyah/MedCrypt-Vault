"""2D Haar Discrete Wavelet Transform (DWT) utilities for MedCrypt-Vault (Phase 4).

Provides lossless-friendly 2D Haar decomposition and reconstruction tailored to
medical imaging (grayscale 2D radiographs and 3-channel color images via YCrCb
luminance separation), along with vectorized bit/byte packing helpers.

PyWavelets coefficient convention:
    pywt.dwt2(plane, "haar") -> (LL, (LH, HL, HH))
    - LL: Low-frequency approximation (vital anatomy — must remain untouched)
    - LH: Horizontal detail sub-band (embedding region 1)
    - HL: Vertical detail sub-band (embedding region 2)
    - HH: Diagonal detail sub-band (reserved / untouched)
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Tuple

import cv2
import numpy as np
import pywt

from backend.core.exceptions import InvalidImageFormatError

MIN_IMAGE_DIMENSION: int = 16
WAVELET_NAME: str = "haar"


@dataclass
class DWTSubbands:
    """Container for 1-level 2D Haar DWT sub-bands and reconstruction metadata.

    Attributes:
        ll: Approximation sub-band (float64, shape H/2 x W/2).
        lh: Horizontal detail sub-band (float64, shape H/2 x W/2).
        hl: Vertical detail sub-band (float64, shape H/2 x W/2).
        hh: Diagonal detail sub-band (float64, shape H/2 x W/2).
        original_shape: Original image shape before optional odd-dimension padding.
        padded_hw: (height, width) after optional edge padding to even dimensions.
        is_color: True if the input image was 3-channel BGR/RGB.
        cr_channel: Preserved Cr chrominance plane for color images, else None.
        cb_channel: Preserved Cb chrominance plane for color images, else None.
    """

    ll: np.ndarray
    lh: np.ndarray
    hl: np.ndarray
    hh: np.ndarray
    original_shape: Tuple[int, ...]
    padded_hw: Tuple[int, int]
    is_color: bool
    cr_channel: np.ndarray | None = None
    cb_channel: np.ndarray | None = None


def validate_cover_image(image: np.ndarray) -> None:
    """Validates that an image array is suitable for 2D Haar DWT steganography.

    Args:
        image: Candidate cover or stego image array (uint8, 2D grayscale or
            3-channel BGR/RGB).

    Raises:
        InvalidImageFormatError: If image is not a uint8 2D/3-channel ndarray
            or is smaller than 16x16 pixels.
    """
    if not isinstance(image, np.ndarray):
        raise InvalidImageFormatError(
            f"Image must be a NumPy ndarray, got {type(image).__name__}."
        )
    if image.dtype != np.uint8:
        raise InvalidImageFormatError(
            f"Image dtype must be uint8, got {image.dtype}."
        )
    if image.ndim == 2:
        height, width = image.shape
    elif image.ndim == 3 and image.shape[2] == 3:
        height, width = image.shape[:2]
    else:
        raise InvalidImageFormatError(
            "Image must be 2D grayscale (H, W) or 3-channel color (H, W, 3), "
            f"got shape {image.shape}."
        )

    if height < MIN_IMAGE_DIMENSION or width < MIN_IMAGE_DIMENSION:
        raise InvalidImageFormatError(
            f"Image dimensions must be at least {MIN_IMAGE_DIMENSION}x{MIN_IMAGE_DIMENSION}, "
            f"got {height}x{width}."
        )


def usable_subband_shape(original_shape: Tuple[int, ...]) -> Tuple[int, int]:
    """Returns (rows, cols) of complete non-padded 2x2 Haar blocks for embedding.

    Edge-padded rows/columns produced for odd dimensions duplicate boundary pixels,
    so cropping and re-padding discards independent LH/HL/HH degrees of freedom.
    Restricting embedding to floor(H/2) x floor(W/2) keeps boundary pixels intact
    and guarantees exact BER = 0.00% on odd-sized images.
    """
    return original_shape[0] // 2, original_shape[1] // 2


def calculate_capacity_bits(image: np.ndarray) -> int:
    """Returns total embedding capacity in bits across usable LH and HL blocks.

    Each 1-level Haar decomposition of an image of size (H, W) yields
    (H // 2) * (W // 2) complete non-padded 2x2 blocks per sub-band. Embedding
    1 bit per coefficient in both LH and HL yields 2 * (H // 2) * (W // 2) bits.

    Args:
        image: Validated uint8 cover or stego image.

    Returns:
        int: Maximum payload size in bits.
    """
    validate_cover_image(image)
    sub_h, sub_w = usable_subband_shape(image.shape)
    return sub_h * sub_w * 2


def calculate_capacity_bytes(image: np.ndarray) -> int:
    """Returns total embedding capacity in whole bytes across LH and HL sub-bands.

    Args:
        image: Validated uint8 cover or stego image.

    Returns:
        int: Maximum payload size in bytes.
    """
    return calculate_capacity_bits(image) // 8


def decompose_haar_2d(image: np.ndarray) -> DWTSubbands:
    """Applies a 1-level 2D Haar DWT to an image.

    For 3-channel color images (OpenCV BGR or RGB 3-channel arrays), converts
    to YCrCb and transforms only the luminance (Y) channel so chrominance stays
    visually preserved. Odd dimensions are edge-padded by 1 pixel to even size.

    Args:
        image: Input uint8 image (2D grayscale or 3-channel color).

    Returns:
        DWTSubbands: Sub-band coefficient matrices and reconstruction metadata.
    """
    validate_cover_image(image)
    original_shape = tuple(image.shape)

    if image.ndim == 3:
        ycrcb = cv2.cvtColor(image, cv2.COLOR_BGR2YCrCb)
        y_plane = ycrcb[:, :, 0]
        cr_channel = ycrcb[:, :, 1].copy()
        cb_channel = ycrcb[:, :, 2].copy()
        is_color = True
    else:
        y_plane = image
        cr_channel = None
        cb_channel = None
        is_color = False

    height, width = y_plane.shape
    pad_h = height % 2
    pad_w = width % 2
    if pad_h or pad_w:
        y_padded = np.pad(y_plane, ((0, pad_h), (0, pad_w)), mode="edge")
    else:
        y_padded = y_plane

    ll, (lh, hl, hh) = pywt.dwt2(y_padded.astype(np.float64), WAVELET_NAME)

    return DWTSubbands(
        ll=ll,
        lh=lh,
        hl=hl,
        hh=hh,
        original_shape=original_shape,
        padded_hw=tuple(y_padded.shape),
        is_color=is_color,
        cr_channel=cr_channel,
        cb_channel=cb_channel,
    )


def reconstruct_haar_2d(subbands: DWTSubbands) -> np.ndarray:
    """Reconstructs a uint8 spatial image from 1-level 2D Haar DWT sub-bands.

    Applies 2D Inverse Haar DWT, trims any odd-dimension padding, rounds and
    clips luminance values to [0, 255], and merges Cr/Cb channels back for
    color images.

    Args:
        subbands: DWTSubbands containing LL, LH, HL, HH and metadata.

    Returns:
        np.ndarray: Reconstructed uint8 image matching subbands.original_shape.
    """
    orig_h, orig_w = subbands.original_shape[:2]
    y_rec = pywt.idwt2(
        (subbands.ll, (subbands.lh, subbands.hl, subbands.hh)),
        WAVELET_NAME,
    )
    y_cropped = y_rec[:orig_h, :orig_w]
    y_u8 = np.clip(np.round(y_cropped), 0, 255).astype(np.uint8)

    if subbands.is_color:
        if subbands.cr_channel is None or subbands.cb_channel is None:
            raise InvalidImageFormatError(
                "Missing Cr/Cb chrominance channels during color reconstruction."
            )
        ycrcb = cv2.merge([y_u8, subbands.cr_channel, subbands.cb_channel])
        return cv2.cvtColor(ycrcb, cv2.COLOR_YCrCb2BGR)

    return y_u8


def bytes_to_bits(data: bytes) -> np.ndarray:
    """Unpacks a byte sequence into a 1D uint8 array of big-endian bits (0/1).

    Args:
        data: Input byte sequence.

    Returns:
        np.ndarray: 1D array of length len(data) * 8 with values in {0, 1}.
    """
    if not data:
        return np.empty(0, dtype=np.uint8)
    raw = np.frombuffer(data, dtype=np.uint8)
    return np.unpackbits(raw, bitorder="big")


def bits_to_bytes(bits: np.ndarray) -> bytes:
    """Packs a 1D array of big-endian bits (0/1) back into bytes.

    Args:
        bits: 1D array of binary values whose length is a multiple of 8.

    Returns:
        bytes: Packed byte sequence.

    Raises:
        ValueError: If bit array length is not a multiple of 8.
    """
    flat = np.asarray(bits, dtype=np.uint8).ravel()
    if flat.size % 8 != 0:
        raise ValueError(f"Bit array length must be a multiple of 8, got {flat.size}.")
    if flat.size == 0:
        return b""
    return np.packbits(flat, bitorder="big").tobytes()

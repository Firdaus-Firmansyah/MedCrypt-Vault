"""Binary Payload Framing Engine for MedCrypt-Vault (90-Byte MCVT Header).

Serializes and validates the exact 90-byte binary frame format specified in
docs/TRD.md Section 3:

    Offset  Len  Field             Format
    0x00     4   Magic Header      b"MCVT"
    0x04     2   Version Flag      uint16 BE (0x0100 = v1.0)
    0x06    16   Salt              16-byte PBKDF2 random salt
    0x16    12   Nonce / IV        12-byte AES-256-GCM random nonce
    0x22     4   Compressed Size   uint32 BE (encrypted payload length in bytes)
    0x26     4   Original Size     uint32 BE (uncompressed EHR length in bytes)
    0x2A    16   Auth Tag          16-byte AES-256-GCM authentication tag
    0x3A    32   SHA-256 Hash      32-byte digest of original uncompressed data
    0x5A     N   Encrypted Payload Ciphertext bytes

Associated Authenticated Data (AAD) covers all 74 immutable metadata bytes
(magic, version, salt, nonce, compressed_size, original_size, sha256_hash) so
any modification to the frame header fails AES-GCM verification immediately.
"""

from __future__ import annotations

from dataclasses import dataclass
import os
import struct
from typing import Tuple

from backend.core.exceptions import AuthenticationFailedError, CorruptFrameHeaderError
from .cipher import (
    AES256GCMCipher,
    AUTH_TAG_SIZE_BYTES,
    NONCE_SIZE_BYTES,
    PBKDF2_ITERATIONS,
    SALT_SIZE_BYTES,
    SHA256_SIZE_BYTES,
    compute_sha256,
    verify_sha256,
)

MAGIC_HEADER: bytes = b"MCVT"
FORMAT_VERSION: int = 0x0100

HEADER_STRUCT: struct.Struct = struct.Struct(">4sH16s12sII16s32s")
AAD_STRUCT: struct.Struct = struct.Struct(">4sH16s12sII32s")
HEADER_SIZE_BYTES: int = HEADER_STRUCT.size  # 90 bytes
AAD_SIZE_BYTES: int = AAD_STRUCT.size  # 74 bytes

assert HEADER_SIZE_BYTES == 90, f"Expected 90-byte MCVT header, got {HEADER_SIZE_BYTES}"
assert AAD_SIZE_BYTES == 74, f"Expected 74-byte AAD, got {AAD_SIZE_BYTES}"

SUPPORTED_VERSIONS: frozenset[int] = frozenset({FORMAT_VERSION})


def build_aad(
    salt: bytes,
    nonce: bytes,
    compressed_size: int,
    original_size: int,
    sha256_hash: bytes,
    *,
    magic: bytes = MAGIC_HEADER,
    version: int = FORMAT_VERSION,
) -> bytes:
    """Builds the 74-byte Associated Authenticated Data (AAD) for AES-GCM.

    Binds magic bytes, version, salt, nonce, size metadata, and original
    SHA-256 digest to the GCM authentication tag.

    Args:
        salt: 16-byte PBKDF2 salt.
        nonce: 12-byte AES-GCM nonce.
        compressed_size: Length of encrypted payload in bytes.
        original_size: Length of original uncompressed EHR data in bytes.
        sha256_hash: 32-byte SHA-256 digest of original uncompressed EHR data.
        magic: 4-byte magic identifier (defaults to b"MCVT").
        version: 16-bit protocol version (defaults to 0x0100).

    Returns:
        bytes: Packed 74-byte AAD buffer.
    """
    return AAD_STRUCT.pack(
        magic,
        version,
        salt,
        nonce,
        compressed_size,
        original_size,
        sha256_hash,
    )


@dataclass(frozen=True)
class FrameHeader:
    """Parsed representation of the 90-byte MedCrypt-Vault binary header.

    Attributes:
        magic: 4-byte protocol signature (must equal b"MCVT").
        version: 16-bit major/minor version flag (0x0100 for v1.0).
        salt: 16-byte random PBKDF2 salt.
        nonce: 12-byte random AES-256-GCM nonce.
        compressed_size: Length of encrypted payload in bytes (N).
        original_size: Length of original uncompressed EHR data in bytes.
        auth_tag: 16-byte AES-256-GCM authentication tag.
        sha256_hash: 32-byte SHA-256 digest of original uncompressed EHR data.
    """

    salt: bytes
    nonce: bytes
    compressed_size: int
    original_size: int
    auth_tag: bytes
    sha256_hash: bytes
    magic: bytes = MAGIC_HEADER
    version: int = FORMAT_VERSION

    def validate(self) -> None:
        """Validates header magic, version, field lengths, and uint32 bounds.

        Raises:
            CorruptFrameHeaderError: If any header field is malformed.
        """
        if self.magic != MAGIC_HEADER:
            raise CorruptFrameHeaderError(
                "Invalid frame magic header.",
                details={"expected": MAGIC_HEADER.decode("ascii"), "got": self.magic.hex()},
            )
        if self.version not in SUPPORTED_VERSIONS:
            raise CorruptFrameHeaderError(
                f"Unsupported MCVT frame version: 0x{self.version:04X}.",
                details={"version": f"0x{self.version:04X}"},
            )
        if len(self.salt) != SALT_SIZE_BYTES:
            raise CorruptFrameHeaderError(
                f"Invalid salt length: expected {SALT_SIZE_BYTES}, got {len(self.salt)}."
            )
        if len(self.nonce) != NONCE_SIZE_BYTES:
            raise CorruptFrameHeaderError(
                f"Invalid nonce length: expected {NONCE_SIZE_BYTES}, got {len(self.nonce)}."
            )
        if len(self.auth_tag) != AUTH_TAG_SIZE_BYTES:
            raise CorruptFrameHeaderError(
                f"Invalid auth tag length: expected {AUTH_TAG_SIZE_BYTES}, got {len(self.auth_tag)}."
            )
        if len(self.sha256_hash) != SHA256_SIZE_BYTES:
            raise CorruptFrameHeaderError(
                f"Invalid SHA-256 length: expected {SHA256_SIZE_BYTES}, got {len(self.sha256_hash)}."
            )
        if self.compressed_size < 0 or self.compressed_size > 0xFFFFFFFF:
            raise CorruptFrameHeaderError(
                f"Invalid compressed_size value: {self.compressed_size}."
            )
        if self.original_size < 0 or self.original_size > 0xFFFFFFFF:
            raise CorruptFrameHeaderError(f"Invalid original_size value: {self.original_size}.")

    def to_aad(self) -> bytes:
        """Returns the 74-byte AAD bound to this frame header."""
        self.validate()
        return build_aad(
            salt=self.salt,
            nonce=self.nonce,
            compressed_size=self.compressed_size,
            original_size=self.original_size,
            sha256_hash=self.sha256_hash,
            magic=self.magic,
            version=self.version,
        )

    def to_bytes(self) -> bytes:
        """Serializes this header into exactly 90 big-endian bytes."""
        self.validate()
        return HEADER_STRUCT.pack(
            self.magic,
            self.version,
            self.salt,
            self.nonce,
            self.compressed_size,
            self.original_size,
            self.auth_tag,
            self.sha256_hash,
        )

    @property
    def total_frame_size(self) -> int:
        """Returns total expected frame byte length (90-byte header + payload)."""
        return HEADER_SIZE_BYTES + self.compressed_size

    @classmethod
    def from_bytes(cls, raw_bytes: bytes) -> "FrameHeader":
        """Parses and validates a 90-byte MCVT header from a byte buffer.

        Args:
            raw_bytes: Byte buffer containing at least 90 bytes.

        Returns:
            FrameHeader: Validated header dataclass.

        Raises:
            CorruptFrameHeaderError: If buffer is truncated, magic bytes do not
                match b"MCVT", or version is unsupported.
        """
        if len(raw_bytes) < HEADER_SIZE_BYTES:
            raise CorruptFrameHeaderError(
                f"Frame header truncated: expected at least {HEADER_SIZE_BYTES} bytes, "
                f"got {len(raw_bytes)}."
            )

        magic, version, salt, nonce, compressed_size, original_size, auth_tag, sha256_hash = (
            HEADER_STRUCT.unpack_from(raw_bytes, 0)
        )
        header = cls(
            magic=magic,
            version=version,
            salt=salt,
            nonce=nonce,
            compressed_size=compressed_size,
            original_size=original_size,
            auth_tag=auth_tag,
            sha256_hash=sha256_hash,
        )
        header.validate()
        return header


def peek_frame_header(raw_bytes: bytes) -> FrameHeader:
    """Parses and validates only the leading 90-byte MCVT header prefix.

    Designed for two-stage steganography extraction (Phase 4) so the extractor
    can read the first 720 bits (90 bytes), validate the MCVT signature, and
    determine exact total frame size before decoding remaining sub-band bits.

    Args:
        raw_bytes: Byte buffer containing at least the 90-byte header prefix.

    Returns:
        FrameHeader: Validated header dataclass.

    Raises:
        CorruptFrameHeaderError: If the prefix is truncated, magic bytes are
            invalid, or version is unsupported.
    """
    return FrameHeader.from_bytes(raw_bytes[:HEADER_SIZE_BYTES])


def pack_frame(header: FrameHeader, encrypted_payload: bytes) -> bytes:
    """Packs a validated 90-byte header and encrypted payload into one frame.

    Args:
        header: FrameHeader whose compressed_size matches len(encrypted_payload).
        encrypted_payload: AES-256-GCM ciphertext bytes (excluding tag).

    Returns:
        bytes: Complete binary frame ready for DWT steganography embedding.

    Raises:
        CorruptFrameHeaderError: If header is invalid or payload length mismatches.
    """
    header.validate()
    if len(encrypted_payload) != header.compressed_size:
        raise CorruptFrameHeaderError(
            "Encrypted payload length does not match header compressed_size.",
            details={
                "header_compressed_size": header.compressed_size,
                "actual_payload_length": len(encrypted_payload),
            },
        )
    return header.to_bytes() + encrypted_payload


def unpack_frame(
    frame_bytes: bytes,
    *,
    strict_length: bool = True,
) -> Tuple[FrameHeader, bytes]:
    """Parses and extracts the header and ciphertext from a binary MCVT frame.

    Args:
        frame_bytes: Binary stream extracted from stego image or transport.
        strict_length: When True, raises CorruptFrameHeaderError if trailing
            bytes exist beyond header.compressed_size. Set False when reading
            from a fixed-capacity DWT coefficient buffer with padding.

    Returns:
        Tuple[FrameHeader, bytes]: Parsed header and encrypted payload bytes.

    Raises:
        CorruptFrameHeaderError: If header is invalid, truncated, or length
            does not match expected frame boundaries.
    """
    header = FrameHeader.from_bytes(frame_bytes)
    payload_start = HEADER_SIZE_BYTES
    payload_end = payload_start + header.compressed_size

    if len(frame_bytes) < payload_end:
        raise CorruptFrameHeaderError(
            f"Frame payload truncated: expected {header.compressed_size} bytes, "
            f"got {len(frame_bytes) - payload_start}."
        )
    if strict_length and len(frame_bytes) != payload_end:
        raise CorruptFrameHeaderError(
            f"Frame length mismatch: expected {payload_end} bytes, got {len(frame_bytes)}."
        )

    return header, frame_bytes[payload_start:payload_end]


def encrypt_and_frame(
    compressed_data: bytes,
    original_data: bytes,
    passphrase: str | bytes,
    *,
    iterations: int = PBKDF2_ITERATIONS,
) -> bytes:
    """Encrypts compressed EHR bytes and wraps them in a 90-byte MCVT frame.

    Computes the SHA-256 digest of the original uncompressed data, binds all
    header metadata as AES-256-GCM AAD, and returns the packed binary frame.

    Args:
        compressed_data: Compressed EHR payload bytes from Phase 2 pipeline.
        original_data: Original uncompressed EHR bytes (for size and SHA-256).
        passphrase: Doctor secret passphrase.
        iterations: PBKDF2 iteration count (default: 600,000).

    Returns:
        bytes: Complete 90-byte header + ciphertext binary frame.

    Raises:
        ValueError: If compressed_data or original_data is empty.
    """
    if not compressed_data:
        raise ValueError("compressed_data cannot be empty.")
    if not original_data:
        raise ValueError("original_data cannot be empty.")

    salt = os.urandom(SALT_SIZE_BYTES)
    nonce = os.urandom(NONCE_SIZE_BYTES)
    original_size = len(original_data)
    compressed_size = len(compressed_data)
    sha256_hash = compute_sha256(original_data)

    aad = build_aad(
        salt=salt,
        nonce=nonce,
        compressed_size=compressed_size,
        original_size=original_size,
        sha256_hash=sha256_hash,
    )

    cipher = AES256GCMCipher(iterations=iterations)
    result = cipher.encrypt(
        plaintext=compressed_data,
        passphrase=passphrase,
        associated_data=aad,
        salt=salt,
        nonce=nonce,
    )

    header = FrameHeader(
        salt=result.salt,
        nonce=result.nonce,
        compressed_size=len(result.ciphertext),
        original_size=original_size,
        auth_tag=result.auth_tag,
        sha256_hash=sha256_hash,
    )
    return pack_frame(header, result.ciphertext)


def deframe_and_decrypt(
    frame_bytes: bytes,
    passphrase: str | bytes,
    *,
    iterations: int = PBKDF2_ITERATIONS,
    strict_length: bool = True,
) -> Tuple[bytes, FrameHeader]:
    """Unpacks an MCVT binary frame and decrypts its payload with AES-256-GCM.

    Authenticates both the 74-byte header AAD and the ciphertext via the
    16-byte GCM authentication tag before returning the compressed payload.

    Args:
        frame_bytes: Complete binary MCVT frame bytes.
        passphrase: Doctor secret passphrase.
        iterations: PBKDF2 iteration count (default: 600,000).
        strict_length: Enforce exact frame length without trailing padding.

    Returns:
        Tuple[bytes, FrameHeader]: (decrypted_compressed_data, parsed_header).

    Raises:
        CorruptFrameHeaderError: If the 90-byte frame header is malformed.
        AuthenticationFailedError: If passphrase is wrong or frame is tampered.
    """
    header, ciphertext = unpack_frame(frame_bytes, strict_length=strict_length)
    aad = header.to_aad()
    cipher = AES256GCMCipher(iterations=iterations)
    compressed_data = cipher.decrypt(
        ciphertext=ciphertext,
        passphrase=passphrase,
        salt=header.salt,
        nonce=header.nonce,
        auth_tag=header.auth_tag,
        associated_data=aad,
    )
    return compressed_data, header


def verify_original_integrity(original_data: bytes, header: FrameHeader) -> None:
    """Verifies decompressed EHR data length and SHA-256 digest against header.

    Provides Layer 2 dual integrity verification (docs/SECURITY.md Section 2.3)
    after decompression completes.

    Args:
        original_data: Reconstructed uncompressed EHR bytes.
        header: Validated FrameHeader extracted from the frame.

    Raises:
        AuthenticationFailedError: If size or SHA-256 hash does not match.
    """
    if len(original_data) != header.original_size or not verify_sha256(
        original_data, header.sha256_hash
    ):
        raise AuthenticationFailedError(
            "Integrity verification failed: reconstructed data does not match header checksum."
        )

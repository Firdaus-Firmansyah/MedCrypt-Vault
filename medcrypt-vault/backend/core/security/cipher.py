"""Cryptographic Engine for MedCrypt-Vault (AES-256-GCM + PBKDF2-HMAC-SHA256).

Implements zero-trust authenticated encryption aligned with docs/SECURITY.md and
docs/TRD.md:
- Key Derivation: PBKDF2-HMAC-SHA256 (600,000 iterations, 16-byte random salt)
- Cipher: AES-256-GCM (AEAD, 12-byte random nonce, 16-byte auth tag)
- Integrity: SHA-256 digest with constant-time comparison
- Failure posture: Generic AuthenticationFailedError on any decryption/tag failure
"""

from __future__ import annotations

from dataclasses import dataclass
import hashlib
import hmac
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

from backend.core.exceptions import AuthenticationFailedError

SALT_SIZE_BYTES: int = 16
NONCE_SIZE_BYTES: int = 12
AUTH_TAG_SIZE_BYTES: int = 16
KEY_SIZE_BYTES: int = 32
SHA256_SIZE_BYTES: int = 32
PBKDF2_ITERATIONS: int = 600_000

_GENERIC_AUTH_ERROR_MESSAGE: str = (
    "Authentication failed: invalid passphrase or corrupted encrypted payload."
)


@dataclass(frozen=True)
class EncryptionResult:
    """Container for AES-256-GCM encryption output and public parameters.

    Attributes:
        ciphertext: Encrypted payload bytes (excluding the 16-byte GCM tag).
        salt: 16-byte random PBKDF2 salt used to derive the encryption key.
        nonce: 12-byte random AES-GCM initialization vector (nonce).
        auth_tag: 16-byte AES-GCM authentication tag.
        iterations: Number of PBKDF2 iterations used for key derivation.
    """

    ciphertext: bytes
    salt: bytes
    nonce: bytes
    auth_tag: bytes
    iterations: int = PBKDF2_ITERATIONS


def zeroize_buffer(buffer: bytearray) -> None:
    """Overwrites a mutable bytearray with zero bytes in-place.

    Args:
        buffer: Mutable bytearray holding sensitive material such as keys or
            plaintext bytes.
    """
    for idx in range(len(buffer)):
        buffer[idx] = 0


def _normalize_passphrase(passphrase: str | bytes) -> bytearray:
    """Validates and converts a passphrase into a mutable UTF-8 bytearray."""
    if isinstance(passphrase, str):
        encoded = passphrase.encode("utf-8")
    elif isinstance(passphrase, (bytes, bytearray)):
        encoded = bytes(passphrase)
    else:
        raise TypeError("Passphrase must be a string or bytes.")

    if not encoded:
        raise ValueError("Passphrase cannot be empty.")

    return bytearray(encoded)


def compute_sha256(data: bytes) -> bytes:
    """Computes the 32-byte SHA-256 digest of the given byte sequence.

    Args:
        data: Input byte sequence to hash.

    Returns:
        bytes: Raw 32-byte SHA-256 digest.
    """
    return hashlib.sha256(data).digest()


def verify_sha256(data: bytes, expected_digest: bytes) -> bool:
    """Verifies a SHA-256 digest using constant-time comparison.

    Args:
        data: Raw byte sequence whose hash will be recomputed.
        expected_digest: Expected 32-byte SHA-256 digest.

    Returns:
        bool: True if the computed digest matches expected_digest, else False.
    """
    if len(expected_digest) != SHA256_SIZE_BYTES:
        return False
    actual_digest = compute_sha256(data)
    return hmac.compare_digest(actual_digest, expected_digest)


def derive_key(
    passphrase: str | bytes,
    salt: bytes,
    iterations: int = PBKDF2_ITERATIONS,
) -> bytes:
    """Derives a 256-bit AES key using PBKDF2-HMAC-SHA256.

    Args:
        passphrase: Doctor secret passphrase (non-empty str or bytes).
        salt: 16-byte cryptographically random salt.
        iterations: PBKDF2 iteration count (default: 600,000 per OWASP).

    Returns:
        bytes: Derived 32-byte (256-bit) encryption key.

    Raises:
        ValueError: If passphrase is empty, salt length is invalid, or
            iterations is less than 1.
    """
    if len(salt) != SALT_SIZE_BYTES:
        raise ValueError(f"Salt must be exactly {SALT_SIZE_BYTES} bytes, got {len(salt)}.")
    if iterations < 1:
        raise ValueError("PBKDF2 iteration count must be a positive integer.")

    passphrase_buf = _normalize_passphrase(passphrase)
    try:
        kdf = PBKDF2HMAC(
            algorithm=hashes.SHA256(),
            length=KEY_SIZE_BYTES,
            salt=salt,
            iterations=iterations,
        )
        return kdf.derive(bytes(passphrase_buf))
    finally:
        zeroize_buffer(passphrase_buf)


class AES256GCMCipher:
    """AES-256-GCM AEAD cipher with PBKDF2-HMAC-SHA256 key derivation."""

    def __init__(self, iterations: int = PBKDF2_ITERATIONS) -> None:
        """Initializes the cipher engine.

        Args:
            iterations: PBKDF2 iteration count for key derivation.

        Raises:
            ValueError: If iterations is less than 1.
        """
        if iterations < 1:
            raise ValueError("PBKDF2 iteration count must be a positive integer.")
        self.iterations = iterations

    def encrypt(
        self,
        plaintext: bytes,
        passphrase: str | bytes,
        associated_data: bytes | None = None,
        *,
        salt: bytes | None = None,
        nonce: bytes | None = None,
    ) -> EncryptionResult:
        """Encrypts plaintext bytes using AES-256-GCM.

        Generates a fresh 16-byte random salt and 12-byte random nonce on every
        call unless explicitly supplied (intended for deterministic tests).

        Args:
            plaintext: Raw or compressed payload bytes to encrypt.
            passphrase: Secret passphrase used to derive the 256-bit key.
            associated_data: Optional AAD authenticated but not encrypted.
            salt: Optional 16-byte salt override.
            nonce: Optional 12-byte nonce override.

        Returns:
            EncryptionResult: Ciphertext, salt, nonce, 16-byte tag, and iterations.

        Raises:
            ValueError: If passphrase is empty or override lengths are invalid.
        """
        actual_salt = os.urandom(SALT_SIZE_BYTES) if salt is None else salt
        actual_nonce = os.urandom(NONCE_SIZE_BYTES) if nonce is None else nonce

        if len(actual_salt) != SALT_SIZE_BYTES:
            raise ValueError(
                f"Salt must be exactly {SALT_SIZE_BYTES} bytes, got {len(actual_salt)}."
            )
        if len(actual_nonce) != NONCE_SIZE_BYTES:
            raise ValueError(
                f"Nonce must be exactly {NONCE_SIZE_BYTES} bytes, got {len(actual_nonce)}."
            )

        key_buf = bytearray(derive_key(passphrase, actual_salt, iterations=self.iterations))
        try:
            aesgcm = AESGCM(bytes(key_buf))
            combined = aesgcm.encrypt(actual_nonce, plaintext, associated_data)
            ciphertext = combined[:-AUTH_TAG_SIZE_BYTES]
            auth_tag = combined[-AUTH_TAG_SIZE_BYTES:]
            return EncryptionResult(
                ciphertext=ciphertext,
                salt=actual_salt,
                nonce=actual_nonce,
                auth_tag=auth_tag,
                iterations=self.iterations,
            )
        finally:
            zeroize_buffer(key_buf)

    def decrypt(
        self,
        ciphertext: bytes,
        passphrase: str | bytes,
        salt: bytes,
        nonce: bytes,
        auth_tag: bytes,
        associated_data: bytes | None = None,
    ) -> bytes:
        """Decrypts and authenticates an AES-256-GCM payload.

        Fails closed with a generic AuthenticationFailedError on any wrong
        passphrase, modified ciphertext, altered AAD, or corrupted tag without
        disclosing partial plaintext or detailed crypto failure causes.

        Args:
            ciphertext: Encrypted payload bytes (without trailing tag).
            passphrase: Secret passphrase used during encryption.
            salt: 16-byte PBKDF2 salt from the frame header.
            nonce: 12-byte AES-GCM nonce from the frame header.
            auth_tag: 16-byte AES-GCM authentication tag from the frame header.
            associated_data: Optional AAD that must match encryption time.

        Returns:
            bytes: Verified decrypted payload bytes.

        Raises:
            AuthenticationFailedError: If key derivation or GCM tag
                verification fails.
            TypeError: If ciphertext is not bytes or bytearray.
            ValueError: If passphrase is empty or parameter sizes are invalid.
        """
        if not isinstance(ciphertext, (bytes, bytearray)):
            raise TypeError(
                f"Ciphertext must be bytes or bytearray, got {type(ciphertext).__name__}."
            )
        if len(salt) != SALT_SIZE_BYTES:
            raise ValueError(f"Salt must be exactly {SALT_SIZE_BYTES} bytes, got {len(salt)}.")
        if len(nonce) != NONCE_SIZE_BYTES:
            raise ValueError(f"Nonce must be exactly {NONCE_SIZE_BYTES} bytes, got {len(nonce)}.")
        if len(auth_tag) != AUTH_TAG_SIZE_BYTES:
            raise ValueError(
                f"Auth tag must be exactly {AUTH_TAG_SIZE_BYTES} bytes, got {len(auth_tag)}."
            )

        ciphertext_bytes = bytes(ciphertext)
        key_buf = bytearray(derive_key(passphrase, salt, iterations=self.iterations))
        try:
            aesgcm = AESGCM(bytes(key_buf))
            combined = ciphertext_bytes + auth_tag
            return aesgcm.decrypt(nonce, combined, associated_data)
        except InvalidTag as exc:
            raise AuthenticationFailedError(_GENERIC_AUTH_ERROR_MESSAGE) from exc
        finally:
            zeroize_buffer(key_buf)


default_cipher = AES256GCMCipher()


def encrypt_bytes(
    plaintext: bytes,
    passphrase: str | bytes,
    associated_data: bytes | None = None,
    iterations: int = PBKDF2_ITERATIONS,
) -> EncryptionResult:
    """Encrypts bytes using AES-256-GCM and PBKDF2-HMAC-SHA256."""
    cipher = (
        default_cipher if iterations == PBKDF2_ITERATIONS else AES256GCMCipher(iterations=iterations)
    )
    return cipher.encrypt(plaintext, passphrase, associated_data=associated_data)


def decrypt_bytes(
    ciphertext: bytes,
    passphrase: str | bytes,
    salt: bytes,
    nonce: bytes,
    auth_tag: bytes,
    associated_data: bytes | None = None,
    iterations: int = PBKDF2_ITERATIONS,
) -> bytes:
    """Decrypts and authenticates bytes using AES-256-GCM and PBKDF2-HMAC-SHA256."""
    cipher = (
        default_cipher if iterations == PBKDF2_ITERATIONS else AES256GCMCipher(iterations=iterations)
    )
    return cipher.decrypt(
        ciphertext=ciphertext,
        passphrase=passphrase,
        salt=salt,
        nonce=nonce,
        auth_tag=auth_tag,
        associated_data=associated_data,
    )

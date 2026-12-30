"""Unit & Integration Test Suite for Security & Framing Engine (Phase 3).

Covers test cases from docs/TESTING.md Section 2.2:
- TC-SEC-01: AES-256-GCM encrypt/decrypt roundtrip with SHA-256 verification
- TC-SEC-02: Wrong passphrase rejection (1-char delta) via AuthenticationFailedError
- TC-SEC-03: 1-bit ciphertext / tag / header AAD tamper detection
- TC-SEC-04: Exact 90-byte MCVT binary header validation and corruption rejection
- Integration: Phase 2 compression + Phase 3 encryption & framing on sample_ehr_01.json
"""

from __future__ import annotations

import json
from pathlib import Path
import struct

import pytest

from backend.core.compression.pipeline import compress_payload, decompress_payload
from backend.core.exceptions import AuthenticationFailedError, CorruptFrameHeaderError
from backend.core.security import (
    AAD_SIZE_BYTES,
    AES256GCMCipher,
    AUTH_TAG_SIZE_BYTES,
    FORMAT_VERSION,
    FrameHeader,
    HEADER_SIZE_BYTES,
    KEY_SIZE_BYTES,
    MAGIC_HEADER,
    NONCE_SIZE_BYTES,
    PBKDF2_ITERATIONS,
    SALT_SIZE_BYTES,
    SHA256_SIZE_BYTES,
    compute_sha256,
    deframe_and_decrypt,
    derive_key,
    encrypt_and_frame,
    pack_frame,
    peek_frame_header,
    unpack_frame,
    verify_original_integrity,
    verify_sha256,
    zeroize_buffer,
)

# Reduced iterations for fast unit tests while still testing default 600k separately
FAST_ITERS = 1_000


def test_constants_and_header_size_match_trd():
    """Verify binary header and cryptographic constants match docs/TRD.md."""
    assert MAGIC_HEADER == b"MCVT"
    assert FORMAT_VERSION == 0x0100
    assert SALT_SIZE_BYTES == 16
    assert NONCE_SIZE_BYTES == 12
    assert AUTH_TAG_SIZE_BYTES == 16
    assert KEY_SIZE_BYTES == 32
    assert SHA256_SIZE_BYTES == 32
    assert PBKDF2_ITERATIONS == 600_000
    assert HEADER_SIZE_BYTES == 90
    assert AAD_SIZE_BYTES == 74


def test_derive_key_determinism_and_validation():
    """PBKDF2-HMAC-SHA256 derives stable 256-bit keys and validates inputs."""
    salt = b"\x01" * SALT_SIZE_BYTES
    key1 = derive_key("DrSitiRahma#2027", salt, iterations=FAST_ITERS)
    key2 = derive_key("DrSitiRahma#2027", salt, iterations=FAST_ITERS)
    key_diff = derive_key("DrSitiRahma#2028", salt, iterations=FAST_ITERS)

    assert len(key1) == KEY_SIZE_BYTES
    assert key1 == key2
    assert key1 != key_diff

    with pytest.raises(ValueError):
        derive_key("", salt, iterations=FAST_ITERS)
    with pytest.raises(ValueError):
        derive_key("valid-pass", b"short", iterations=FAST_ITERS)
    with pytest.raises(ValueError):
        derive_key("valid-pass", salt, iterations=0)


def test_zeroize_buffer_clears_sensitive_bytes():
    """Zeroization overwrites all bytes in a mutable buffer with zeros."""
    buf = bytearray(b"super-secret-key-material")
    zeroize_buffer(buf)
    assert buf == bytearray(len(buf))


def test_tc_sec_01_encrypt_decrypt_roundtrip_default_600k_iterations():
    """TC-SEC-01: Default 600,000-iteration AES-256-GCM roundtrip succeeds."""
    sample_path = (
        Path(__file__).resolve().parent.parent
        / "sample_data"
        / "patient_records"
        / "sample_ehr_01.json"
    )
    raw_ehr = sample_path.read_bytes()
    compressed, _ = compress_payload(raw_ehr)

    frame = encrypt_and_frame(compressed, raw_ehr, "Klinis@UHAMKA-7A!")
    assert len(frame) == HEADER_SIZE_BYTES + len(compressed)
    assert frame[:4] == b"MCVT"

    decrypted_compressed, header = deframe_and_decrypt(frame, "Klinis@UHAMKA-7A!")
    assert decrypted_compressed == compressed
    assert header.original_size == len(raw_ehr)
    assert header.compressed_size == len(compressed)
    assert verify_sha256(raw_ehr, header.sha256_hash)

    restored_ehr = decompress_payload(decrypted_compressed)
    verify_original_integrity(restored_ehr, header)
    assert restored_ehr == raw_ehr

    parsed = json.loads(restored_ehr.decode("utf-8"))
    assert parsed["patient_identity"]["nik"] == "3175061904990003"


def test_tc_sec_01_fresh_salt_and_nonce_every_encryption():
    """Every encryption must produce unique random salt, nonce, and ciphertext."""
    cipher = AES256GCMCipher(iterations=FAST_ITERS)
    plaintext = b'{"diagnosis": "J18.9", "patient": "anonymous"}'

    res1 = cipher.encrypt(plaintext, "StrongPass#1")
    res2 = cipher.encrypt(plaintext, "StrongPass#1")

    assert res1.salt != res2.salt
    assert res1.nonce != res2.nonce
    assert res1.ciphertext != res2.ciphertext
    assert len(res1.auth_tag) == AUTH_TAG_SIZE_BYTES


def test_tc_sec_02_wrong_passphrase_rejected_without_leak():
    """TC-SEC-02: Even a 1-character wrong passphrase raises AuthenticationFailedError."""
    raw = b"Sensitive EHR payload: HbA1c 7.4%"
    frame = encrypt_and_frame(raw, raw, "DokterRadiologi!1", iterations=FAST_ITERS)

    with pytest.raises(AuthenticationFailedError) as exc_info:
        deframe_and_decrypt(frame, "DokterRadiologi!2", iterations=FAST_ITERS)

    # Generic message should not leak internal crypto detail or partial plaintext
    assert "Sensitive EHR" not in str(exc_info.value)
    assert "InvalidTag" not in str(exc_info.value)


def test_tc_sec_03_tampered_ciphertext_tag_and_aad_rejected():
    """TC-SEC-03: Flipping 1 bit in ciphertext, auth tag, or header fails GCM auth."""
    raw = b"Radiology note: clear bilateral lung fields."
    frame = encrypt_and_frame(raw, raw, "Passphrase#99", iterations=FAST_ITERS)

    # 1. Flip 1 bit in ciphertext (offset >= 0x5A)
    tampered_ct = bytearray(frame)
    tampered_ct[HEADER_SIZE_BYTES] ^= 0x01
    with pytest.raises(AuthenticationFailedError):
        deframe_and_decrypt(bytes(tampered_ct), "Passphrase#99", iterations=FAST_ITERS)

    # 2. Flip 1 bit in 16-byte auth tag (offset 0x2A..0x39)
    tampered_tag = bytearray(frame)
    tampered_tag[0x2A] ^= 0x01
    with pytest.raises(AuthenticationFailedError):
        deframe_and_decrypt(bytes(tampered_tag), "Passphrase#99", iterations=FAST_ITERS)

    # 3. Flip 1 bit in original_size header field (covered by AAD, offset 0x26..0x29)
    tampered_size = bytearray(frame)
    tampered_size[0x29] ^= 0x01
    with pytest.raises(AuthenticationFailedError):
        deframe_and_decrypt(bytes(tampered_size), "Passphrase#99", iterations=FAST_ITERS)

    # 4. Flip 1 bit in SHA-256 hash header field (covered by AAD, offset 0x3A..0x59)
    tampered_hash = bytearray(frame)
    tampered_hash[0x3A] ^= 0x01
    with pytest.raises(AuthenticationFailedError):
        deframe_and_decrypt(bytes(tampered_hash), "Passphrase#99", iterations=FAST_ITERS)


def test_tc_sec_04_mcvt_header_offsets_exact():
    """TC-SEC-04: Exact binary field offsets match docs/TRD.md Section 3 table."""
    salt = b"S" * 16
    nonce = b"N" * 12
    compressed_size = 123
    original_size = 456
    auth_tag = b"T" * 16
    sha256_hash = compute_sha256(b"medical-record")

    header = FrameHeader(
        salt=salt,
        nonce=nonce,
        compressed_size=compressed_size,
        original_size=original_size,
        auth_tag=auth_tag,
        sha256_hash=sha256_hash,
    )
    raw = header.to_bytes()

    assert len(raw) == 90
    assert raw[0x00:0x04] == b"MCVT"
    assert struct.unpack(">H", raw[0x04:0x06])[0] == 0x0100
    assert raw[0x06:0x16] == salt
    assert raw[0x16:0x22] == nonce
    assert struct.unpack(">I", raw[0x22:0x26])[0] == compressed_size
    assert struct.unpack(">I", raw[0x26:0x2A])[0] == original_size
    assert raw[0x2A:0x3A] == auth_tag
    assert raw[0x3A:0x5A] == sha256_hash

    parsed = FrameHeader.from_bytes(raw)
    assert parsed == header


def test_tc_sec_04_invalid_magic_version_and_truncation():
    """TC-SEC-04: Reject missing/invalid magic header, bad version, or truncation."""
    raw = b"Valid EHR body"
    frame = encrypt_and_frame(raw, raw, "Secret#123", iterations=FAST_ITERS)

    # Wrong magic bytes
    bad_magic = b"XXXX" + frame[4:]
    with pytest.raises(CorruptFrameHeaderError):
        unpack_frame(bad_magic)

    # Unsupported version
    bad_version = frame[:4] + struct.pack(">H", 0x0200) + frame[6:]
    with pytest.raises(CorruptFrameHeaderError):
        unpack_frame(bad_version)

    # Truncated header
    with pytest.raises(CorruptFrameHeaderError):
        unpack_frame(frame[:40])

    # Truncated payload
    with pytest.raises(CorruptFrameHeaderError):
        unpack_frame(frame[:-1])

    # Strict length rejects trailing padding; non-strict accepts (for DWT buffer)
    padded_frame = frame + b"\x00" * 32
    with pytest.raises(CorruptFrameHeaderError):
        unpack_frame(padded_frame, strict_length=True)

    header, ct = unpack_frame(padded_frame, strict_length=False)
    assert len(ct) == header.compressed_size

    decrypted, _ = deframe_and_decrypt(
        padded_frame,
        "Secret#123",
        iterations=FAST_ITERS,
        strict_length=False,
    )
    assert decrypted == raw


def test_pack_frame_rejects_mismatched_payload_size():
    """pack_frame fails if header.compressed_size disagrees with payload length."""
    header = FrameHeader(
        salt=b"\x01" * 16,
        nonce=b"\x02" * 12,
        compressed_size=10,
        original_size=20,
        auth_tag=b"\x03" * 16,
        sha256_hash=b"\x04" * 32,
    )
    with pytest.raises(CorruptFrameHeaderError):
        pack_frame(header, b"short")


def test_verify_original_integrity_detects_mismatch():
    """Dual Layer 2 SHA-256 verification catches corrupted reconstructed data."""
    original = b"Original clinical JSON"
    frame = encrypt_and_frame(original, original, "VerifyKey#1", iterations=FAST_ITERS)
    decrypted, header = deframe_and_decrypt(frame, "VerifyKey#1", iterations=FAST_ITERS)
    verify_original_integrity(decrypted, header)

    with pytest.raises(AuthenticationFailedError):
        verify_original_integrity(b"Original clinical JSOX", header)
    with pytest.raises(AuthenticationFailedError):
        verify_original_integrity(b"Short", header)
    assert not verify_sha256(original, b"\x00" * 10)


def test_decrypt_raises_type_error_on_non_bytes_ciphertext():
    """decrypt must surface TypeError instead of masking programming errors."""
    cipher = AES256GCMCipher(iterations=FAST_ITERS)
    with pytest.raises(TypeError):
        cipher.decrypt(
            ciphertext="not-bytes",  # type: ignore[arg-type]
            passphrase="ValidPassword#1",
            salt=b"\x01" * SALT_SIZE_BYTES,
            nonce=b"\x02" * NONCE_SIZE_BYTES,
            auth_tag=b"\x03" * AUTH_TAG_SIZE_BYTES,
        )


def test_encrypt_and_frame_rejects_empty_inputs():
    """encrypt_and_frame rejects empty compressed_data or original_data."""
    with pytest.raises(ValueError):
        encrypt_and_frame(b"", b"non-empty", "ValidPass#1", iterations=FAST_ITERS)
    with pytest.raises(ValueError):
        encrypt_and_frame(b"non-empty", b"", "ValidPass#1", iterations=FAST_ITERS)


def test_peek_frame_header_reads_prefix_only_and_validates():
    """peek_frame_header parses only the leading 90 bytes for Phase 4 DWT extraction."""
    raw = b"Clinical summary for two-stage DWT extraction"
    frame = encrypt_and_frame(raw, raw, "TwoStage#1", iterations=FAST_ITERS)

    # Works with only the 90-byte prefix (no payload yet)
    header_prefix = peek_frame_header(frame[:HEADER_SIZE_BYTES])
    assert header_prefix.magic == b"MCVT"
    assert header_prefix.total_frame_size == len(frame)

    # Works with trailing noise/padding bytes beyond the frame
    header_padded = peek_frame_header(frame + b"\xff" * 64)
    assert header_padded == header_prefix

    # Rejects invalid magic and truncated prefix
    with pytest.raises(CorruptFrameHeaderError):
        peek_frame_header(b"BAD!" + frame[4:HEADER_SIZE_BYTES])
    with pytest.raises(CorruptFrameHeaderError):
        peek_frame_header(frame[:HEADER_SIZE_BYTES - 1])

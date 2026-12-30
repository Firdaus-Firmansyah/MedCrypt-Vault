---
name: medcrypt-security-cryptography
description: >-
  Use when implementing AES-256-GCM encryption, PBKDF2 key derivation, the 90-byte MCVT binary
  frame header (Phase 3), upload validation, or static security auditing in MedCrypt-Vault.
---

# MedCrypt-Vault Security & Cryptography

Follow zero-trust cryptographic and static-analysis practices:

1. Read the full security guide: [security.md](../../../skills/security.md) and `docs/SECURITY.md`.
2. Use `AES-256-GCM` with fresh 12-byte random nonces, `PBKDF2HMAC` (SHA-256, 600,000 iterations, 16-byte random salt), and the exact 90-byte `MCVT` frame header defined in `docs/TRD.md`.
3. Never leak partial plaintext or detailed crypto failure reasons when tag verification fails.
4. Validate uploaded file MIME/magic bytes, enforce upload size limits, restrict CORS in non-local setups, and never commit secrets or real patient data.
5. Verify with negative pytest cases (wrong passphrase, tampered ciphertext/header).

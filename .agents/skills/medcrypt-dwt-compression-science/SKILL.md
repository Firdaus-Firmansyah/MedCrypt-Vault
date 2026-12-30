---
name: medcrypt-dwt-compression-science
description: >-
  Use when working on MedCrypt-Vault mathematical algorithms: Shannon entropy, LZ77, Canonical
  Huffman (Phase 2), 2D Haar DWT/IDWT with QIM (Phase 4), or MSE/PSNR/SSIM/Chi-Square metrics (Phase 5).
---

# MedCrypt-Vault Compression, DWT & Forensic Science

Keep all mathematical engines inspectable, vectorized, and academically verifiable:

1. Read the mathematical reference: [research-and-science.md](../../../skills/research-and-science.md) and `docs/TRD.md`.
2. Leave sub-band `LL` 100% untouched during embedding; inject QIM bits strictly into `LH` and `HL` with `delta` in `[2, 6]`.
3. Prefer vectorized NumPy operations over nested Python pixel loops.
4. Validate every change against target thresholds: `BER = 0.00%`, `PSNR >= 40 dB`, `SSIM >= 0.990`, and Chi-Square `p > 0.05`.
5. Keep code readable and well-documented so every team member can trace formulas during defense.

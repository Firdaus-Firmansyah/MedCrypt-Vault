# Webapp Testing & QA Skill (`webapp-testing`)
> Adaptasi dari kategori **Code Quality & Testing** ([agenticskills.io](https://agenticskills.io/category/testing)) untuk **MedCrypt-Vault** (`docs/TESTING.md`).

## 1. Piramida Pengujian MedCrypt-Vault
1. **Unit Tests (Backend `core/` — `pytest`):**
   - `test_compression.py` (sudah lulus 16/16 bersama `test_scaffolding.py`).
   - `test_security.py` (Fase 3): round-trip AES-256-GCM, *wrong passphrase* wajib melempar `AuthenticationFailedError`, modifikasi 1 bit ciphertext/header wajib gagal, validasi ukuran header tepat 90 byte.
   - `test_steganography.py` (Fase 4): round-trip 2D Haar DWT/IDWT, sub-band `LL` tidak dimodifikasi, `CapacityExceededError` saat payload kebesaran, dukungan grayscale 2D dan RGB (kanal luminansi `Y`).
   - `test_metrics.py` (Fase 5): PSNR tak terhingga / tinggi saat identik, SSIM = 1.0 saat identik, BER = 0.00% pada payload sama, sanity check statistik Chi-Square ($\chi^2$, $p$-value).
2. **Integration & API Tests (`fastapi.testclient.TestClient`):**
   - Uji `POST /api/v1/pipeline/encode` → unduh bytes PNG → kirim balik ke `POST /api/v1/pipeline/extract` → bandingkan JSON hasil byte-per-byte.
   - Uji error HTTP `400`, `401`, `413`, `422` sesuai RFC 7807.
   - Uji *multi-resolution*: `512×512`, `1024×1024`, dan `2048×2048`.
3. **UI & Frontend Checks (Fase 7–8):**
   - Jalankan `npm run build` di `medcrypt-vault/frontend` (pastikan `tsc -b && vite build` keluar dengan kode 0).
   - Verifikasi visual dan alur pengguna utama di browser: upload cover PNG → isi EHR → jalankan encode → unduh PNG → pindah Tab 2 → upload stego PNG → cek pesan sukses & gagal (password salah) → cek Tab 3 menampilkan metrik/grafik **asli** (bukan mock).

## 2. Ambang Batas Kelulusan (Rubrik QA)
| Metrik | Target Wajib |
| :--- | :--- |
| **BER (Bit Error Rate)** | `0.00%` (100% lossless recovery) |
| **SHA-256 Match** | `100%` identik sebelum & sesudah round-trip |
| **PSNR** | $\ge 40.0\text{ dB}$ |
| **SSIM** | $\ge 0.990$ |
| **Chi-Square ($\chi^2$)** | $p\text{-value} > 0.05$ |

## 3. Perintah Verifikasi Cepat
```bash
cd medcrypt-vault/backend && python -m pytest tests -v
cd medcrypt-vault/frontend && npm run build
```

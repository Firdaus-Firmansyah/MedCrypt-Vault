# Phase 6 Backend REST API — Handover Guide for Phase 7 Frontend
## MedCrypt-Vault (`feat/api`)

> - **Ditujukan untuk:** Anggota Tim Fase 7 (Integrasi Frontend React 18 + Vite + TypeScript + `shadcn/ui`)
> - **Base URL Lokal:** `http://127.0.0.1:8000` (versioned prefix `/api/v1`)
> - **Swagger UI / OpenAPI:** `http://127.0.0.1:8000/docs` • `http://127.0.0.1:8000/openapi.json` • `http://127.0.0.1:8000/redoc`

---

## 1. Setup & Cara Menjalankan Backend (Windows)

```powershell
# 1. Dari root repository MedCrypt-Vault, buat virtual environment (Python 3.10.11 teruji; target proyek 3.12)
python -m venv .venv

# 2. Instal dependensi backend
.venv\Scripts\python.exe -m pip install -r medcrypt-vault\backend\requirements.txt

# 3. Jalankan backend secara kanonikal (direkomendasikan)
cd medcrypt-vault
..\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload --reload-dir backend

# Atau jalankan Backend + Frontend bersamaan via launcher terpadu dari root repo:
.venv\Scripts\python.exe medcrypt-vault\run_system.py
```

### Environment Variables Opsional
| Variabel | Default | Keterangan |
| :--- | :--- | :--- |
| `MEDCRYPT_CORS_ORIGINS` (atau `CORS_ORIGINS`) | `http://localhost:5173,http://127.0.0.1:5173` | Daftar origin eksplisit dipisahkan koma (wildcard `*` ditolak). |
| `MEDCRYPT_CORS_ALLOW_CREDENTIALS` | `true` | Toggle credentials header CORS. |
| `MEDCRYPT_DB_PATH` | `medcrypt-vault/backend/data/medcrypt_audit.db` | Lokasi berkas SQLite WAL (diabaikan Git). |
| `MEDCRYPT_DB_BUSY_TIMEOUT_MS` | `5000` | Timeout lock SQLite (ms). |
| `MEDCRYPT_ARTIFACTS_DIR` | `medcrypt-vault/backend/artifacts` | Direktori penyimpanan artefak PNG sementara (diabaikan Git). |
| `MEDCRYPT_ARTIFACT_TTL_SECONDS` | `3600` | Masa retensi artefak PNG (detik) sebelum kedaluwarsa (`410 Gone`). |
| `MEDCRYPT_MAX_REQUEST_BODY_BYTES` | `33554432` (32 MiB) | Batas ukuran total HTTP body sebelum parsing multipart. |

- **CORS Policy:** Allowed origins default `http://localhost:5173` dan `http://127.0.0.1:5173`; allowed methods `GET, POST, OPTIONS`; allowed headers `Accept, Authorization, Content-Type, X-Requested-With`; exposed headers `Content-Disposition`.

---

## 2. Daftar Lengkap 9 Endpoint Backend

| Method | Path | Content-Type Request | Respon Sukses | Keterangan |
| :---: | :--- | :--- | :--- | :--- |
| `GET` | `/health` | — | `200 application/json` | Health check root (kompatibel dengan `frontend/src/lib/api.ts`). |
| `GET` | `/api/v1/system/health` | — | `200 application/json` | Health check berversi `/api/v1`. |
| `POST` | `/api/v1/compress` | `application/json` | `200 application/json` | Kompresi preview teks/JSON (kompatibilitas shell UI). |
| `POST` | `/api/v1/pipeline/encode` | `multipart/form-data` | `200 application/json` | Kompresi → AES-256-GCM → 2D-DWT → Evaluasi → Simpan Stego PNG. |
| `POST` | `/api/v1/pipeline/extract` | `multipart/form-data` | `200 application/json` | Ekstraksi 2D-DWT → Autentikasi AES-GCM → Dekompresi → Verifikasi SHA-256. |
| `GET` | `/api/v1/download/{file_id}` | — | `200 image/png` | Unduh citra stego PNG lossless (`stego_*` saja, `attachment`). |
| `POST` | `/api/v1/forensics/compare` | `multipart/form-data` | `200 application/json` | MSE, PSNR, SSIM, Entropi, Chi-Square + curve, histogram 256-bin, visual PNG. |
| `GET` | `/api/v1/forensics/{file_id}` | — | `200 image/png` | Tampilkan visualisasi forensik inline (`diff_*` atau `dwt_*` saja). |
| `GET` | `/api/v1/audit/logs` | Query params | `200 application/json` | Riwayat audit Zero-Plaintext terpaginasi dan terfilter. |

---

## 3. Detail Kontrak & Contoh Sintetis Tiap Endpoint Utama

### 3.1. `POST /api/v1/pipeline/encode` (`multipart/form-data`)
- **Fields:**
  - `cover_image` (*file, wajib*, maks. **15 MiB**): `PNG`, `TIFF`, atau `BMP` (8-bit grayscale atau 24-bit RGB; diverifikasi magic bytes & batas 25 MP / `16×16`–`8192×8192`).
  - `ehr_payload` (*string JSON atau file `.json` UTF-8, wajib*, maks. **1 MiB**): objek JSON non-kosong apa pun strukturnya (flat maupun nested). Byte asli dipertahankan tanpa re-serialisasi.
  - `passphrase` (*string, wajib*, min **8 karakter**, maks. **4 KiB**).
  - `quantization_step` (*number, opsional*, default **`4.0`**, rentang **`2.0–6.0`**).
- **Contoh Response `200 OK` (data sintetis):**
```json
{
  "status": "success",
  "message": "Data rekam medis berhasil dikompresi, dienkripsi, dan disisipkan.",
  "data": {
    "stego_image_url": "/api/v1/download/stego_20261231T160800Z_a1b2c3d4e5f60718.png",
    "execution_time_ms": 220.42,
    "quantization_step": 4.0,
    "capacity_utilization_percent": 8.1299,
    "ll_subband_unchanged": true,
    "compression_metrics": {
      "raw_size_bytes": 1738,
      "compressed_size_bytes": 1242,
      "reduction_percentage": 28.54,
      "compression_ratio": 1.3994,
      "payload_shannon_entropy": 7.6421,
      "original_shannon_entropy": 4.9452
    },
    "image_quality_metrics": {
      "image_dimensions": [512, 512],
      "mse": 0.040413,
      "psnr_db": 62.0656,
      "ssim": 0.999401,
      "clinical_verdict": "SANGAT BAIK (Bebas Distorsi Klinis)",
      "meets_psnr_target": true,
      "meets_ssim_target": true
    },
    "forensic_metrics": {
      "chi_square_statistic": 1381.5095,
      "p_value": 1.0,
      "steganalysis_status": "LOLOS (Tidak Terdeteksi Anomali)",
      "degrees_of_freedom": 118,
      "passed": true
    },
    "security_metadata": {
      "cipher": "AES-256-GCM",
      "kdf": "PBKDF2-HMAC-SHA256 (600.000 iterasi)",
      "sha256_hash": "<64-char-hex-sha256>",
      "header_size_bytes": 90
    }
  }
}
```
- **Cara Unduh Stego Image:** Panggil `GET ${API_BASE_URL}${data.stego_image_url}` (mengembalikan `Content-Type: image/png`, `Content-Disposition: attachment; filename="stego_...png"`, `Cache-Control: no-store`).

### 3.2. `POST /api/v1/pipeline/extract` (`multipart/form-data`)
- **Fields:**
  - `stego_image` (*file, wajib*, maks. **15 MiB**): **PNG lossless wajib**.
  - `passphrase` (*string, wajib*, maks. **4 KiB**).
  - `quantization_step` (*number, opsional*, default **`4.0`**, rentang **`2.0–6.0`** — wajib sama dengan nilai saat Encode).
- **Header Respon:** `Cache-Control: no-store`, `Pragma: no-cache`, `X-Content-Type-Options: nosniff`.
- **Contoh Response `200 OK` (data sintetis):**
```json
{
  "status": "success",
  "message": "Ekstraksi dan autentikasi berhasil. Data pasien terverifikasi utuh.",
  "execution_time_ms": 93.0898,
  "integrity": {
    "sha256_verified": true,
    "auth_tag_verified": true,
    "bit_error_rate_percent": null,
    "payload_sha256": "<64-char-hex-sha256>"
  },
  "patient_record": {
    "patient_id": "SYN-EXT-001",
    "clinical_diagnosis": "Synthetic Normal Thorax"
  }
}
```

### 3.3. `POST /api/v1/forensics/compare` & `GET /api/v1/forensics/{file_id}`
- **Fields `POST /api/v1/forensics/compare` (`multipart/form-data`):**
  - `cover_image` (*file, wajib*, PNG/TIFF/BMP, maks. **15 MiB**).
  - `stego_image` (*file, wajib*, **PNG lossless**, dimensi & kanal harus cocok dengan `cover_image`, maks. **15 MiB**).
  - `amplification` (*number, opsional*, default `20.0`, `(0.0, 100.0]`).
  - `curve_points` (*integer, opsional*, default `20`, `2..100`).
  - `significance_level` (*number, opsional*, default `0.05`, `(0.0, 1.0)`).
- **Response `200 OK`:** Memuat `metrics` (`psnr_db` bisa `null` jika citra identik; `bit_error_rate_percent` adalah `null`), `chi_square_analysis`, `chi_square_curve` (`sample_percent`, `pixel_count`, `chi_square_statistic`, `degrees_of_freedom`, `p_value`, `lsb_embedding_probability`), `histogram` (`cover`: 256 int, `stego`: 256 int), `difference_stats`, dan `visualization_urls` (`difference_map_url`, `dwt_subband_url`).
- **Cara Menampilkan Visualisasi di Frontend:** Gunakan langsung URL `${API_BASE_URL}${visualization_urls.difference_map_url}` dan `${API_BASE_URL}${visualization_urls.dwt_subband_url}` pada `<img src=...>` — endpoint `GET /api/v1/forensics/{file_id}` mengembalikan `Content-Type: image/png` dengan `Content-Disposition: inline` dan `Cache-Control: no-store`.

### 3.4. `GET /api/v1/audit/logs`
- **Query Params:** `limit` (`1..200`, default `50`), `offset` (`>= 0`, default `0`), `operation_type` (`ENCODE` | `DECODE` | `FORENSICS`), `status` (`SUCCESS` | `CAPACITY_EXCEEDED` | `AUTH_FAILED` | `CORRUPT_DATA`).
- **Response `200 OK`:** `{ "status": "success", "total": <int>, "limit": <int>, "offset": <int>, "items": [ ... ] }`, diurutkan terbaru-pertama (`timestamp DESC, id DESC`).

---

## 4. Error Handling Standar RFC 7807 & Status HTTP

Seluruh error mengembalikan `Content-Type: application/problem+json` + `Cache-Control: no-store` dengan struktur:
```json
{
  "type": "https://medcrypt-vault.local/errors/authentication-failed",
  "title": "Autentikasi Kriptografis Gagal",
  "status": 401,
  "detail": "Tag otentikasi AES-GCM tidak valid. Passphrase dokter salah atau berkas citra telah mengalami manipulasi bit.",
  "instance": "/api/v1/pipeline/extract"
}
```

| HTTP Status | Slug `type` | Penyebab Umum |
| :---: | :--- | :--- |
| `400` | `invalid-image-format` / `invalid-input` | Format citra salah, dimensi/kanal tidak cocok, multipart rusak, ID artefak tidak valid / kategori salah. |
| `401` | `authentication-failed` | Passphrase salah atau citra stego termodifikasi (tag AES-GCM gagal). |
| `404` | `not-found` | Route atau artefak PNG tidak ditemukan. |
| `410` | `artifact-expired` | Artefak PNG melewati batas retensi TTL (default 1 jam) dan telah dihapus. |
| `413` | `capacity-exceeded` / `payload-too-large` | Payload melebihi kapasitas DWT citra, ukuran part > batas, atau body HTTP > 32 MiB. |
| `422` | `validation-error` / `corrupt-frame-header` | Field wajib hilang/tidak valid, JSON rusak, `quantization_step` di luar `2.0–6.0`, atau PNG tanpa header `MCVT`. |
| `500` | `database-error` / `internal-server-error` | Error server/SQLite tersanitasi (tanpa stack trace atau path lokal). |

---

## 5. Perbedaan Implementasi vs `docs/API.md` Awal & Saran Integrasi Frontend (Fase 7)

### Perbedaan Kontrak yang Perlu Diperhatikan
1. **`quantization_step`:** Rentang aktual adalah **`2.0–6.0`** (default `4.0`), bukan `2–8`, dan tersedia pula secara opsional di `POST /api/v1/pipeline/extract`.
2. **`psnr_db` & `bit_error_rate_percent`:** Keduanya bertipe **`number | null`**. Tampilkan `"∞ (Identik)"` saat `psnr_db === null` dan `"-"` saat `bit_error_rate_percent === null` (jangan tampilkan `0.0%` jika nilainya `null`).
3. **`/forensics/compare`:** Menyertakan `chi_square_curve` dan `histogram` (256-bin `cover` & `stego`) serta `difference_stats` secara langsung di root respons.
4. **`/audit/logs`:** Mengembalikan objek paginasi `{status, total, limit, offset, items}` (bukan array polos). `payload_sha256` berisi hash EHR untuk `ENCODE`/`DECODE SUCCESS`, sedangkan untuk `FORENSICS` berisi hash citra stego.
5. **Keterbatasan Prototipe Lokal:** Artefak memiliki TTL (default 3600 detik) dan belum memakai autentikasi pengguna/RBAC; kegagalan `DECODE` (`AUTH_FAILED`/`CORRUPT_DATA`) belum tercatat di SQLite menunggu persetujuan migrasi `payload_sha256` nullable.

### Saran Integrasi di `frontend/src/` (Tanpa Mengubah Frontend di Tahap Ini)
1. **Jangan set header `Content-Type: application/json` saat mengirim `FormData`** — biarkan Axios/browser mengisi `multipart/form-data; boundary=...` secara otomatis.
2. **Timeout Axios:** Naikkan timeout `apiClient` dari `15000 ms` menjadi minimal `30000 ms` untuk unggahan resolusi `2048 × 2048`.
3. **Tab 1 (`Encode`):** Kirim `cover_image` (`File`), `ehr_payload` (`JSON.stringify(patientForm)`), `passphrase`, dan `quantization_step` (`deltaStep[0]`); simpan `stego_image_url` untuk tombol unduh dan pratinjau.
4. **Tab 2 (`Extract`):** Tambahkan input/slider `quantization_step` opsional (default `4.0`) agar cocok dengan nilai saat Encode; tangani `401` dan `422` menggunakan `error.response.data.title` & `detail` (RFC 7807).
5. **Tab 3 (`Forensic Lab`):** Ganti array mock `CHI_SQUARE_DATA` dengan `chi_square_curve` (`sample_percent` → sumbu X, `p_value` → sumbu Y) dan agregasikan 256-bin `histogram.cover`/`histogram.stego` ke 8 grup 32-bin (atau plot langsung 256-bin) untuk `BarChart` Recharts. Ingatkan label bahwa `p_value` adalah skor kealamian non-LSB (`chi2.cdf`), bukan validasi klinis atau p-value upper-tail konvensional.
6. **Tab/Modal Riwayat Audit (opsional):** Konsumsi `GET /api/v1/audit/logs?limit=20&offset=0` dengan komponen `Table` shadcn/ui.

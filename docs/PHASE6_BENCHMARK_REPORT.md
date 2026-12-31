# Phase 6 Integration & Performance Benchmark Report
## MedCrypt-Vault: Backend REST API & SQLite WAL (`feat/api`)

> - **Tanggal Pengujian:** 31 Desember 2026
> - **Branch / Fondasi:** `feat/api` (berbasis `origin/main` @ `b9a1460`)
> - **Cakupan:** End-to-End Integration, Kompresi (1–50 KB), Kriptografi (50 KB), Steganografi 2D-DWT (256×256 – 2048×2048), Concurrency HTTP pada Uvicorn Lokal (1/5/10/20 klien), & Security Regression.
> - **Data Uji:** 100% data sampel sintetis (`sample_ehr_01.json`, `chest_xray_512.png`, serta payload & citra sintetis); **tidak menggunakan data pasien asli**.

---

## 1. Lingkungan Pengujian & Metodologi

| Komponen | Spesifikasi Aktual |
| :--- | :--- |
| **Sistem Operasi** | Windows 64-bit (`Windows-10-10.0.26300-SP0`, AMD64) |
| **Prosesor** | `Intel64 Family 6 Model 154 Stepping 3, GenuineIntel` (12 logical processors) |
| **Memori (RAM)** | 15,70 GB total (~2,30 GB tersedia saat benchmark berjalan) |
| **Python Runtime** | **Python 3.10.11** (`.venv` lokal) — **Python 3.12 tidak terpasang lengkap** (`Python312\python.exe` tidak ditemukan; kompatibilitas Python 3.12 belum diuji langsung) |
| **Dependensi Utama** | `fastapi 0.162.5`, `uvicorn 0.54.0`, `starlette 1.7.0`, `pydantic 2.14.4`, `numpy 2.2.6`, `PyWavelets 1.8.0`, `opencv-python-headless 5.1.0.95`, `cryptography 51.0.1`, `scipy 1.15.3`, `scikit-image 0.25.2`, `httpx 0.29.0`, `pytest 9.2.0` |
| **Parameter Keamanan** | AES-256-GCM AEAD + PBKDF2-HMAC-SHA256 (**600.000 iterasi**), header MCVT 90-byte, QIM $\Delta = 4.0$ (default) |

### Metodologi Pengukuran
1. **Kompresi:** 1 kali *warm-up* dilanjutkan rata-rata 3 kali pengulangan menggunakan `time.perf_counter()`, memverifikasi rekonstruksi 100% identik byte-per-byte di setiap iterasi.
2. **Kriptografi & 2D-DWT:** Pengukuran terisolasi per tahap (`compress_payload`, `encrypt_and_frame`, `embed_payload`, `extract_frame`, `deframe_and_decrypt`, `decompress_payload`). Kapasitas dicek via `calculate_capacity_bytes` sebelum penyisipan. **BER diukur langsung** membandingkan bitstream frame asli vs terekstrak via `calculate_ber(frame, ext_frame)` (terpisah dari verifikasi SHA-256).
3. **HTTP Concurrency:** Server `uvicorn backend.main:app` dijalankan secara lokal (`127.0.0.1`, `--no-access-log`, database SQLite WAL & direktori artefak terisolasi di temp directory), didahului 1 rangkaian warm-up penuh, lalu diuji menggunakan `ThreadPoolExecutor` + `httpx.Client` pada tingkat konkurensi 1, 5, 10, dan 20 klien.
4. **Batasan Klaim:** Benchmark dijalankan pada satu workstation lokal (`127.0.0.1`) dan **tidak boleh diinterpretasikan sebagai performa server produksi**.

---

## 2. Hasil End-to-End Integration & Live Uvicorn Smoke Test

Seluruh alur HTTP penuh (**Encode → Download → Extract → Forensics Compare → Forensics Artifacts (`diff` & `dwt`) → Audit Logs**) diuji pada `TestClient` (default `quantization_step = 4.0` dan non-default `2.5`) serta melalui koneksi TCP nyata ke server Uvicorn lokal (`tests/test_e2e_integration.py`):

- **Seluruh 9 endpoint** (`/health`, `/api/v1/system/health`, `/api/v1/compress`, `/api/v1/pipeline/encode`, `/api/v1/pipeline/extract`, `/api/v1/download/{file_id}`, `/api/v1/forensics/compare`, `/api/v1/forensics/{file_id}`, `/api/v1/audit/logs`) terdaftar sesuai OpenAPI `/openapi.json` dan Swagger UI `/docs`.
- **Kesamaan byte & integritas:** Byte payload EHR hasil pemulihan identik 100% dengan byte asli; tag AES-GCM dan checksum SHA-256 terverifikasi.
- **Konsistensi audit:** Tepat 3 baris (`ENCODE`, `DECODE`, `FORENSICS`) tercatat di SQLite WAL tanpa duplikasi, dengan nama file sintetis dan pemisahan kategori artefak (`stego` hanya di `/download`, `diff`/`dwt` hanya di `/forensics`).
- **Error RFC 7807:** Wrong passphrase (`401`), salah kategori (`400`), tidak ditemukan (`404`), dan error validasi (`422`) seluruhnya mengembalikan `application/problem+json` dengan `Cache-Control: no-store`.

---

## 3. Benchmark Kompresi (LZ77 + Canonical Huffman)

Target PRD F-01: reduksi **50% – 70%** dan *compression ratio* ($CR$) $\ge 2.0$.

| Kasus Uji | Profil | Ukuran Asli (B) | Terkompresi (B) | Rasio ($CR$) | Reduksi (%) | Entropi Asli | Entropi Komp. | Kompresi (ms) | Dekompresi (ms) | Status vs PRD |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| `sample_ehr_01.json` | Sampel existing | 1.738 | 1.242 | 1,40 | 28,54% | 4,9452 | 7,6421 | 7,31 | 1,46 | ❌ Di bawah target |
| 1 KB | Repetisi Tinggi | 1.307 | 443 | 2,95 | 66,11% | 4,9513 | 5,7814 | 3,21 | 0,15 | ✅ Memenuhi |
| 5 KB | Repetisi Tinggi | 5.507 | 518 | 10,63 | 90,59% | 4,9320 | 5,7958 | 7,22 | 0,44 | ✅ Melampaui |
| 10 KB | Repetisi Tinggi | 10.547 | 594 | 17,76 | 94,37% | 4,9301 | 5,7138 | 10,30 | 0,57 | ✅ Melampaui |
| 25 KB | Repetisi Tinggi | 25.667 | 780 | 32,91 | 96,96% | 4,9307 | 7,2886 | 26,92 | 2,97 | ✅ Melampaui |
| 50 KB | Repetisi Tinggi | 51.287 | 966 | 53,09 | 98,12% | 4,9291 | 7,0853 | 57,02 | 4,74 | ✅ Melampaui |
| 1 KB | Repetisi Rendah | 1.068 | 999 | 1,07 | 6,46% | 6,1350 | 6,4115 | 4,69 | 0,14 | ❌ Di bawah target |
| 5 KB | Repetisi Rendah | 5.168 | 4.102 | 1,26 | 20,63% | 6,1819 | 7,8860 | 20,77 | 7,29 | ❌ Di bawah target |
| 10 KB | Repetisi Rendah | 10.301 | 7.797 | 1,32 | 24,31% | 6,1801 | 7,9503 | 26,16 | 16,49 | ❌ Di bawah target |
| 25 KB | Repetisi Rendah | 25.634 | 18.555 | 1,38 | 27,62% | 6,1850 | 7,9772 | 88,93 | 26,20 | ❌ Di bawah target |
| 50 KB | Repetisi Rendah | 51.264 | 36.164 | 1,42 | 29,46% | 6,1856 | 7,9878 | 130,04 | 46,59 | ❌ Di bawah target |

**Analisis Transparan:**
- Pada berkas EHR longitudinal multi-kunjungan dengan repetisi istilah medis (1–50 KB), rasio kompresi mencapai **2,95× hingga 53,09×** (**66,11% – 98,12%**), melampaui target PRD.
- Pada single-encounter kecil (`sample_ehr_01.json`, 28,54%) dan data sintetis berentropi tinggi/repetisi rendah (`6,46% – 29,46%`), rasio berada di bawah target 50–70% karena batas teoritis Shannon Entropy ($\mathcal{H} \approx 6,18\text{ bit/byte}$) serta overhead tabel panjang kode Huffman kanonikal. Algoritma core Fase 2 tidak diubah.

---

## 4. Benchmark Enkripsi (50 KB) & Steganografi 2D-DWT Multi-Resolusi

### 4.1. Kompresi + Enkripsi Payload 50 KB Terisolasi (PBKDF2 600.000 Iterasi + AES-256-GCM)

| Profil Payload 50 KB | Ukuran Asli → Komp. → Frame (B) | Kompresi (ms) | Enkripsi + Frame (ms) | Total Komp. + Enkripsi (ms) | Dekripsi (ms) | Dekomp. + SHA-256 (ms) | Target PRD NFR-1 (`< 300 ms`) |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | :---: |
| **50 KB Repetisi Tinggi** | 51.287 → 966 → 1.056 | 52,17 | 81,99 | **134,16** | 80,56 | 4,19 | ✅ Memenuhi |
| **50 KB Repetisi Rendah** | 51.264 → 36.164 → 36.254 | 122,18 | 81,32 | **203,50** | 81,25 | 45,34 | ✅ Memenuhi |

Kedua profil 50 KB (repetisi tinggi maupun repetisi rendah) diukur langsung secara terpisah dari overhead HTTP dan memenuhi target PRD NFR-1 (`< 300 ms`) dengan parameter keamanan penuh **PBKDF2 600.000 iterasi + AES-256-GCM**.

### 4.2. Benchmark Steganografi 2D Haar DWT Multi-Resolusi ($\Delta = 4.0$)

| Resolusi Citra | Payload | Frame / Kapasitas Maks. (B) | Encrypt (ms) | Decrypt (ms) | DWT Embed (ms) | DWT Extract (ms) | PSNR (dB) | SSIM | MSE | BER Aktual (%) | SHA-256 |
| :--- | :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| `256 × 256` (sintetis) | `sample_ehr` (1,7 KB) | 1.332 / 4.096 | 84,45 | 87,67 | 22,13 | 1,22 | 55,99 | 0,998045 | 0,163849 | **0,00%** | ✅ |
| `512 × 512` (`chest_xray_512.png`) | `sample_ehr` (1,7 KB) | 1.332 / 16.384 | 84,00 | 185,79 | 44,65 | 11,47 | 62,05 | 0,999396 | 0,040527 | **0,00%** | ✅ |
| `1024 × 1024` (sintetis) | `sample_ehr` (1,7 KB) | 1.332 / 65.536 | 167,37 | 116,30 | 194,09 | 52,76 | 68,09 | 0,999882 | 0,010099 | **0,00%** | ✅ |
| `2048 × 2048` (sintetis) | `sample_ehr` (1,7 KB) | 1.332 / 262.144 | 82,54 | 84,24 | **755,81** | 221,34 | 74,11 | 0,999975 | 0,002524 | **0,00%** | ✅ |
| `2048 × 2048` (sintetis) | EHR sintetis (50 KB) | 1.056 / 262.144 | 81,90 | 85,17 | **713,58** | 232,38 | 75,16 | 0,999982 | 0,001980 | **0,00%** | ✅ |

- **Perbandingan Target PRD:**
  - `DWT + Embed + IDWT` citra `2048 × 2048`: **`713,58 – 755,81 ms`** (**✅ memenuhi target PRD NFR-1 `< 1,5 detik`**).
  - `PSNR`: **`55,99 – 75,16 dB`** (**✅ $\ge 40,0$ dB**); `SSIM`: **`0,998045 – 0,999982`** (**✅ $\ge 0,990$**).
  - **BER aktual (`calculate_ber(frame, ext_frame)`):** **`0,00%`** pada seluruh 5 konfigurasi (diukur langsung pada bitstream frame, terpisah dari verifikasi SHA-256).

---

## 5. Benchmark Performa HTTP & Concurrency (Live Uvicorn Localhost)

### 5.1. Endpoint Ringan (`GET /health` & `GET /api/v1/audit/logs`)

| Endpoint | Concurrency | Req | Sukses/Gagal | Error (%) | Durasi (s) | RPS | Avg (ms) | Median (ms) | P95 (ms) | Min (ms) | Max (ms) |
| :--- | :---: | ---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `GET /health` | 1 | 40 | 40 / 0 | 0,0% | 1,200 | 33,33 | 29,90 | 31,16 | 35,64 | 13,39 | 43,22 |
| `GET /health` | 5 | 60 | 60 / 0 | 0,0% | 0,263 | 228,30 | 20,24 | 17,60 | 35,06 | 9,05 | 40,83 |
| `GET /health` | 10 | 80 | 80 / 0 | 0,0% | 0,251 | 318,85 | 29,41 | 29,70 | 45,39 | 12,67 | 52,84 |
| `GET /health` | 20 | 100 | 100 / 0 | 0,0% | 0,303 | 330,08 | 48,45 | 44,36 | 90,16 | 16,19 | 147,60 |
| `GET /api/v1/audit/logs` | 1 | 30 | 30 / 0 | 0,0% | 1,271 | 23,61 | 42,25 | 44,08 | 58,84 | 18,39 | 68,24 |
| `GET /api/v1/audit/logs` | 5 | 40 | 40 / 0 | 0,0% | 0,261 | 153,28 | 30,42 | 27,90 | 46,90 | 10,97 | 57,59 |
| `GET /api/v1/audit/logs` | 10 | 60 | 60 / 0 | 0,0% | 0,252 | 237,91 | 37,31 | 33,96 | 50,47 | 23,27 | 68,23 |
| `GET /api/v1/audit/logs` | 20 | 80 | 80 / 0 | 0,0% | 0,294 | 272,41 | 65,59 | 67,26 | 86,94 | 26,00 | 114,32 |

### 5.2. Endpoint CPU-Bound (`512 × 512` `chest_xray_512.png` + `sample_ehr_01.json`, PBKDF2 600k + DWT + SSIM + SQLite WAL Write)

| Endpoint | Concurrency | Req | Sukses/Gagal | Error (%) | Durasi (s) | RPS | Avg (ms) | Median (ms) | P95 (ms) | Min (ms) | Max (ms) |
| :--- | :---: | ---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `POST /api/v1/pipeline/encode` | 1 | 5 | 5 / 0 | 0,0% | 1,429 | 3,50 | 285,37 | 277,25 | 324,61 | 251,52 | 330,93 |
| `POST /api/v1/pipeline/encode` | 5 | 10 | 10 / 0 | 0,0% | 0,955 | 10,47 | 438,76 | 436,56 | 539,07 | 318,86 | 543,56 |
| `POST /api/v1/pipeline/encode` | 10 | 20 | 20 / 0 | 0,0% | 1,603 | 12,48 | 701,17 | 713,22 | 841,46 | 520,03 | 925,88 |
| `POST /api/v1/pipeline/encode` | 20 | 20 | 20 / 0 | 0,0% | 1,519 | 13,17 | 1.197,25 | 1.260,10 | 1.431,40 | 733,17 | 1.449,04 |
| `POST /api/v1/pipeline/extract` | 1 | 5 | 5 / 0 | 0,0% | 0,923 | 5,42 | 183,40 | 195,43 | 197,44 | 162,80 | 197,45 |
| `POST /api/v1/pipeline/extract` | 5 | 10 | 10 / 0 | 0,0% | 0,792 | 12,63 | 351,66 | 345,26 | 494,94 | 203,24 | 529,79 |
| `POST /api/v1/pipeline/extract` | 10 | 20 | 20 / 0 | 0,0% | 0,924 | 21,65 | 423,30 | 418,28 | 537,13 | 301,08 | 578,46 |
| `POST /api/v1/pipeline/extract` | 20 | 20 | 20 / 0 | 0,0% | 0,923 | 21,66 | 644,97 | 607,81 | 825,56 | 456,00 | 856,28 |
| `POST /api/v1/forensics/compare` | 1 | 5 | 5 / 0 | 0,0% | 1,048 | 4,77 | 208,35 | 190,12 | 268,34 | 182,62 | 286,20 |
| `POST /api/v1/forensics/compare` | 5 | 10 | 10 / 0 | 0,0% | 0,612 | 16,33 | 280,74 | 278,06 | 312,83 | 249,50 | 324,61 |
| `POST /api/v1/forensics/compare` | 10 | 20 | 20 / 0 | 0,0% | 1,040 | 19,23 | 478,48 | 485,52 | 547,17 | 401,74 | 584,80 |
| `POST /api/v1/forensics/compare` | 20 | 20 | 20 / 0 | 0,0% | 1,302 | 15,36 | 1.017,52 | 1.003,77 | 1.168,43 | 878,29 | 1.297,81 |

- **Rekonsiliasi Jumlah Request HTTP & Baris Audit SQLite WAL:**
  - Total request benchmark: **`655` request HTTP** = `280` `GET /health` (`40+60+80+100`) + `210` `GET /api/v1/audit/logs` (`30+40+60+80`) + `55` `POST /api/v1/pipeline/encode` (`5+10+20+20`) + `55` `POST /api/v1/pipeline/extract` (`5+10+20+20`) + `55` `POST /api/v1/forensics/compare` (`5+10+20+20`).
  - Total baris di `audit_logs`: **`168` baris** = `3` warm-up (`1 encode + 1 extract + 1 forensics`) + `55 encode` + `55 extract` + `55 forensics`. (`GET /health` dan `GET /api/v1/audit/logs` tidak menulis baris audit.)
  - **SQLite WAL Contention:** **0 error lock (`database is locked`)** dan **0,0% error rate** di seluruh 655 request.
- **Catatan Pengukuran RSS Worker pada Windows:** Pada Windows, `.venv\Scripts\python.exe` adalah proses stub peluncur yang mem-spawn child worker `Python310\python.exe`, sehingga `GetProcessMemoryInfo(proc.pid)` hanya menangkap RSS proses stub (4,26 MB) dan **tidak boleh dianggap sebagai penggunaan memori worker Uvicorn**. Untuk mengukur RSS worker secara akurat di Windows, gunakan salah satu metode berikut: (a) meluncurkan worker langsung dengan executable `Python310\python.exe` dan `PYTHONPATH`/env venv, (b) menelusuri child PID via `psutil.Process(proc.pid).children(recursive=True)`, atau (c) mencatat `GetProcessMemoryInfo(GetCurrentProcess())` dari dalam proses worker. Profil `tracemalloc` in-process pada `test_security_regression_zero_spool_and_bounded_multipart_memory` memverifikasi alokasi puncak heap Python `< 128 MiB` pada siklus `256 × 256`.
- **Reproduksi Benchmark:** Seluruh pengujian regresi & smoke test dapat direproduksi langsung dengan:
  ```powershell
  cd medcrypt-vault\backend
  ..\..\.venv\Scripts\python.exe -m pytest tests -v
  ```
  Sedangkan benchmark multi-konkurensi dapat direproduksi dengan menjalankan `uvicorn backend.main:app --host 127.0.0.1 --port 8000 --no-access-log` dari `medcrypt-vault/` menggunakan `MEDCRYPT_DB_PATH` & `MEDCRYPT_ARTIFACTS_DIR` sementara, lalu mengirim request sintetik via `ThreadPoolExecutor` + `httpx.Client` pada tingkat konkurensi 1, 5, 10, dan 20 setelah 1 rangkaian warm-up.
- **Risiko Memori Concurrency Multipart:** Karena streaming parser in-memory menjaga buffer hingga 15 MiB per citra (maks. 30 MiB pada `/forensics/compare`) di RAM untuk mencegah disk spooling, 20 klien konkuren yang mengunggah citra maksimal 15 MiB secara serentak berpotensi memakai ~300–600 MiB RAM. Disarankan pembatasan konkurensi/rate-limiting di reverse proxy apabila sistem dikembangkan melampaui prototipe workstation lokal.

---

## 6. Security Regression & Keterbatasan Penting (Transparansi Akademik)

1. **Security Regression:** Seluruh uji regresi (wrong passphrase, tampered image, invalid JSON/image, capacity exceeded, oversized/malformed multipart, nol temporary file disk spooling, anti-SQLi, path traversal, symlink escape, artifact TTL expiration `410`, rollback cleanup `500`, dan nol kebocoran plaintext di DB/WAL/artefak/log/error) lulus 100% (**132/132 pytest PASS**).
2. **Migrasi `payload_sha256` Nullable Masih Menunggu Persetujuan Kelompok:** Kegagalan `DECODE` (`AUTH_FAILED`, `CORRUPT_DATA`) belum tercatat di tabel `audit_logs` SQLite karena constraint `NOT NULL` pada `docs/DATABASE.md` (tidak ada pemalsuan hash; audit trail belum lengkap untuk kegagalan dekode).
3. **Semantik Chi-Square `p_value`:** Core Fase 5 menggunakan `chi2.cdf(stat, df)` sebagai skor kealamian non-LSB (sehingga menghasilkan `1.0` pada $\chi^2 \gg \text{df}$), berbeda dari p-value upper-tail Pearson konvensional (`chi2.sf`). Survival function `chi2.sf` bukan probabilitas posterior keberadaan steganografi.
4. **Klaim Klinis & Forensik:** Label `clinical_verdict` dan `verdict` forensik adalah ringkasan ambang metrik matematis semata dan **tidak boleh dianggap sebagai validasi klinis diagnostik maupun jaminan ketakterdeteksian universal**.
5. **Perbedaan Kontrak `GET /api/v1/audit/logs`:** Mengembalikan objek paginasi `{status, total, limit, offset, items}` (berbeda dari contoh array polos pada `docs/API.md` awal).
6. **Prototipe Lokal Tanpa Autentikasi/RBAC:** Seluruh endpoint (termasuk `/download/{file_id}`, `/forensics/{file_id}`, dan `/audit/logs`) mengandalkan isolasi `127.0.0.1`, TTL pendek, dan `Cache-Control: no-store`, belum memiliki autentikasi pengguna/RBAC.
7. **Kompatibilitas Python 3.12:** Belum diuji langsung karena `Python312\python.exe` tidak tersedia di perangkat ini (seluruh 132 test dijalankan pada **Python 3.10.11**).
8. **Koordinasi Frontend Fase 7:** Frontend `medcrypt-vault/frontend/src/` perlu dihubungkan ke 9 endpoint nyata (mengganti data mock pada Tab 1–3, menggunakan `stego_image_url` untuk unduhan, `difference_map_url`/`dwt_subband_url` inline PNG, `chi_square_curve` & `histogram` 256-bin untuk Recharts, menangani `psnr_db === null` dan `bit_error_rate_percent === null`, serta menambahkan tabel riwayat audit berbasis respons paginasi `/api/v1/audit/logs`).

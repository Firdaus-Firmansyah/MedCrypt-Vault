# Phase 6 Final Security Review & Pre-Commit Audit Report
## MedCrypt-Vault — Backend REST API & SQLite WAL (`feat/api`)

> - **Tanggal Audit:** 1 Januari 2027 (Audit lanjutan pada `feat/api-audit` di atas `feat/api` @ `0ac4871`)
> - **Branch / Base Commit:** `feat/api-audit` (berbasis `origin/feat/api` @ `0ac4871`, base `origin/main` @ `b9a1460`)
> - **Lingkup:** Seluruh file baru & termodifikasi Fase 6 pada `medcrypt-vault/backend/api/`, `main.py`, `run_system.py`, `pyproject.toml`, `requirements.txt`, `.gitignore`, dan test suite (`136/136 PASS` pada Python 3.12.6).
> - **Batasan Audit:** Algoritma core Fase 1–5 (`backend/core/`) dan frontend Fase 7 (`frontend/`) tidak dimodifikasi. Lulusnya automated test **bukan** klaim keamanan absolut maupun kesiapan produksi.

---

## 1. Metodologi Pemeriksaan

1. **Verifikasi Ruang Lingkup Git:** `git fetch origin --prune`, `git diff --stat b9a1460`, pemeriksaan `backend/core/` & `frontend/` tetap bersih, dan audit staged/untracked files.
2. **Static Code Review Manual & Pattern Scan:** Audit menyeluruh terhadap validasi Pydantic v2, streaming multipart parser, ASGI middleware, penangan error RFC 7807, SQLite WAL repository/transactions, manajemen artefak PNG, CORS, `Cache-Control`, dan logging.
3. **Dynamic & Regression Verification:** Eksekusi 133 automated tests (termasuk uji injeksi SQL, path traversal, symlink escape, decompression bomb, validasi citra konkuren 16 thread, zero-tempfile monkeypatch, wrong passphrase, tampered stego, rollback cleanup, dan live localhost Uvicorn TCP smoke test).
4. **Repository Hygiene Check:** Verifikasi tidak ada `.venv`, `.env`, private keys, `.db`/`.db-wal`/`.db-shm`, artefak PNG runtime, `__pycache__`, atau data pasien asli di working tree maupun tracked/untracked files.

---

## 2. Ringkasan Temuan Berdasarkan Severity

| Severity | Jumlah | Ringkasan |
| :---: | :---: | :--- |
| **Critical** | **0** | Tidak ditemukan celah eksekusi kode, kebocoran plaintext EHR/passphrase, bypass autentikasi AES-GCM, atau SQL injection. |
| **High** | **0** | Tidak ditemukan bypass path traversal, symlink escape, wildcard CORS + credentials, atau disk spooling plaintext EHR pada endpoint baru. |
| **Medium** | **3 terbuka (1 resolved)** | `MEDIUM-01` (**RESOLVED** — `Image.MAX_IMAGE_PIXELS` kini ditetapkan sekali di level modul); terbuka: belum ada autentikasi/RBAC pada endpoint lokal; potensi konsumsi RAM tinggi pada upload konkuren ukuran maksimum; audit trail SQLite belum mencatat kegagalan `DECODE` (menunggu persetujuan migrasi DB). |
| **Low** | **3 terbuka (1 resolved)** | Pembatalan request saat worker threadpool sedang berjalan; `shell=True` statis pada `run_system.py` (pre-existing); `LOW-03` (**RESOLVED** — endpoint legacy `/api/v1/compress` kini dibatasi 1 MiB, `extra="forbid"`, dan memasang `Cache-Control: no-store`); pemindaian advisory dependensi (`pip-audit`) belum terpasang offline. |
| **Informational** | **4 (1 verified)** | Keterbatasan zeroization memori CPython; SQLite WAL bukan enkripsi disk; `INFO-03` (**VERIFIED** pada Python 3.12.6, 136/136 PASS); semantik Chi-Square CDF Fase 5. |

---

## 3. Detail Temuan, Bukti File, & Rekomendasi

### [MEDIUM-01] Thread-Safety Race Condition pada Mutasi Global `PIL.Image.MAX_IMAGE_PIXELS` — ✅ RESOLVED
- **Lokasi:** [upload_validation.py](../medcrypt-vault/backend/api/services/upload_validation.py#L53-L56), [upload_validation.py](../medcrypt-vault/backend/api/services/upload_validation.py#L190-L234) (`_inspect_image_header_safe`)
- **Root Cause:** Sebelumnya `_inspect_image_header_safe()` memutasi atribut global `Image.MAX_IMAGE_PIXELS` lalu mengembalikannya di `finally` pada setiap request di dalam `run_in_threadpool`, menimbulkan potensi race condition antartread saat validasi citra berjalan konkuren.
- **Solusi yang Diterapkan:** Audit seluruh repositori mengonfirmasi `upload_validation.py` adalah satu-satunya modul yang menggunakan `PIL.Image`. Konfigurasi `Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS` (25 MP) kini ditetapkan **sekali saat import modul** dan seluruh mutasi global per-request dihapus, sambil mempertahankan pengecekan dimensi (`16×16`–`8192×8192`), total piksel (`<= 25.000.000`), dan penanganan `Image.DecompressionBombError` sebelum `cv2.imdecode`.
- **Hasil Regression Testing:** `test_pillow_max_image_pixels_configured_once_and_thread_safe_concurrently` di [test_api_schemas_and_uploads.py](../medcrypt-vault/backend/tests/test_api_schemas_and_uploads.py#L501-L563) memverifikasi penolakan header 100 MP & 30 MP, pemulihan citra normal setelah gagal, serta 80 validasi campuran (PNG/TIFF/BMP/bomb) secara konkuren di 16 thread dengan `Image.MAX_IMAGE_PIXELS` tetap konsisten `25.000.000` (133/133 pytest PASS pada Python 3.10.11 & 136/136 pytest PASS pada Python 3.12.6 + live Uvicorn smoke test PASS).
- **Status:** **RESOLVED.**

### [MEDIUM-02] Belum Ada Autentikasi Pengguna, Sesi Dokter, maupun RBAC
- **Lokasi:** [pipeline.py](../medcrypt-vault/backend/api/routes/pipeline.py), [forensics.py](../medcrypt-vault/backend/api/routes/forensics.py), [audit.py](../medcrypt-vault/backend/api/routes/audit.py)
- **Bukti:** Endpoint `/download/{file_id}`, `/forensics/{file_id}`, `/audit/logs`, dan `/pipeline/*` tidak memerlukan token sesi/autentikasi. Tabel `doctor_sessions` di SQLite baru pada tahap DDL.
- **Dampak:** Siapa pun yang dapat menjangkau port `8000` dapat mengakses log audit atau mengunduh artefak jika mengetahui ID. Identifier sintetis acak (`16-hex`) **bukan** pengganti autentikasi.
- **Mitigasi Saat Ini:** Binding default ke `127.0.0.1`, TTL artefak (3600 detik), dan `Cache-Control: no-store`.
- **Rekomendasi:** Wajib menambahkan autentikasi, otorisasi kepemilikan artefak, dan TLS sebelum deployment di luar localhost.
- **Status:** Keterbatasan desain prototipe akademik lokal (terdokumentasi).

### [MEDIUM-03] Risiko Konsumsi Memori Tinggi pada Upload Multipart Konkuren Ukuran Maksimum
- **Lokasi:** [multipart_parser.py](../medcrypt-vault/backend/api/services/multipart_parser.py#L72-L210), [forensics.py](../medcrypt-vault/backend/api/routes/forensics.py#L51-L62)
- **Bukti:** Untuk menghilangkan disk spooling `SpooledTemporaryFile`, parser menjaga setiap part di RAM hingga `15 MiB` per citra (`~30 MiB` per request `/forensics/compare`).
- **Dampak:** 20 klien serentak mengirim unggahan ukuran maksimum dapat mengonsumsi `~300–600 MiB+` RAM sekaligus (potensi OOM / DoS pada perangkat RAM terbatas).
- **Rekomendasi:** Tambahkan pembatas konkurensi (`asyncio.Semaphore`) untuk endpoint pemrosesan citra dan rate limiting pada reverse proxy jika digunakan multi-user.
- **Status:** Terdokumentasi sebagai risiko kapasitas lokal.

### [MEDIUM-04] Audit Trail SQLite Belum Mencatat Kegagalan `DECODE` (`AUTH_FAILED` & `CORRUPT_DATA`)
- **Lokasi:** [database.py](../medcrypt-vault/backend/api/services/database.py#L42), [pipeline_service.py](../medcrypt-vault/backend/api/services/pipeline_service.py#L290-L355)
- **Bukti:** Kolom `audit_logs.payload_sha256` bertipe `TEXT NOT NULL` sesuai DDL `docs/DATABASE.md`, sedangkan pada kegagalan autentikasi/header korup payload EHR belum tersedia. Service menghindari pemalsuan hash dan hanya mencatat log peringatan tersanitasi.
- **Dampak:** Upaya brute-force passphrase salah tidak muncul pada `GET /api/v1/audit/logs`.
- **Rekomendasi:** Terapkan usulan migrasi terkontrol (`payload_sha256 TEXT NULL` + `CHECK` untuk `SUCCESS`) setelah mendapat persetujuan kelompok.
- **Status:** Menunggu keputusan kelompok.

### [LOW-01] Pembatalan Request Klien Saat Worker Threadpool Berjalan
- **Lokasi:** [pipeline.py](../medcrypt-vault/backend/api/routes/pipeline.py#L157), [forensics.py](../medcrypt-vault/backend/api/routes/forensics.py#L173)
- **Bukti:** `run_in_threadpool` tidak dapat membatalkan thread CPython yang sudah mengeksekusi PBKDF2/DWT jika klien memutus koneksi di tengah proses; buffer multipart tetap dibersihkan oleh `finally`.
- **Rekomendasi:** Acceptable untuk workstation lokal; TTL cleanup menangani artefak yang tidak diunduh.
- **Status:** Diterima untuk prototipe lokal.

### [LOW-02] `shell=True` Statis pada Peluncur Frontend di `run_system.py` (Pre-Existing)
- **Lokasi:** [run_system.py](../medcrypt-vault/run_system.py#L44)
- **Bukti:** `subprocess.Popen(["npm", "run", "dev"], cwd=str(FRONTEND_DIR), shell=True)` adalah kode existing Fase 1 untuk kompatibilitas `npm.cmd` Windows tanpa input pengguna.
- **Rekomendasi:** Di masa depan gunakan `shutil.which("npm")` tanpa `shell=True`.
- **Status:** Pre-existing, di luar scope perubahan Fase 6.

### [LOW-03] Endpoint Legacy `POST /api/v1/compress` Belum Memiliki `Cache-Control: no-store` & Batas Khusus 1 MiB — ✅ RESOLVED
- **Lokasi:** [system.py](../medcrypt-vault/backend/api/routes/system.py), [schemas/system.py](../medcrypt-vault/backend/api/schemas/system.py)
- **Solusi yang Diterapkan (`feat/api-audit`):** `CompressRequest` kini menetapkan `ConfigDict(extra="forbid")` dan `max_length=1_048_576`, `compress_text()` memvalidasi panjang byte UTF-8 eksplisit `<= 1_048_576` (RFC 7807 `413`), serta memasang header `Cache-Control: no-store`, `Pragma: no-cache`, dan `X-Content-Type-Options: nosniff`.
- **Hasil Regression Testing:** 3 pengujian baru di [test_api_foundation.py](../medcrypt-vault/backend/tests/test_api_foundation.py) memverifikasi header keamanan, penolakan field ekstra (`422`), serta penolakan payload `> 1M` karakter (`422`) dan `> 1 MiB` byte UTF-8 multi-byte (`413`).
- **Status:** **RESOLVED.**

### [LOW-04] Pemindaian Advisory Kerentanan Dependensi (`pip-audit`) Belum Terpasang Offline
- **Lokasi:** [requirements.txt](../medcrypt-vault/backend/requirements.txt)
- **Bukti:** `requirements.txt` menggunakan batas bawah (`>=`) tanpa hash lockfile dan `pip-audit` tidak tersedia di `.venv`.
- **Rekomendasi:** Tambahkan `pip-audit` dan GitHub Dependabot pada workflow CI (Fase 8).
- **Status:** Terdokumentasi untuk Fase 8.

### [INFO-01 s.d. INFO-04] Keterbatasan Arsitektur & Lingkungan yang Terdokumentasi
1. **Best-Effort Zeroization:** `zeroize_buffer()` menimpa buffer `bytearray` mutable, namun tidak dapat menjamin penghapusan seketika objek immutable `str`/`bytes` pada heap CPython.
2. **SQLite WAL ≠ Enkripsi Database:** WAL hanya mekanisme konkurensi/durabilitas; privasi bergantung pada kebijakan Zero-Plaintext Storage.
3. **Verifikasi Python 3.12 (`VERIFIED`):** Baseline `133/133` lulus pada Python 3.10.11 (`feat/api`), lalu diperluas dan **terverifikasi `136/136 PASS` pada Python 3.12.6 + FastAPI 0.165.0 + httpx 0.28.1** (`feat/api-audit`).
4. **Semantik Chi-Square Fase 5 & Klaim Klinis:** `p_value` memakai `chi2.cdf` (skor kealamian non-LSB), bukan p-value upper-tail Pearson konvensional; metrik objektif bukan validasi klinis maupun jaminan ketakterdeteksian universal.

---

## 4. Kontrol Keamanan yang Terverifikasi Aktif

- ✅ **AES-256-GCM AEAD + PBKDF2 600.000 iterasi + SHA-256 Layer 2:** Fail-closed sebelum plaintext dikembalikan (`pipeline_service.py`, `test_extract_api.py`).
- ✅ **Zero-Tempfile Streaming Multipart Parser:** 0 `SpooledTemporaryFile`/`NamedTemporaryFile` tercipta pada upload valid, malformed, dan oversized (`multipart_parser.py`, `test_encode_api.py`, `test_extract_api.py`, `test_forensics_api.py`).
- ✅ **Pre-Parsing ASGI Body Size Guard:** Menolak body > 32 MiB via `Content-Length` maupun chunked stream dengan RFC 7807 `413` (`middleware.py`).
- ✅ **Magic Bytes + Anti-Decompression-Bomb + Format Enforcement:** Cover (PNG/TIFF/BMP), Stego (PNG lossless wajib), batas 15 MiB & 25 MP (`upload_validation.py`).
- ✅ **Artifact Isolation:** Nama sintetis, validasi regex, anti-traversal, anti-symlink (`is_symlink()`), kategori terpisah (`stego` vs `diff`/`dwt`), TTL `410 Gone`, dan rollback cleanup (`artifact_store.py`).
- ✅ **Parameterized SQL & SQLite WAL:** Anti-SQLi, `PRAGMA journal_mode=WAL`, `busy_timeout=5000`, transaksi `BEGIN IMMEDIATE`, 0 lock error pada 168 concurrent writes (`database.py`, `audit_repository.py`).
- ✅ **CORS Eksplisit & `Cache-Control: no-store`:** Menolak wildcard `*`, membatasi method/header, dan menerapkan `Cache-Control: no-store` pada endpoint sensitif serta seluruh respons error RFC 7807 (`config.py`, `errors.py`).
- ✅ **Pencegahan Penyimpanan Plaintext & Sanitasi RFC 7807 (Sesuai Skenario Uji):** `SecretStr`, `extra="forbid"`, tanpa stack trace/secret/PHI pada respons, DB, WAL, artefak, maupun log pada seluruh skenario pengujian sintetis (`errors.py`, `schemas/`, `test_*`). *(Catatan: bukan klaim penghapusan memori CPython absolut.)*

---

## 5. Kesimpulan Kesiapan Pull Request

- **Status untuk Prototipe Akademik (Tugas Akhir TK-PD):** **SIAP DIAJUKAN UNTUK REVIEW KELOMPOK** (dengan 0 temuan Critical/High, `MEDIUM-01` & `LOW-03` telah diperbaiki, **136/136 test PASS di Python 3.12.6**, live Uvicorn smoke test lulus di `feat/api`, dan kebersihan repository terverifikasi).
- **Status untuk Produksi / Lingkungan Klinis:** **BELUM PRODUCTION-READY** hingga seluruh temuan Medium/Low yang tersisa (autentikasi/RBAC, TLS, concurrency throttling, migrasi audit kegagalan `DECODE`, `pip-audit` CI, serta validasi klinis resmi) diselesaikan.

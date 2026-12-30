# Backend, APIs & Database Skill (FastAPI + Pydantic v2 + SQLite WAL)
> Adaptasi dari kategori **Backend & APIs** dan **Database** ([agenticskills.io](https://agenticskills.io/category/backend)) untuk layanan **MedCrypt-Vault** (`docs/API.md` & `docs/DATABASE.md`).

## 1. Struktur Modular FastAPI
- Pisahkan tanggung jawab secara tegas:
  - `backend/api/schemas/` — kontrak Pydantic v2 (`PatientRecordSchema`, `EncodeMetricsSchema`, `ForensicResultSchema`, `ProblemDetailSchema`).
  - `backend/api/routes/` — routing tipis (`pipeline.py`, `forensics.py`, `audit.py`, `system.py`).
  - `backend/api/services/` — orkestrasi `core/compression`, `core/security`, `core/steganography`, dan `core/metrics`.
- `backend/core/` **wajib tetap murni** tanpa impor `fastapi`, `starlette`, atau `sqlite3`.

## 2. Kontrak Upload/Download & Validasi Input
- Endpoint utama:
  - `POST /api/v1/pipeline/encode`: `multipart/form-data` (`cover_image: UploadFile`, `payload_json: str`, `passphrase: str`, `delta: int = 4`).
  - `POST /api/v1/pipeline/extract`: `multipart/form-data` (`stego_image: UploadFile`, `passphrase: str`).
  - `POST /api/v1/forensics/compare`: `multipart/form-data` (`cover_image: UploadFile`, `stego_image: UploadFile`).
  - `GET /api/v1/audit/logs` & `GET /health`.
- Validasi ketat: tipe file (`image/png`, `image/bmp`, `image/tiff` untuk cover; **PNG lossless wajib** untuk stego saat ekstraksi), batas ukuran maksimum (mis. 15 MB), dan rentang kuantisasi `delta` $\in [2, 6]$.
- Kembalikan citra stego dengan header `Content-Type: image/png` dan metadata metrik terstruktur (atau JSON berisi base64 PNG + metrik sesuai kesepakatan `docs/API.md`).

## 3. Error Handling Standar RFC 7807
Petakan *custom domain exceptions* (`backend/core/exceptions.py`) ke status HTTP yang tepat menggunakan handler global FastAPI:
- `CapacityExceededError` → `413 Payload Too Large`
- `InvalidImageFormatError` → `400 Bad Request`
- `AuthenticationFailedError` → `401 Unauthorized` (pesan generik, jangan bocorkan alasan kriptografi internal)
- `CorruptFrameHeaderError` → `422 Unprocessable Entity`

## 4. Database SQLite WAL (`Zero-Plaintext Storage`)
- Aktifkan `PRAGMA journal_mode=WAL;` dan `PRAGMA foreign_keys=ON;` saat inisialisasi koneksi.
- **Dilarang keras** menyimpan plaintext rekam medis pasien (NIK, diagnosa, resep) atau passphrase dokter ke SQLite; simpan hanya metadata audit (`timestamp`, `operation_type`, `cover_sha256`, `stego_sha256`, `psnr_db`, `ssim`, `ber_percent`, `status`).
- Selalu gunakan *parameterized queries* (`?`), indeks pada kolom pencarian waktu/status (`audit_logs(created_at)`), dan tutup koneksi dengan context manager.

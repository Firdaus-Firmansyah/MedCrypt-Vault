# Implementation Plan & Engineering Checklist
## MedCrypt-Vault: Step-by-Step Build Roadmap (React 18 + shadcn/ui + FastAPI)

> **Status Terkini (1 Januari 2027):** **Fase 1–7 SELESAI di branch `feat/ui-integration-audit` (136/136 pytest PASS di Python 3.12.6, frontend lint & build PASS)** • Pembagian tim **5 anggota** (Fase 3–7 masing-masing 1 orang; Fase 8–9 bersama) • **Tersisa Fase 8–9** menuju deadline **16 Januari 2027**.

---

### 1. Phased Architecture Breakdown

Implementasi MedCrypt-Vault dibagi menjadi **9 Fase Terstruktur** untuk menjamin kode modular, bebas bug, dan siap didemonstrasikan di depan kelas dan dosen penguji.

```mermaid
gantt
    title Roadmap Eksekusi Proyek MedCrypt-Vault
    dateFormat  YYYY-MM-DD
    section Fase 1-3 (Core Engine)
    Fase 1: Inisialisasi & Scaffolding        :active, p1, 2026-11-21, 2d
    Fase 2: Engine Kompresi (LZ77 + Huffman) :p2, after p1, 3d
    Fase 3: Engine Keamanan (AES-GCM + KDF)   :p3, after p2, 2d
    section Fase 4-5 (Stego & Forensik)
    Fase 4: Engine Steganografi 2D-DWT        :p4, after p3, 4d
    Fase 5: Engine Forensik (PSNR, SSIM, χ²) :p5, after p4, 3d
    section Fase 6-7 (API & UI)
    Fase 6: Backend API Layer (FastAPI)       :p6, after p5, 3d
    Fase 7: Medical PACS Frontend UI (shadcn) :p7, after p6, 4d
    section Fase 8-9 (QA & Demo)
    Fase 8: Test Suite & Verifikasi BER 0%   :p8, after p7, 2d
    Fase 9: Paket Presentasi & Demo Script   :p9, after p8, 2d
```

---

### 2. Rincian Pekerjaan Tiap Fase (Checklist)

#### FASE 1: Inisialisasi Proyek & Scaffolding ✅ SELESAI
- [x] Buat struktur folder proyek monorepo modular di folder `TUGAS AKHIR/medcrypt-vault`:
  ```
  medcrypt-vault/
  ├── backend/
  │   ├── core/
  │   │   ├── compression/    # LZ77, Canonical Huffman, Shannon Entropy
  │   │   ├── security/       # AES-256-GCM, PBKDF2, Frame Header 90-byte
  │   │   ├── steganography/  # 2D-DWT, IDWT, QIM Embedder & Extractor
  │   │   └── metrics/        # MSE, PSNR, SSIM, Chi-Square Steganalysis
  │   ├── api/                # FastAPI routers, schemas, services
  │   ├── tests/              # Pytest unit & integration tests
  │   ├── sample_data/        # Sample medical X-Ray PNGs & dummy EHR JSONs
  │   ├── requirements.txt    # Python dependencies
  │   └── main.py             # FastAPI entry point
  ├── frontend/               # React 18 + Vite + Tailwind CSS + shadcn/ui
  │   ├── src/
  │   │   ├── components/
  │   │   │   ├── ui/         # Generated shadcn/ui primitives
  │   │   │   └── medical/    # Custom Medical PACS components (XRayViewer, etc.)
  │   │   ├── lib/            # utils.ts (cn helper), api.ts (Axios client)
  │   │   ├── hooks/          # useEncode, useExtract, useForensics
  │   │   └── App.tsx         # Main Workstation Shell
  │   ├── package.json
  │   ├── tailwind.config.js
  │   └── vite.config.ts
  ├── docs/                   # Spesifikasi lengkap (PRD, TRD, APP_FLOW, dll.)
  └── run_system.py           # Unified launcher (starts backend & frontend)
  ```
- [x] Siapkan dependensi Python (`requirements.txt`):
  `numpy`, `PyWavelets`, `opencv-python-headless`, `cryptography`, `pydantic`, `fastapi`, `uvicorn`, `pytest`. *(Catatan: saat ini terpasang di environment Python 3.12 sistem; opsional buat `venv` jika dibutuhkan anggota tim.)*
- [x] Inisialisasi Frontend dengan Node.js (Vite + React + TypeScript):
  `npm create vite@latest frontend -- --template react-ts`

---

#### FASE 2: Core Compression & Entropy Engine (Pure Python) ✅ SELESAI
- [x] **Modul `entropy.py`:**
  - Fungsi `calculate_shannon_entropy(data: bytes) -> float` berbasis rumus Shannon.
  - Fungsi `calculate_image_entropy(image: np.ndarray) -> float`.
- [x] **Modul `lz77.py`:**
  - Implementasi *Sliding Window* dengan Hash-Chaining untuk mencari *Longest Common Match*.
  - Parameter: $W_s = 32.768\text{ byte}$ (search buffer), $W_l = 256\text{ byte}$ (lookahead buffer), minimum match = 3 byte.
  - Fungsi `tokenize` / `untokenize` serta `compress(data: bytes) -> bytes` & `decompress(packed_data: bytes) -> bytes`.
- [x] **Modul `huffman.py`:**
  - Membangun *Min-Heap Priority Queue* berdasarkan frekuensi kemunculan simbol/byte.
  - Memverifikasi aturan *Prefix Property* secara matematis.
  - Mengonversi pohon ke format *Canonical Huffman* untuk efisiensi serialisasi bitstream.
  - Bit-packer dan bit-unpacker untuk pembungkusan byte presisi tinggi.

---

#### FASE 3: Cryptographic & Binary Framing Engine ✅ SELESAI (Diperketat di `aa9cf84`)
- [x] **Modul `cipher.py`:**
  - Penurunan kunci dengan `PBKDF2HMAC` (SHA-256, 600.000 iterasi, 16-byte salt acak).
  - Enkripsi dan dekripsi menggunakan `AESGCM` (256-bit key, 12-byte nonce acak, 16-byte authentication tag).
  - Hardening audit: validasi tipe `ciphertext` (`TypeError`) dan penyempitan blok `except InvalidTag`.
- [x] **Modul `framing.py`:**
  - Pembentukan paket biner 90-byte: Magic byte (`MCVT`), salt, nonce, compressed_size, original_size, auth_tag, SHA-256 hash.
  - Parser dan validator frame biner pada saat ekstraksi, validasi input non-kosong, serta helper `peek_frame_header()`.

---

#### FASE 4: Medical Steganography Engine (2D-DWT) ✅ SELESAI (`feat/stego`)
- [x] **Modul `dwt.py`:**
  - Fungsi transformasi 2D Haar DWT menghasilkan matriks sub-band $LL, LH, HL, HH$ (Grayscale 2D & citra warna 3-channel via luminansi `Y` pada `YCrCb`).
  - Fungsi rekonstruksi 2D Inverse DWT (IDWT) dengan pemotongan rentang $[0, 255]$ dan pembulatan uint8.
  - Pembatasan blok `2×2` utuh (`floor(H/2) × floor(W/2)`) agar dimensi ganjil (mis. `513×511`) bebas *edge-padding aliasing*.
- [x] **Modul `embedder.py`:**
  - Pemeriksa kapasitas (*Capacity Pre-Check*): Memastikan panjang payload biner $\le \text{panjang koefisien}(LH + HL)$ pada blok utuh.
  - Penyisipan vektorisasi *Parity-Preserving Nearest-Lattice Integer QIM* ($\Delta \in [2.0, 6.0]$, default `4.0`) pada sub-band $LH$ dan $HL$ + rekonsiliasi paritas `HH` mod-4.
  - Proteksi penuh sub-band $LL$ agar tidak diubah sama sekali (`ll_unchanged = True` di seluruh pengujian).
- [x] **Modul `extractor.py`:**
  - Ekstraksi urutan bit dari koefisien sub-band $LH$ dan $HL$ citra stego dengan pembulatan `np.round(..., 9)` sebelum modulo.
  - Ekstraksi dua tahap terintegrasi dengan `peek_frame_header()` (90 byte pertama) lalu `unpack_frame(strict_length=True)`.

---

#### FASE 5: Forensic & Quality Analytics Engine ✅ SELESAI (Diperketat di `feat/forensics-audit`)
- [x] **Modul `quality.py`:**
  - Perhitungan Mean Squared Error (MSE) tervektorisasi (`calculate_mse`).
  - Perhitungan Peak Signal-to-Noise Ratio (PSNR) dengan validasi $PSNR \ge 40\text{ dB}$ (`calculate_psnr`).
  - Perhitungan Structural Similarity Index (SSIM) menggunakan jendela Gaussian $11 \times 11$ (`calculate_ssim`, $\sigma = 1.5$, Grayscale 2D & 3-channel color).
  - Perhitungan Bit Error Rate (BER) untuk `bytes` dan array bit (`calculate_ber`, `calculate_ber_details`, target: $BER = 0.00\%$), serta `evaluate_image_quality()` terpadu dengan Shannon Entropy & verdict klinis.
- [x] **Modul `steganalysis.py`:**
  - Algoritma uji statistik $\chi^2$ (Chi-Square) pada histogram pasangan nilai piksel (PoVs) (`chi_square_steganalysis`) beserta derajat kebebasan (*degrees of freedom*) dan $p\text{-value}$ ($p > 0.05$ untuk citra alami/DWT, terdeteksi anomali pada LSB replacement).
  - Kurva progresif Chi-Square (`compute_chi_square_curve`), histogram 256-bin (`compute_histogram`), peta selisih citra (*Amplified Difference Map* $|I - I'| \times 20$, `generate_difference_map`), visualisasi grid 2×2 sub-band DWT (`generate_dwt_subband_visualization`), dan orkestrator `run_forensic_comparison()`.
  - Hardening audit: validasi `math.isfinite()` untuk `max_pixel`/`sigma`/`amplification`, penolakan tipe `bool`/`float` pada `win_size`/`num_points`, validasi awal `significance_level` di `run_forensic_comparison()`, serta optimasi akumulasi histogram inkremental $O(N)$ pada `compute_chi_square_curve()`.

---

#### FASE 6: Backend Service & REST API Layer (FastAPI) ✅ SELESAI (Diperketat di `feat/api-audit`)
- [x] Skema Pydantic v2 modular (`api/schemas/`: `common.py`, `problem.py`, `system.py`, `pipeline.py`, `forensics.py`, `audit.py`) dengan `SecretStr` dan `extra="forbid"`.
- [x] Infrastruktur inti: `api/config.py` (CORS eksplisit), `api/middleware.py` (ASGI pre-parsing body guard 32 MiB), `api/errors.py` (RFC 7807 `application/problem+json`), *zero-tempfile streaming multipart parser* (`multipart_parser.py`), `upload_validation.py` (magic bytes, anti-decompression-bomb thread-safe `25 MP`), dan `ArtifactStore` terisolasi (TTL `410 Gone`, anti-traversal/symlink).
- [x] SQLite WAL Zero-Plaintext (`database.py`, `audit_repository.py`, `audit_service.py`) untuk tabel `audit_logs` & `doctor_sessions` dengan *parameterized queries* dan transaksi `BEGIN IMMEDIATE`.
- [x] 9 Endpoint aktif:
  - `POST /api/v1/pipeline/encode` & `GET /api/v1/download/{file_id}`
  - `POST /api/v1/pipeline/extract`
  - `POST /api/v1/forensics/compare` & `GET /api/v1/forensics/{file_id}`
  - `GET /api/v1/audit/logs` (paginasi & filter)
  - `GET /health`, `GET /api/v1/system/health`, dan `POST /api/v1/compress` (hardening `LOW-03`: 1 MiB, `extra="forbid"`, `Cache-Control: no-store`, `Pragma: no-cache`, `X-Content-Type-Options: nosniff`).

---

#### FASE 7: Interactive Medical PACS Frontend UI (shadcn/ui + Tailwind CSS + @xyflow/react) ✅ SELESAI (Dilengkapi di `feat/ui-integration-audit`)
- [x] Konfigurasi Tailwind CSS v3 pada proyek React Vite.
- [x] Konfigurasi `components.json` dan komponen shadcn/ui inti (`button`, `card`, `tabs`, `slider`, `badge`, `progress`, `dialog`, `table`, `input`, `label`, `separator`) di `src/components/ui/`.
- [x] Pasang pustaka pendukung UI:
  `lucide-react`, `recharts`, `clsx`, `tailwind-merge`, `axios`, `sonner`, **`@xyflow/react`**.
- [x] Susun layout workstation medis (4 tab di `App.tsx`, `CompressionMeter.tsx`, `McvtHeaderInspector.tsx` dengan `sha256_hash` aktual).
- [x] Integrasi penuh ke 9 endpoint REST API backend asli (Tab 1 *Encode & Download*, Tab 2 *Extract & Restore*, Tab 3 *Forensic & Quality Lab* dengan Chi-Square/histogram/diff/DWT asli, dan Tab 4 *Audit Ledger* `GET /api/v1/audit/logs` dengan filter & paginasi).
- [x] Diagram interaktif alur pipeline 5 tahap berbasis `@xyflow/react` (`PipelineFlowVisualizer.tsx`), perbaikan *Dark Mode* WCAG AA (termasuk tooltip `Recharts`), pencegahan kebocoran `URL.createObjectURL` + `AbortController`, dan *lazy code-splitting* (`React.lazy` + `Suspense`).

---

#### FASE 8: Comprehensive Verification & Test Suite ✅ SELESAI (140/140 PASS)
- [x] Uji coba otomatis via `pytest` mencakup:
  - [x] 100% test pass pada kompresi-dekompresi LZ77 dan Huffman (`tests/test_compression.py` — **140/140 test total lulus di Python 3.12.6** bersama core Fase 3–5, 86 test API/DB/E2E Fase 6 termasuk hardening `LOW-03`, dan 4 test benchmark multi-modalitas Fase 8 di `tests/test_quality_benchmarks.py`).
  - [x] Uji kekebalan enkripsi AES-GCM terhadap salah kunci, tampering, tipe non-bytes, dan `peek_frame_header` (`tests/test_security.py`).
  - [x] Uji round-trip embedding dan ekstraksi pada citra rontgen resolusi $512 \times 512$, $1024 \times 1024$, $2048 \times 2048$, dimensi ganjil $513 \times 511$, warna RGB/BGR, dan tepi jenuh `0/255` (`tests/test_steganography.py`).
  - [x] Verifikasi bahwa Bit Error Rate (**BER = 0.00%**) dan checksum SHA-256 cocok 100% pada alur penuh Fase 2 → Fase 3 → Fase 4 → PNG → balik.
  - [x] Verifikasi bahwa skor uji terukur **PSNR = 62.13–63.51 dB** ($> 40\text{ dB}$) dan **SSIM = 0.999410–0.999580** ($> 0.990$) di seluruh 3 modalitas (`Chest X-Ray`, `Brain MRI`, `Dental X-Ray`).
  - [x] Uji metrik forensik Chi-Square, kurva progresif inkremental, *Amplified Difference Map*, citra identik JSON-safe, validasi `NaN`/`Inf`/`bool`, multi-resolusi `512/1024` + ganjil `513×511`, dan deteksi anomali LSB replacement (`tests/test_metrics.py` — Fase 5).
  - [x] Uji integrasi REST API backend, SQLite WAL, RFC 7807, zero-tempfile multipart, keamanan artefak, & E2E backend (`test_api_foundation.py`, `test_api_schemas_and_uploads.py`, `test_audit_db.py`, `test_audit_api.py`, `test_pipeline_services.py`, `test_encode_api.py`, `test_extract_api.py`, `test_forensics_api.py`, `test_e2e_integration.py`).
  - [x] Laporan QA & benchmark komprehensif ([`docs/PHASE8_QA_REPORT.md`](PHASE8_QA_REPORT.md)) + verifikasi `oxlint` 0 error & `vite build` bebas peringatan chunk.

---

#### FASE 9: Academic Presentation Package ✅ SELESAI
- [x] Dataset sampel 3 modalitas radiologi sintetis (`chest_xray_512.png`, `brain_mri_512.png`, `dental_xray_512.png`), 3 payload EHR (`sample_ehr_01.json`, `sample_ehr_02_neurology.json`, `sample_ehr_03_multivisit.json`), serta berkas cadangan demo terverifikasi (`demo_backup/chest_xray_stego_demo.png`).
- [x] Skrip panduan live demonstrasi 10 menit & bank Q&A 5 anggota ([`docs/DEMO_SCRIPT.md`](DEMO_SCRIPT.md)).
- [x] Blueprint outline 12 slide presentasi akhir sesuai rubrik RTM 100 poin ([`docs/PRESENTATION_OUTLINE.md`](PRESENTATION_OUTLINE.md)).

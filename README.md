# MedCrypt-Vault 🏥🔒
### Medical Electronic Health Record Compression & Frequency-Domain Steganography Platform

> **Proyek Tugas Akhir Mata Kuliah:** Teknik Kompresi dan Penyamaran Data (TK-PD) — Kelas 7A  
> **Institusi:** Program Studi Teknik Informatika, Fakultas Teknologi Industri dan Informatika (FTII), Universitas Muhammadiyah Prof. DR. HAMKA (UHAMKA)  
> **Dosen Pengampu:** Ir. Dimas Febriawan, S.Kom., M.T.I.  
> **Batas Pengumpulan (RTM Kelas 7A):** **16 Januari 2027**  
> **Target Capaian:** Nilai Sempurna (100 Poin) sesuai Rubrik RTM  
> **Terakhir Diperbarui:** 1 Januari 2027 (Branch `feat/ui-antislop-redesign` — panduan pemula, skill `anti-slop`, & redesain UI klinis di atas `main` `35407f7`)

> **Baru membuka repo ini & bingung aplikasinya buat apa?**  
> Baca **[Panduan Singkat (Bahasa Sederhana)](docs/PANDUAN_SINGKAT.md)** — berisi analogi kurir rahasia rumah sakit, perbandingan dengan aplikasi e-commerce, fungsi 4 tab aplikasi, serta rangkuman 1 paragraf siap jawab dosen.

---

## 📌 Ringkasan Eksekutif Proyek

**MedCrypt-Vault** adalah sistem workstation rekam medis dan radiologi aman yang dirancang untuk fasilitas kesehatan modern. Platform ini mengintegrasikan dua pilar utama mata kuliah secara harmonis:
1. **Pilar Kompresi Data (Modul 1, 2, 3, 4, 5, 6):**
   - Algoritma hibrida **LZ77 (Sliding Window Dictionary Transform)** + **Canonical Huffman Coding**, memangkas ukuran riwayat medis pasien (single encounter **~29%**, multi-visit bundle **>80%**).
   - Evaluasi batas teoritis entropi via **Shannon Entropy**.
2. **Pilar Penyamaran Data (Modul 9 & Tugas Presentasi):**
   - **Steganografi 2D Discrete Wavelet Transform (2D-DWT)** pada domain frekuensi sub-band $LH$ dan $HL$.
   - Menyembunyikan seluruh berkas rekam medis terenkripsi (**AES-256-GCM**) langsung di dalam citra rontgen medis (Chest X-Ray / Brain MRI / Dental).
3. **Kualitas Klinis & Forensik:**
   - Rekonstruksi citra stego ditargetkan mencapai **PSNR > 40 dB** dan **SSIM > 0.990** (bebas distorsi kasat mata, anatomi organ vital pada sub-band $LL$ 100% terlindungi).
   - Lolos dari audit uji steganalisis statistik **Chi-Square ($\chi^2$, $p > 0.05$)**.
4. **Antarmuka Medis Berstandar Industri:**
   - Dibangun menggunakan **React 18 + Vite + TypeScript + Tailwind CSS** dan pustaka komponen berstandar profesional **[shadcn/ui](https://ui.shadcn.com/)** (Radix UI primitives).

---

## 1. 📊 Sudah Sejauh Mana Project Ini?

Per **1 Januari 2027**, progres proyek berada di sekitar **90% selesai** (**Fase 1–7 tuntas di branch `feat/ui-integration-audit`**, seluruh Tab 1–4 terintegrasi penuh ke 9 endpoint asli dan dilengkapi diagram interaktif `@xyflow/react`).

### ✅ Yang Sudah Selesai & Berfungsi:
- **Dokumentasi & Perencanaan Lengkap:** 9 dokumen spesifikasi arsitektur di [`docs/`](docs/) (`PRD`, `TRD`, `APP_FLOW`, `IMPLEMENTATION_PLAN`, `TESTING`, `SECURITY`, `CODE_STYLE`, `DATABASE`, `API`), katalog panduan rekayasa lengkap di [`skills/README.md`](skills/README.md), serta auto-discovery skills untuk AI IDE di [`.agents/skills/`](.agents/skills/).
- **Fase 1 — Scaffolding & Data Sampel:**
  - Struktur monorepo `medcrypt-vault/backend/` dan `medcrypt-vault/frontend/`.
  - Peluncur terpadu [`medcrypt-vault/run_system.py`](medcrypt-vault/run_system.py).
  - Hirarki *custom exceptions* di [`backend/core/exceptions.py`](medcrypt-vault/backend/core/exceptions.py).
  - Sampel rekam medis [`sample_ehr_01.json`](medcrypt-vault/backend/sample_data/patient_records/sample_ehr_01.json) dan citra rontgen sintetis [`chest_xray_512.png`](medcrypt-vault/backend/sample_data/medical_images/chest_xray_512.png).
- **Fase 2 — Core Compression Engine (Pure Python):**
  - [`entropy.py`](medcrypt-vault/backend/core/compression/entropy.py) — Kalkulasi *Shannon Entropy* teks & citra 2D, rasio kompresi, dan *space saving*.
  - [`lz77.py`](medcrypt-vault/backend/core/compression/lz77.py) — *Sliding Window* 32 KB dengan optimasi *Hash-Chaining* 3-gram.
  - [`huffman.py`](medcrypt-vault/backend/core/compression/huffman.py) — *Canonical Huffman Coding* (Min-Heap, verifikasi *prefix property*, *bit-packer/unpacker*).
  - [`pipeline.py`](medcrypt-vault/backend/core/compression/pipeline.py) — *Adaptive Hybrid Pipeline* (`0x01` LZ77+Huffman, `0x02` Pure Huffman, `0x03` Pure LZ77, `0x00` Raw).
- **Fase 3 — Cryptographic & Binary Framing Engine (Teraudit & Diperketat di `aa9cf84`):**
  - [`cipher.py`](medcrypt-vault/backend/core/security/cipher.py) — Enkripsi **AES-256-GCM AEAD**, derivasi kunci **PBKDF2-HMAC-SHA256** (`600.000` iterasi, salt 16 B, nonce 12 B, tag 16 B), `zeroize_buffer()`, validasi tipe `ciphertext` (`TypeError`), dan penanganan eksepsi sempit `except InvalidTag` → *fail-closed* `AuthenticationFailedError`.
  - [`framing.py`](medcrypt-vault/backend/core/security/framing.py) — Pembentukan & validasi **Header Biner 90-byte (`MCVT`)** + **74-byte AAD** + validasi input non-kosong + helper `peek_frame_header()` untuk ekstraksi 2-tahap + verifikasi integritas lapis ke-2 **SHA-256**.
- **Fase 4 — Medical Steganography Engine (2D Haar DWT QIM — Branch `feat/stego`):**
  - [`dwt.py`](medcrypt-vault/backend/core/steganography/dwt.py) — Transformasi **1-level 2D Haar DWT / IDWT** (Grayscale 2D & citra warna 3-channel via kanal luminansi `Y` pada `YCrCb`), pembatasan blok `2×2` utuh (`floor(H/2) × floor(W/2)`) untuk dimensi ganjil agar bebas *edge-padding aliasing*, kalkulasi kapasitas `LH + HL`, dan helper bit/byte vektorisasi.
  - [`embedder.py`](medcrypt-vault/backend/core/steganography/embedder.py) — **Parity-Preserving Nearest-Lattice Integer QIM** (`delta = 4.0` default, rentang `[2.0, 6.0]`) dengan rekonsiliasi paritas `HH` mod-4 dan *fallback* vektorisasi untuk batas jenuh `0/255` & pembulatan `YCrCb↔BGR`. Sub-band `LL` **100% utuh** (`ll_unchanged = True`).
  - [`extractor.py`](medcrypt-vault/backend/core/steganography/extractor.py) — Ekstraksi dua tahap terintegrasi dengan `peek_frame_header()` lalu `unpack_frame(strict_length=True)`.
  - **Hasil Uji Terukur (`chest_xray_512.png` + `sample_ehr_01.json`, `delta = 4.0`):** `raw = 1.693 B` → `compressed = 1.201 B` → `frame = 1.291 B` (`10.328 / 131.072 bit`, utilisasi `7,88%`), **MSE = `0.039207`**, **PSNR = `62.20 dB`** (target `>= 40 dB`), **SSIM = `0.999405`** (target `>= 0.990`), **BER = `0.00%`**, `ll_unchanged = True`.
  - **Multi-Resolusi & Sapuan Parameter:** `512×512` (`62.18 dB`), `1024×1024` (`68.24 dB`), `2048×2048` (`74.25 dB`), ganjil `513×511` (`62.18 dB`), warna `512×512×3` (`51.66 dB`, `SSIM = 0.995295`), tepi jenuh `0/255` (`65.67 dB`), serta `delta = 2.0..6.0` (`64.37–65.61 dB`) seluruhnya **`BER = 0.00%`** dan `ll_unchanged = True`.
- **Fase 5 — Forensic & Quality Analytics Engine (Diperketat di `feat/forensics-audit`):**
  - [`quality.py`](medcrypt-vault/backend/core/metrics/quality.py) — Kalkulasi tervektorisasi **MSE**, **PSNR** (target $\ge 40.0$ dB), **SSIM** (jendela Gaussian $11 \times 11$, $\sigma = 1.5$, target $\ge 0.990$), **BER** (`bytes` & bit array, target $0.00\%$), serta `evaluate_image_quality()` terpadu dengan *Shannon Entropy* & verdict klinis.
  - [`steganalysis.py`](medcrypt-vault/backend/core/metrics/steganalysis.py) — Uji statistik **Chi-Square ($\chi^2$)** pada *Pairs of Values (PoVs)* dengan derajat kebebasan & $p\text{-value}$ ($p > 0.05$ untuk citra alami/DWT, mendeteksi anomali LSB replacement), kurva progresif $\chi^2$ inkremental $O(N)$, histogram 256-bin, *Amplified Difference Map* ($|I - I'| \times 20$), visualisasi grid 2×2 sub-band DWT, dan orkestrator `run_forensic_comparison()`.
  - **Hasil Uji Terukur (`chest_xray_512.png` + `sample_ehr_01.json`, `delta = 4.0`):** `PSNR = 61.98 dB`, `SSIM = 0.999386`, `BER = 0.00%`, `Chi-Square stego = 1377.02 (df = 118, p = 1.0 > 0.05, LOLOS)`, `max_abs_diff = 1` (`4.12%` piksel berubah).
- **Fase 6 — Backend Service, REST API (FastAPI), & SQLite WAL (Diaudit & Diperketat di `feat/api-audit`):**
  - **9 Endpoint Aktif:** `GET /health`, `GET /api/v1/system/health`, `POST /api/v1/compress` (hardening `LOW-03`: 1 MiB, `extra="forbid"`, `Cache-Control: no-store`, `nosniff`), `POST /api/v1/pipeline/encode`, `POST /api/v1/pipeline/extract`, `GET /api/v1/download/{file_id}`, `POST /api/v1/forensics/compare`, `GET /api/v1/forensics/{file_id}`, dan `GET /api/v1/audit/logs` (paginasi + filter).
  - **Keamanan & Infrastruktur:** Skema Pydantic v2 (`SecretStr`, `extra="forbid"`), *zero-tempfile streaming multipart parser* di RAM (`zeroize_buffer`), pre-parsing ASGI body guard 32 MiB, pemetaan error **RFC 7807**, validasi magic bytes + anti-decompression-bomb (`25 MP`, thread-safe), `ArtifactStore` terisolasi (regex, anti-traversal, anti-symlink, TTL `410 Gone`), CORS eksplisit, dan **SQLite WAL Zero-Plaintext** (`audit_logs` & `doctor_sessions`).
  - **Dokumentasi Handover:** [`PHASE6_API_HANDOVER.md`](docs/PHASE6_API_HANDOVER.md), [`PHASE6_SECURITY_REVIEW.md`](docs/PHASE6_SECURITY_REVIEW.md), dan [`PHASE6_BENCHMARK_REPORT.md`](docs/PHASE6_BENCHMARK_REPORT.md).
- **Unit & Integration Test Suite:** **136/136 PASS di Python 3.12.6** (unit core Fase 2–5, integrasi API, keamanan upload/SQLite, & E2E backend; frontend `npm run build` juga exit code `0`).
- **UI/UX Frontend — Fase 7 Lengkap (`React + Vite + Tailwind CSS + shadcn/ui + @xyflow/react`):**
  - **Tab 1–4 Terintegrasi Penuh ke 9 Endpoint Asli:** Tab 1 (*Secure & Embed* → `/pipeline/encode` & `/download/{file_id}`), Tab 2 (*Extract & Restore* → `/pipeline/extract`), Tab 3 (*Forensic & Quality Lab* → `/forensics/compare`, `/forensics/{file_id}`, kurva Chi-Square & histogram 256-bin `Recharts`), dan Tab 4 (*Audit Ledger* → `/audit/logs` dengan filter `operation_type`/`status`, paginasi, & badge *Zero-Plaintext Verified*).
  - **Diagram Interaktif `@xyflow/react` (`PipelineFlowVisualizer.tsx`):** Visualisasi 5 tahap pipeline *collapsible* dengan node kustom terhubung ke state live Tab 1 (ukuran byte, rasio kompresi, `Δ`, `LL`, `PSNR`, `SSIM`, `SHA-256`, status `χ²`), lengkap dengan `Background`, `Controls`, `MiniMap`, `Panel`, dan `fitView`.
  - **Hardening Audit Fase 7:** Perbaikan *Dark Mode* WCAG AA di seluruh panel/tabel/tooltip `Recharts`, `sha256_hash` aktual di `McvtHeaderInspector`, perbaikan potensi kebocoran `URL.createObjectURL` + `AbortController`, dan *lazy code-splitting* (`React.lazy` + `Suspense`) untuk komponen berat (`ForensicLabTab`, `AuditLedgerTab`, `PipelineFlowVisualizer`).

---

## 2. 🚧 Apa Saja yang Perlu Diselesaikan? (Sisa 2 Fase: Fase 8–9)

Berikut fase tersisa menuju penyelesaian akhir proyek:

| Fase | Modul / Bagian yang Belum Selesai | Target Teknis & Kriteria Selesai |
| :---: | :--- | :--- |
| **Fase 8** | Full-Stack E2E QA & Final Hardening (`medcrypt-vault/backend/tests/`) | Verifikasi E2E bersama UI live Fase 7 di browser & kesiapan CI/advisory (`136/136 pytest PASS` sudah mencakup unit, API integration, & E2E backend; frontend `npm run lint` & `npm run build` PASS). |
| **Fase 9** | Paket Presentasi & Demo Live | Dataset uji radiologi (Chest X-Ray, Brain MRI, Dental X-Ray), skrip demonstrasi langsung di depan dosen, serta slide/laporan akhir pendukung. |

---

## 3. ⚡ Apa Saja Hal yang Perlu Segera Dilakukan?

Dengan sisa waktu **15 hari menuju deadline 16 Januari 2027**, berikut langkah prioritas tim:

1. **Review & Merge PR Fase 7 (`feat/ui-integration-audit`) ke `main`:**
   - Review hasil integrasi Fase 7 (`7636d9d`) beserta kelengkapan Tab 4 *Audit Ledger*, diagram `@xyflow/react`, *Dark Mode*, & *lazy-loading* di `feat/ui-integration-audit`, lalu merge ke `main` dan minta seluruh anggota menjalankan `git pull origin main`.
2. **Uji Demo Full-Stack End-to-End (Fase 8):**
   - Jalankan `python medcrypt-vault/run_system.py` dan uji langsung di browser: **encode → unduh PNG → upload ulang PNG → extract → data pasien pulih 100% (`BER = 0.00%`) → audit forensik & cek entri di Tab 4 Audit Ledger**.
3. **Paket Presentasi & Demo Live (Fase 9):**
   - Siapkan dataset uji radiologi (Chest X-Ray, Brain MRI, Dental X-Ray), skrip demonstrasi langsung, serta slide/laporan akhir. Kriteria nilai maksimal **100** pada RTM Kelas 7A mewajibkan aplikasi: **orisinal, bermanfaat, berfungsi dengan baik, dan dapat dipresentasikan/didemonstrasikan**.

### Cara Menjalankan Proyek di Komputer Lokal
```bash
git clone https://github.com/Firdaus-Firmansyah/MedCrypt-Vault.git
cd MedCrypt-Vault/medcrypt-vault

# Instal dependensi (sekali di awal)
pip install -r backend/requirements.txt
cd frontend && npm install && cd ..

# Jalankan Backend (port 8000) & Frontend (port 5173) sekaligus
python run_system.py
```
- **Frontend PACS UI:** `http://127.0.0.1:5173`
- **Backend API & Swagger Docs:** `http://127.0.0.1:8000/docs`
- **Menjalankan Unit Test Backend:** `cd medcrypt-vault/backend && python -m pytest tests -v`

---

## 4. 👥 Berapa Anggota yang Mengerjakan Project Ini?

Berdasarkan kesepakatan internal kelompok, proyek ini dikerjakan oleh **5 anggota**, dengan pembagian **Fase 3–7 masing-masing 1 anggota** serta **Fase 8–9 dikerjakan bersama**. *(Catatan administratif: dokumen resmi **RTM TK-PD** `2026 RTM TKPD v.1.0.docx.pdf` hal. 3 mencantumkan ketentuan formal maksimal 4 orang per kelompok Proyek Tugas Akhir — tim dapat mengonfirmasi kembali ke dosen pengampu bila diperlukan.)*

*(Fase 1 & Fase 2 telah diselesaikan lebih awal sebagai fondasi bersama sebelum pembagian paralel Fase 3–7.)*

---

## 5. 🧩 Pembagian Kerjaan Masing-Masing Anggota (5 Orang)

| Anggota | Peran & Fokus | Folder / File Tanggung Jawab | Status & Pekerjaan Tersisa |
| :--- | :--- | :--- | :--- |
| **Anggota 1** | **Spesialis Kriptografi & Binary Framing (Fase 3)** | `medcrypt-vault/backend/core/security/` (`cipher.py`, `framing.py`) & `tests/test_security.py` | ✅ **Selesai (`59065dc`, diperketat di `aa9cf84`).** Sisa: ikut QA & presentasi (Fase 8–9). |
| **Anggota 2 (Firdaus)** | **Spesialis Steganografi Domain Frekuensi 2D-DWT (Fase 4)** | `medcrypt-vault/backend/core/steganography/` (`dwt.py`, `embedder.py`, `extractor.py`) & `tests/test_steganography.py` | ✅ **Selesai (merged ke `main` `04fe771`).** Parity-preserving integer Haar QIM, `BER = 0.00%`, `PSNR = 62.20 dB`, `LL` utuh. Sisa: Fase 8–9. |
| **Anggota 3** | **Spesialis Evaluasi Forensik & Metrik Kualitas (Fase 5)** | `medcrypt-vault/backend/core/metrics/` (`quality.py`, `steganalysis.py`) & `tests/test_metrics.py` | ✅ **Selesai (merged ke `main` `b9a1460`).** MSE, PSNR, SSIM ($11\times 11$ Gaussian), BER, uji statistik Chi-Square ($\chi^2$, $p > 0.05$), kurva progresif inkremental $O(N)$, & *Amplified Difference Map* ($\times 20$). |
| **Anggota 4** | **Spesialis Backend REST API & SQLite WAL (Fase 6)** | `medcrypt-vault/backend/api/` (`routes/`, `schemas/`, `services/`, SQLite `audit_logs`) & `main.py` | ✅ **Selesai (merged ke `main` `6979507`).** 9 endpoint FastAPI, RFC 7807, streaming multipart zero-tempfile, SQLite WAL Zero-Plaintext, & **136/136 pytest PASS di Python 3.12.6**. |
| **Anggota 5** | **Spesialis Integrasi Frontend PACS UI/UX (Fase 7)** | `medcrypt-vault/frontend/src/` (React, Tailwind CSS, `shadcn/ui`, `Recharts`, `@xyflow/react`) | ✅ **Selesai (`7636d9d`, diaudit & dilengkapi di `feat/ui-integration-audit`).** Tab 1–4 terintegrasi penuh (termasuk Audit Ledger), diagram `@xyflow/react`, *Dark Mode* WCAG AA, & *lazy-loading*. |
| **Seluruh Tim (5 Orang)** | **QA End-to-End & Presentasi Akhir (Fase 8 & 9)** | `tests/`, `sample_data/`, slide & skrip demo live | ⏳ **Dikerjakan bersama** setelah Fase 5–7 selesai menuju deadline **16 Januari 2027**. |

---

## 🛠️ Tech Stack Arsitektur

- **Backend / Core Engine:**
  - Bahasa: Python 3.12 (Algoritma murni / *Pure Python* tanpa library instan *blackbox*)
  - Komputasi & Sinyal: `numpy` (vektorisasi matriks), `PyWavelets` (dekomposisi Haar 2D-DWT), `opencv-python-headless`, `scipy`, `scikit-image`
  - Keamanan: `cryptography` (AES-256-GCM, PBKDF2 with HMAC-SHA-256, 600.000 iterasi)
  - Web API: `fastapi` & `uvicorn` (skema Pydantic v2, RESTful, OpenAPI doc)
- **Frontend / Medical Workstation UI:**
  - Framework: `React 18` + `TypeScript` + `Vite`
  - Design System: `Tailwind CSS` + **`shadcn/ui`** (Tabs, Cards, Sliders, Badges, Progress, Dialogs, Tables)
  - Visualisasi & Ikonografi: `Recharts` (grafik Chi-Square & histogram interaktif), `lucide-react`, `axios`

---

## 📚 Dokumentasi Spesifikasi Arsitektur Lengkap

Seluruh dokumen rekayasa perangkat lunak telah disusun di dalam folder [`docs/`](docs/):

| Dokumen | Deskripsi & Isi Utama |
| :--- | :--- |
| 💡 **[PANDUAN_SINGKAT.md](docs/PANDUAN_SINGKAT.md)** | **Panduan Cepat (Bahasa Sederhana):** Analogi kurir rahasia rumah sakit, perbandingan dengan e-commerce, peran 4 tab aplikasi, dan ringkasan presentasi. |
| 📄 **[PRD.md](docs/PRD.md)** | **Product Requirements Document:** Visi produk, profil pengguna, 5 fitur inti berstandar shadcn/ui, matriks pemenuhan nilai 100 rubrik RTM. |
| 📄 **[TRD.md](docs/TRD.md)** | **Technical Requirements Document:** Arsitektur teknis C4, rumus matematis (Entropi, LZ77, Canonical Huffman, Haar 2D-DWT, QIM, MSE, PSNR, SSIM, Chi-Square), dan spesifikasi frame biner 90-byte. |
| 🔀 **[APP_FLOW.md](docs/APP_FLOW.md)** | **Application Flow & User Journey:** Alur navigasi antarmuka, diagram state transition, wireframe layar pengirim, penerima, dan laboratorium forensik dengan pemetaan komponen shadcn/ui. |
| 🛠️ **[IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md)** | **Implementation Plan:** Checklist dan peta jalan pengerjaan 9 fase terstruktur (telah disinkronkan dengan status Fase 1–2). |
| 🧪 **[TESTING.md](docs/TESTING.md)** | **Test Strategy & QA:** Matriks kasus uji unit testing, integrasi end-to-end, ambang batas kualitas (PSNR $\ge 40$ dB, SSIM $\ge 0.990$, BER = 0.00%), dan uji ketahanan forensik Chi-Square. |
| 🔐 **[SECURITY.md](docs/SECURITY.md)** | **Security & Cryptography:** Model ancaman STRIDE, spesifikasi AES-256-GCM AEAD, KDF PBKDF2 (600k iterasi), kepatuhan Prinsip Kerckhoffs, UU PDP No. 27/2022, dan HIPAA. |
| 💻 **[CODE_STYLE.md](docs/CODE_STYLE.md)** | **Code Style Guidelines:** Standar PEP 8, Type Hints, Clean Architecture, hirarki custom exception, aturan vektorisasi NumPy, serta pedoman React 18, TypeScript & shadcn/ui. |
| 🗄️ **[DATABASE.md](docs/DATABASE.md)** | **Database Architecture:** Konsep Zero-Plaintext storage, skema SQLite WAL mode untuk tabel `audit_logs` dan `doctor_sessions`. |
| 🔗 **[API.md](docs/API.md)** | **API Contracts & Endpoints:** Spesifikasi RESTful FastAPI (`/pipeline/encode`, `/pipeline/extract`, `/forensics/compare`, `/audit/logs`), skema request/response Pydantic v2, dan error RFC 7807. |
| 🤝 **[PHASE6_API_HANDOVER.md](docs/PHASE6_API_HANDOVER.md)** | **Panduan Handover Fase 6 → Fase 7:** Kontrak lengkap 9 endpoint, contoh JSON, kode error, dan setup lokal bagi integrasi frontend. |
| 🛡️ **[PHASE6_SECURITY_REVIEW.md](docs/PHASE6_SECURITY_REVIEW.md)** | **Laporan Audit Keamanan Fase 6:** Ringkasan temuan berdasarkan severity, kontrol aktif, status perbaikan (`MEDIUM-01`, `LOW-03`), dan verifikasi Python 3.12.6. |
| 📊 **[PHASE6_BENCHMARK_REPORT.md](docs/PHASE6_BENCHMARK_REPORT.md)** | **Laporan Benchmark Fase 6:** Pengukuran latensi dan performa pipeline API backend. |

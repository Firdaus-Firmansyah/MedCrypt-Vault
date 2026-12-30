# MedCrypt-Vault 🏥🔒
### Medical Electronic Health Record Compression & Frequency-Domain Steganography Platform

> **Proyek Tugas Akhir Mata Kuliah:** Teknik Kompresi dan Penyamaran Data (TK-PD) — Kelas 7A  
> **Institusi:** Program Studi Teknik Informatika, Fakultas Teknologi Industri dan Informatika (FTII), Universitas Muhammadiyah Prof. DR. HAMKA (UHAMKA)  
> **Dosen Pengampu:** Ir. Dimas Febriawan, S.Kom., M.T.I.  
> **Batas Pengumpulan (RTM Kelas 7A):** **16 Januari 2027**  
> **Target Capaian:** Nilai Sempurna (100 Poin) sesuai Rubrik RTM  
> **Terakhir Diperbarui:** 30 Desember 2026 (Commit terakhir kode: `27bbadb`)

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

Per **31 Desember 2026**, progres proyek berada di sekitar **45%–50% selesai** (**Fase 1, Fase 2, dan Fase 3 tuntas**, serta UI/UX *Clinical Light & Radiology Dark Mode* sudah diperbarui).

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
- **Fase 3 — Cryptographic & Binary Framing Engine:**
  - [`cipher.py`](medcrypt-vault/backend/core/security/cipher.py) — Enkripsi **AES-256-GCM AEAD**, derivasi kunci **PBKDF2-HMAC-SHA256** (`600.000` iterasi, salt 16 B, nonce 12 B, tag 16 B), `zeroize_buffer()`, dan *fail-closed* `AuthenticationFailedError`.
  - [`framing.py`](medcrypt-vault/backend/core/security/framing.py) — Pembentukan & validasi **Header Biner 90-byte (`MCVT`)** + **74-byte AAD** + verifikasi integritas lapis ke-2 **SHA-256**.
  - **Unit Test:** **27/27 PASS** pada `test_scaffolding.py`, `test_compression.py`, & `test_security.py` (`BER = 0.00%`).
- **UI/UX Frontend (`React 18 + Vite + Tailwind CSS + shadcn/ui`):**
  - Tampilan *Medical PACS Workstation* modern (Clinical Light & Radiology Dark toggle), Hero editorial + strip alur `01–04`, viewer X-ray dengan mini toolbar (`Contrast`, `2D-DWT Overlay`, `Zoom`), *Live Capacity Usage Bar*, *Animated 4-Step Pipeline Stepper*, dan *MCVT 90-Byte Header Inspector*.
  - **Catatan penting:** Saat ini di [`main.py`](medcrypt-vault/backend/main.py) baru endpoint `/health` dan `/api/v1/compress` yang nyata. **Tab 2 (*Extract*) dan Tab 3 (*Forensic Lab*) masih berupa simulasi/mock** dan menunggu backend Fase 4–6 selesai.

---

## 2. 🚧 Apa Saja yang Perlu Diselesaikan? (Sisa 6 Fase: Fase 4–9)

Folder berikut sudah disiapkan namun isinya **masih kosong** (hanya `__init__.py`) dan harus segera dibangun:

| Fase | Modul / Bagian yang Belum Selesai | Target Teknis & Kriteria Selesai |
| :---: | :--- | :--- |
| **Fase 4** | `medcrypt-vault/backend/core/steganography/` (`dwt.py`, `embedder.py`, `extractor.py`) | Transformasi **2D Haar DWT / IDWT**, proteksi mutlak sub-band `LL`, *capacity pre-check*, serta penyisipan & ekstraksi bit via **QIM** ($\Delta \in [2, 6]$) pada sub-band `LH` & `HL`. |
| **Fase 5** | `medcrypt-vault/backend/core/metrics/` (`quality.py`, `steganalysis.py`) | Kalkulasi nyata **MSE**, **PSNR** ($\ge 40$ dB), **SSIM** ($\ge 0.990$), **BER** ($0.00\%$), uji statistik **Chi-Square ($\chi^2$, $p > 0.05$)**, dan *Amplified Difference Map* ($|I - I'| \times 20$). |
| **Fase 6** | `medcrypt-vault/backend/api/` (`routes/`, `schemas/`, `services/`) + SQLite `audit_logs` | Endpoint nyata FastAPI: `POST /api/v1/pipeline/encode`, `POST /api/v1/pipeline/extract`, `POST /api/v1/forensics/compare`, `GET /api/v1/audit/logs`, serta skema Pydantic v2 & error RFC 7807. |
| **Fase 7** | Integrasi penuh `medcrypt-vault/frontend/src/` ke API asli | Ganti seluruh data *mock* di Tab 1, 2, dan 3 dengan *upload* file X-Ray asli, unduh PNG stego asli, ekstraksi nyata dengan autentikasi passphrase, serta grafik forensik/histogram dari hasil perhitungan asli. |
| **Fase 8** | End-to-End QA & Test Suite (`medcrypt-vault/backend/tests/`) | Pytest untuk security, steganografi, metrics, dan integrasi penuh (uji resolusi `512×512`, `1024×1024`, `2048×2048`, uji password salah, dan uji citra rusak/termodifikasi). |
| **Fase 9** | Paket Presentasi & Demo Live | Dataset uji radiologi (Chest X-Ray, Brain MRI, Dental X-Ray), skrip demonstrasi langsung di depan dosen, serta slide/laporan akhir pendukung. |

---

## 3. ⚡ Apa Saja Hal yang Perlu Segera Dilakukan?

Dengan sisa waktu **17 hari menuju deadline 16 Januari 2027**, berikut langkah prioritas tim:

1. **Sinkronisasi Repositori & Branching:**
   - Semua anggota melakukan `git clone` / `git pull` dari branch `main`.
   - Kerjakan fitur di branch masing-masing agar tidak terjadi konflik: `feat/security`, `feat/stego`, `feat/forensics`, `feat/api-ui`, lalu buat *Pull Request* ke `main`.
2. **Eksekusi Paralel Fase 3, 4, dan 5 (Prioritas Tertinggi):**
   - Karena `core/security/`, `core/steganography/`, dan `core/metrics/` terpisah satu sama lain, ketiga modul ini **bisa dikerjakan bersamaan** tanpa saling menunggu.
3. **Integrasi Backend API & Frontend (Fase 6–7):**
   - Segera sambungkan ketiga modul `core/` ke FastAPI dan hubungkan seluruh tombol *upload/download/extract/forensics* di React `App.tsx`.
4. **Uji Demo End-to-End & Kesiapan Penilaian (Fase 8–9):**
   - Pastikan alur **encode → unduh PNG → upload ulang PNG → extract → data pasien pulih 100% (`BER = 0.00%`)** berjalan mulus di satu komputer demo.
   - Kriteria nilai maksimal **100** pada RTM Kelas 7A mewajibkan aplikasi: **orisinal, bermanfaat, berfungsi dengan baik, dan dapat dipresentasikan/didemonstrasikan**.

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

Berdasarkan dokumen resmi **RTM TK-PD** (`2026 RTM TKPD v.1.0.docx.pdf`, hal. 3):
- **Proyek Tugas Akhir (Kelas 7A):** dikerjakan secara berkelompok dengan **maksimal 4 orang** per kelompok.
- *(Catatan: batas maksimal 2 orang hanya berlaku untuk Tugas Presentasi Materi mingguan, bukan Proyek Tugas Akhir.)*

---

## 5. 🧩 Pembagian Kerjaan Masing-Masing Anggota (4 Orang)

| Anggota | Peran & Fokus | Folder / File Tanggung Jawab | Status & Pekerjaan Tersisa |
| :--- | :--- | :--- | :--- |
| **Anggota 1** | **Spesialis Kompresi Teks & Entropi** | `medcrypt-vault/backend/core/compression/` (`entropy.py`, `lz77.py`, `huffman.py`, `pipeline.py`) & `tests/test_compression.py` | ✅ **Core selesai (Fase 2).** Sisa: bantu QA integrasi akhir (Fase 8) dan siapkan penjelasan matematis Modul 1, 2, 4, 6 saat demo/tanya jawab. |
| **Anggota 2** | **Spesialis Steganografi Domain Frekuensi** | `medcrypt-vault/backend/core/steganography/` (`dwt.py`, `embedder.py`, `extractor.py`) & `tests/test_steganography.py` | ⏳ **Belum dikerjakan (Fase 4).** Bangun 2D Haar DWT/IDWT, proteksi sub-band `LL`, penyisipan/ekstraksi QIM di `LH`+`HL`, dan *capacity pre-check*. |
| **Anggota 3** | **Spesialis Kriptografi & Evaluasi Forensik** | `medcrypt-vault/backend/core/security/` (`cipher.py`, `framing.py`) + `medcrypt-vault/backend/core/metrics/` (`quality.py`, `steganalysis.py`) + test-nya | ⏳ **Belum dikerjakan (Fase 3 & Fase 5).** Bangun AES-256-GCM + PBKDF2 + Header 90-byte `MCVT`, serta kalkulasi MSE, PSNR, SSIM, BER, Chi-Square ($\chi^2$), dan *Diff Map*. |
| **Anggota 4** | **Spesialis API, Frontend UI/UX & Dokumentasi** | `medcrypt-vault/backend/api/` (`routes`, `schemas`, `services`, SQLite `audit_logs`) + `medcrypt-vault/frontend/src/` + slide & skrip demo | 🟡 **Shell UI preview sudah siap.** Sisa (**Fase 6, 7, 9**): bangun endpoint FastAPI lengkap, sambungkan *upload/download/extract*/grafik asli di UI shadcn/ui, dan siapkan paket demo akhir. |

> **Catatan:** Jika jumlah anggota aktual kurang dari 4 orang, beban **Fase 3 & 5** dapat digabungkan dengan Anggota 1 (karena Fase 2 sudah tuntas), sementara Anggota 2 fokus di **Fase 4** dan Anggota 4 fokus di **Fase 6, 7, dan 9**.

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
| 📄 **[PRD.md](docs/PRD.md)** | **Product Requirements Document:** Visi produk, profil pengguna, 5 fitur inti berstandar shadcn/ui, matriks pemenuhan nilai 100 rubrik RTM. |
| 📄 **[TRD.md](docs/TRD.md)** | **Technical Requirements Document:** Arsitektur teknis C4, rumus matematis (Entropi, LZ77, Canonical Huffman, Haar 2D-DWT, QIM, MSE, PSNR, SSIM, Chi-Square), dan spesifikasi frame biner 90-byte. |
| 🔀 **[APP_FLOW.md](docs/APP_FLOW.md)** | **Application Flow & User Journey:** Alur navigasi antarmuka, diagram state transition, wireframe layar pengirim, penerima, dan laboratorium forensik dengan pemetaan komponen shadcn/ui. |
| 🛠️ **[IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md)** | **Implementation Plan:** Checklist dan peta jalan pengerjaan 9 fase terstruktur (telah disinkronkan dengan status Fase 1–2). |
| 🧪 **[TESTING.md](docs/TESTING.md)** | **Test Strategy & QA:** Matriks kasus uji unit testing, integrasi end-to-end, ambang batas kualitas (PSNR $\ge 40$ dB, SSIM $\ge 0.990$, BER = 0.00%), dan uji ketahanan forensik Chi-Square. |
| 🔐 **[SECURITY.md](docs/SECURITY.md)** | **Security & Cryptography:** Model ancaman STRIDE, spesifikasi AES-256-GCM AEAD, KDF PBKDF2 (600k iterasi), kepatuhan Prinsip Kerckhoffs, UU PDP No. 27/2022, dan HIPAA. |
| 💻 **[CODE_STYLE.md](docs/CODE_STYLE.md)** | **Code Style Guidelines:** Standar PEP 8, Type Hints, Clean Architecture, hirarki custom exception, aturan vektorisasi NumPy, serta pedoman React 18, TypeScript & shadcn/ui. |
| 🗄️ **[DATABASE.md](docs/DATABASE.md)** | **Database Architecture:** Konsep Zero-Plaintext storage, skema SQLite WAL mode untuk tabel `audit_logs` dan `doctor_sessions`. |
| 🔗 **[API.md](docs/API.md)** | **API Contracts & Endpoints:** Spesifikasi RESTful FastAPI (`/pipeline/encode`, `/pipeline/extract`, `/forensics/compare`, `/audit/logs`), skema request/response Pydantic v2, dan error RFC 7807. |

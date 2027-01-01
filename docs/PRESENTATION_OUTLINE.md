# Outline Slide Presentasi Akhir (12 Slide) — MedCrypt-Vault

Dirancang untuk memenuhi kriteria maksimal **100 Poin** pada rubrik **RTM TK-PD Kelas 7A — FTII UHAMKA** (*orisinal, bermanfaat, berfungsi dengan baik, dan dapat didemonstrasikan*).

---

### Slide 1 — Judul & Identitas Tim
- **Judul:** *MedCrypt-Vault: Platform Kompresi Rekam Medis Elektronik & Steganografi Domain Frekuensi 2D-DWT pada Citra Radiologi*
- **Meta:** TK-PD 7A · FTII UHAMKA · Dosen Pengampu: Ir. Dimas Febriawan, S.Kom., M.T.I. · Tanggal: 16 Januari 2027
- **Visual:** Logo UHAMKA + tangkapan Hero MedCrypt-Vault (`hero-radiology.webp`).

### Slide 2 — Latar Belakang & Urgensi
- Pertukaran rekam medis antar-rumah sakit membawa data pribadi sensitif (NIK, diagnosis ICD-10, terapi).
- Kepatuhan pada **UU PDP No. 27/2022**, **Permenkes No. 24/2022**, dan referensi standar **HIPAA**.
- Risiko mengirim PDF/teks polos (bocor) vs file `.enc` acak (menarik perhatian penyerang).

### Slide 3 — Rumusan Masalah & Solusi
- **Masalah:** Bagaimana mengirim rekam medis secara ringkas, rahasia, tahan manipulasi, dan tidak merusak kualitas diagnostik foto rontgen?
- **Solusi 3-Lapis:** Kompresi Lossless (`LZ77 + Canonical Huffman`) → Kriptografi Terautentikasi (`AES-256-GCM + MCVT 90 B`) → Steganografi Frekuensi (`2D Haar DWT QIM`).

### Slide 4 — Arsitektur Sistem End-to-End
```mermaid
flowchart LR
    A["EHR JSON + Citra Medis"] --> B["Kompresi: LZ77 + Canonical Huffman"]
    B --> C["Enkripsi: AES-256-GCM + Header MCVT 90B"]
    C --> D["Steganografi: 2D Haar DWT (LH/HL, LL Utuh)"]
    D --> E["Stego PNG Lossless"]
    E --> F["Forensik (PSNR/SSIM/χ²) & Audit WAL"]
```
- Pemisahan bersih `core/` (Pure Python) → `api/` (FastAPI REST, 9 endpoint) → `frontend/` (React + TypeScript + `@xyflow/react`).

### Slide 5 — Pilar 1: Kompresi Data Lossless (Modul 1–6)
- `LZ77` (*sliding window* 32 KB, *hash-chaining* 3-gram) + `Canonical Huffman` (Min-Heap, *prefix-free*).
- Evaluasi teoritis *Shannon Entropy* dan mode adaptif (`0x01`, `0x02`, `0x03`, `0x00`).
- **Hasil terukur:** Single visit `1.693 B → 1.201 B` (**`-29.06%`**); Multi-visit `5.803 B → 1.070 B` (**`-81.56%`**, rasio **`5.42:1`**).

### Slide 6 — Pilar 2: Kriptografi & Header Biner MCVT 90-Byte
- `PBKDF2-HMAC-SHA256` (`600.000` iterasi, salt 16 B) → kunci `AES-256-GCM` (nonce 12 B, tag 16 B).
- Frame biner `MCVT` (`Magic 4B`, `Ver 2B`, `Salt 16B`, `Nonce 12B`, `Comp Sz 4B`, `Orig Sz 4B`, `Auth Tag 16B`, `SHA-256 32B`).
- `AAD 74 B` menolak modifikasi 1-bit (*fail-closed* `HTTP 401/422`).

### Slide 7 — Pilar 3: Steganografi 2D Haar DWT QIM (Modul 9)
- Dekomposisi 1-level 2D Haar DWT memisahkan `LL`, `HL`, `LH`, `HH`.
- **Sub-band `LL` 100% tidak disentuh** agar anatomi organ vital bebas distorsi.
- *Parity-Preserving Nearest-Lattice Integer QIM* (`Δ = 4.0`, rentang `2.0–6.0`) pada `LH + HL` dengan rekonsiliasi paritas `HH` mod-4.

### Slide 8 — Hasil Benchmark Forensik 3 Modalitas (Fase 8)
| Modalitas (512×512) | Penghematan | PSNR (≥ 40) | SSIM (≥ 0.990) | BER | `LL` Utuh | Chi-Square |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Chest X-Ray | `29.06%` | **`62.13 dB`** | **`0.999410`** | `0.00%` | Ya | LOLOS |
| Brain MRI | `26.44%` | **`63.51 dB`** | **`0.999580`** | `0.00%` | Ya | LOLOS |
| Dental X-Ray (Multi-Visit) | **`81.56%`** | **`62.63 dB`** | **`0.999447`** | `0.00%` | Ya | LOLOS |

### Slide 9 — Antarmuka PACS & Prinsip Zero-Plaintext
- 4 Tab kerja: *Enkripsi & Sisipkan*, *Ekstrak & Pulihkan*, *Lab Forensik*, *Audit Ledger*.
- Visualisasi interaktif `@xyflow/react` + **3D Exploded Stego Layers** + optimasi WebP **`-94.8%`**.
- **SQLite WAL Zero-Plaintext:** hanya mencatat metadata & hash `SHA-256`.

### Slide 10 — Demo Live & Bukti Pengujian
- Rangkuman 3 skenario dari [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md): Encode→Extract normal, serangan passphrase salah (`HTTP 401`), dan Audit Forensik/Ledger.
- Total pengujian otomatis: **`140/140 pytest PASS`**, `oxlint` **0 error**, `vite build` bebas peringatan chunk.

### Slide 11 — Pemenuhan Rubrik RTM TK-PD 7A
- **Orisinalitas:** Algoritma kompresi LZ77/Huffman, framing MCVT 90-byte, & integer Haar QIM dibangun modular (bukan *wrapper blackbox*).
- **Kebermanfaatan:** Relevan bagi privasi citra medis PACS dan kepatuhan UU PDP No. 27/2022.
- **Berfungsi Baik:** 9 endpoint FastAPI + 4 tab React live, teruji 3 modalitas.
- **Siap Didemonstrasikan:** Dilengkapi dataset sintetis & berkas cadangan `chest_xray_stego_demo.png`.

### Slide 12 — Kesimpulan & Referensi (APA 7th)
- **Kesimpulan:** MedCrypt-Vault berhasil menyatukan kompresi, kriptografi AEAD, dan steganografi domain frekuensi dengan performa jauh melampaui ambang klinis (`PSNR > 62 dB`, `SSIM > 0.999`, `BER = 0.00%`).
- **Referensi Utama:**
  - Huffman, D. A. (1952). A method for the construction of minimum-redundancy codes. *Proceedings of the IRE*, 40(9), 1098–1101.
  - Ziv, J., & Lempel, A. (1977). A universal algorithm for sequential data compression. *IEEE Transactions on Information Theory*, 23(3), 337–343.
  - Chen, B., & Wornell, G. W. (2001). Quantization index modulation: A class of provably good methods for digital watermarking and information embedding. *IEEE Transactions on Information Theory*, 47(4), 1423–1443.
  - Wang, Z., Bovik, A. C., Sheikh, H. R., & Simoncelli, E. P. (2004). Image quality assessment: From error visibility to structural similarity. *IEEE Transactions on Image Processing*, 13(4), 600–612.
  - Westfeld, A., & Pfitzmann, A. (1999). Attacks on steganographic systems. *Information Hiding (LNCS 1768)*, 61–76.
  - National Institute of Standards and Technology. (2007). *Recommendation for Block Cipher Modes of Operation: Galois/Counter Mode (GCM) and GMAC* (NIST SP 800-38D).
  - Pemerintah Republik Indonesia. (2022). *Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi*.

# Skrip Demo Live 10 Menit & Bank Q&A — MedCrypt-Vault

Panduan praktis demonstrasi langsung di depan dosen pengampu dan kelas **TK-PD 7A — FTII UHAMKA**.

---

## 1. Checklist Pra-Demo (5 Menit Sebelum Presentasi)

1. Pastikan berada di folder `medcrypt-vault/` dan jalankan peluncur terpadu:
   ```bash
   python run_system.py
   ```
2. Buka `http://localhost:5173/` di browser (disarankan resolusi ≥ `1280×720`, zoom `100%`).
3. Pastikan indikator sudut kanan atas header menampilkan **`API Online`** (dot hijau).
4. Siapkan berkas cadangan di `medcrypt-vault/backend/sample_data/`:
   - `medical_images/chest_xray_512.png` + `patient_records/sample_ehr_01.json`
   - `medical_images/dental_xray_512.png` + `patient_records/sample_ehr_03_multivisit.json` (untuk menunjukkan penghematan **`81.56%`**)
   - Cadangan siap pakai: `demo_backup/chest_xray_stego_demo.png` (passphrase **`MedCryptDemo!2027`**, `Δ = 4.0`).

---

## 2. Alur Presentasi & Demo Live (10 Menit)

### Menit 0–2 · Pembukaan & Arsitektur 3D Interaktif
- Tampilkan **Hero** (`Proteksi Rekam Medis Tanpa Jejak.`) dan analogi sederhana dari [`PANDUAN_SINGKAT.md`](PANDUAN_SINGKAT.md): foto rontgen = amplop biasa, data pasien = surat rahasia.
- Scroll ke **Arsitektur Berlapis 3D (`#arsitektur-3d`)**: putar *3D Exploded Stego Layers* dan geser slider *Jarak Layer* untuk menunjukkan secara visual bagaimana 4 lapisan (`Stego PNG`, `2D Haar DWT`, `AES-256-GCM + MCVT 90 B`, `EHR LZ77+Huffman`) saling melindungi.
- Tunjukkan sekilas **Cara Kerja (`#cara-kerja`)** `01 > 02 > 03 > 04`.

### Menit 2–5 · Skenario Normal (Encode → Unduh → Extract)
1. Masuk ke **Tab 1 (`Enkripsi & Sisipkan`)**.
2. Gunakan citra bawaan `chest_xray_512.png`, isi/biarkan data sampel pasien, masukkan passphrase **`MedCryptDemo!2027`** (`Δ = 4`).
3. Klik **`Jalankan Pipeline MedCrypt-Vault`**.
   - Tunjukkan perubahan langsung pada **Diagram `@xyflow/react`**, **Metrik Kompresi** (`29.06%`), **Header Biner MCVT 90-Byte** (live `SHA-256`), dan kartu unduhan (`PSNR ~62.13 dB`, `SSIM ~0.9994`, `LL Utuh`).
4. *(Opsional pembanding kompresi tinggi)*: Ulangi singkat dengan `dental_xray_512.png` + impor `sample_ehr_03_multivisit.json` untuk menunjukkan **`5.803 B → 1.070 B` (hemat `81.56%`, rasio `5.42:1`)**.
5. Klik **`Unduh Stego Image (.png)`**.

### Menit 5–7 · Skenario Keamanan Negatif (*Fail-Closed*)
1. Pindah ke **Tab 2 (`Ekstrak & Pulihkan`)** (stego PNG otomatis terbawa dari Tab 1; atau unggah `demo_backup/chest_xray_stego_demo.png`).
2. Masukkan passphrase **salah** (`SalahKunci123!`) → klik **`Bongkar & Verifikasi`**.
   - Hasil: **Ditolak `HTTP 401`** (`GCM Auth Tag Mismatch`) — *fail-closed*, nol byte data pasien yang bocor.
3. Ganti dengan passphrase **benar** (`MedCryptDemo!2027`) → klik **`Bongkar & Verifikasi`**.
   - Hasil: Data pasien pulih **100% utuh (`BER = 0.00%`, `GCM Tag Valid`, `SHA-256 Match`)**.

### Menit 7–9 · Lab Forensik & Audit Ledger (*Zero-Plaintext*)
1. Pindah ke **Tab 3 (`Lab Forensik`)** → klik **`Jalankan Audit Forensik`**.
   - Geser **Split View** dan aktifkan **`Diff Map ×20`** (perubahan piksel hanya `3.98%`, `max |Δ| = 1`).
   - Klik kuadran **`LL`**, **`LH`**, **`HL`**, **`HH`** pada grid 2D Haar DWT.
   - Tunjukkan kurva **Chi-Square (`LOLOS`)** beserta catatan akurasi `chi2.cdf` dan **Histogram 256-bin** yang tetap identik secara visual.
2. Pindah ke **Tab 4 (`Audit Ledger`)**:
   - Tunjukkan transaksi `ENCODE`, `DECODE`, dan `FORENSICS` yang tercatat di SQLite WAL.
   - Tegaskan prinsip **Zero-Plaintext**: tidak ada nama pasien, NIK, diagnosis, maupun passphrase di dalam database.

### Menit 9–10 · Penutup & Sesi Tanya Jawab
- Tampilkan ringkasan capaian (`PSNR 62.13–63.51 dB`, `SSIM 0.9994–0.9996`, `BER 0.00%`, `140/140 pytest PASS`) dan buka sesi tanya jawab.

---

## 3. Bank Pertanyaan & Jawaban Dosen (5 Anggota Tim)

| Anggota | Fokus | Antisipasi Pertanyaan Dosen & Inti Jawaban |
| :--- | :--- | :--- |
| **Anggota 1** | Kriptografi & Framing (Fase 3) | **Kenapa AES-256-GCM dan bukan CBC/ECB?** GCM menyediakan *Authenticated Encryption (AEAD)* yang menjamin kerahasiaan sekaligus integritas dalam satu langkah; ECB membocorkan pola blok. **Kenapa PBKDF2 600.000 iterasi?** Sesuai rekomendasi OWASP untuk memperlambat serangan *brute-force* passphrase. **Fungsi AAD 74-byte?** Mengikat metadata header MCVT sehingga manipulasi offset/versi langsung memicu `InvalidTag`. |
| **Anggota 2** | Steganografi 2D-DWT (Fase 4) | **Kenapa domain frekuensi 2D Haar DWT dibanding LSB spasial?** Lebih tahan terhadap anomali statistik *Pairs of Values* dan menjaga energi utama citra. **Kenapa sub-band `LL` dilarang disisipi?** `LL` menyimpan anatomi klinis vital. **Pengaruh parameter `Δ`?** Nilai `Δ` kecil menaikkan PSNR namun lebih sensitif terhadap pembulatan; `Δ = 4.0` memberi keseimbangan optimal (`PSNR ~62 dB`, `BER = 0.00%`). |
| **Anggota 3** | Forensik & Metrik (Fase 5) | **Mengapa perlu menguji Chi-Square selain PSNR/SSIM?** PSNR/SSIM mengukur distorsi visual, sedangkan Chi-Square menguji anomali statistik histogram akibat penyisipan bit. **Catatan `chi2.cdf`?** Nilai `p_value` pada implementasi backend adalah skor kealamian non-LSB (`chi2.cdf`), bukan p-value upper-tail Pearson konvensional. **Kenapa output wajib PNG?** JPEG bersifat *lossy* dan langsung menghancurkan koefisien wavelet pembawa pesan. |
| **Anggota 4** | Kompresi, API & SQLite WAL (Fase 2 & 6) | **Kenapa LZ77 + Canonical Huffman sebelum enkripsi?** Data terenkripsi berentropi tinggi (~8 bit/byte) sehingga tidak bisa dikompresi lagi; kompresi JSON sebelum enkripsi memangkas `29.06%` (single visit) hingga **`81.56%`** (multi-visit). **Bagaimana prinsip Zero-Plaintext?** Database SQLite WAL hanya mencatat metadata numerik dan SHA-256; berkas diunggah secara *streaming* di RAM dan dibersihkan via `zeroize_buffer()`. |
| **Anggota 5** | UI/UX, `@xyflow/react` & Integrasi (Fase 7–9) | **Kenapa antarmuka dipisah menjadi 4 tab?** Mengikuti pemisahan peran nyata rumah sakit: Pengirim (Tab 1), Penerima (Tab 2), Penguji Forensik (Tab 3), dan Auditor (Tab 4). **Bagaimana keamanan di sisi frontend?** Error dipetakan lewat RFC 7807 tanpa membocorkan stack trace, URL blob gambar dibersihkan (`URL.revokeObjectURL`), dan *bundle* dipecah dengan `React.lazy` agar ringan. |

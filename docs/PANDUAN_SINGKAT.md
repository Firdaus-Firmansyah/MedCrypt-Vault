# Panduan Singkat MedCrypt-Vault (Bahasa Sederhana)

Kalau membaca `PRD.md` dan `TRD.md` terasa terlalu teknis, dokumen ini merangkum **apa sebenarnya MedCrypt-Vault itu, kenapa dibuat, dan cara kerja aplikasinya** dengan bahasa sehari-hari.

---

## 1. Analogi Sederhana: Kurir Rahasia Rumah Sakit

Bayangkan sebuah rumah sakit perlu mengirim data pasien penting dari **RS A** ke **RS B**:
- **Surat Rahasia (Payload):** nama pasien, NIK, diagnosis penyakit, dan resep obat.
- **Amplop Biasa (Cover Image):** foto rontgen dada (*Chest X-Ray*) atau MRI pasien.

**MedCrypt-Vault** bertugas **mengecilkan isi surat**, **menguncinya dengan gembok kriptografi**, lalu **menyembunyikannya di dalam foto rontgen** sehingga dari luar terlihat seperti foto medis biasa yang tidak berubah secara visual maupun diagnostik.

---

## 2. Kenapa Tidak Kirim PDF atau WhatsApp Biasa Saja?

1. **Risiko kebocoran privasi (UU PDP No. 27/2022 & HIPAA):** File teks/PDF biasa mudah dibaca siapa saja jika tersadap atau salah kirim.
2. **Menarik perhatian penyerang:** Mengirim file `.enc` atau `.bin` acak langsung menandakan *"ini file rahasia"*. Dengan steganografi, pesan bersembunyi di dalam citra medis yang wajar.
3. **Anti manipulasi (Integritas):** Jika ada pihak yang mengubah 1 bit saja pada file di tengah jalan, sistem langsung menolak membuka data dan menandainya tidak valid.
4. **Kualitas rontgen tetap aman:** Data tidak ditaruh di bagian anatomi utama (sub-band `LL`), sehingga dokter tetap bisa mendiagnosis pasien tanpa gangguan visual.

---

## 3. Perbandingan Simpel dengan Aplikasi E-Commerce

Supaya lebih mudah membayangkan alur penggunaannya:

| Konsep di E-Commerce | Padanan di MedCrypt-Vault |
| :--- | :--- |
| Pembeli memilih produk & mengisi keranjang | Dokter/pengirim memilih **foto rontgen** + mengisi **data pasien (EHR JSON)** |
| Voucher / penghematan ongkos | **Kompresi Lossless (`LZ77` + `Canonical Huffman`)** memperkecil ukuran data pasien sebelum dikirim |
| Pembayaran terkunci PIN / OTP | **Enkripsi `AES-256-GCM` + `PBKDF2` (600.000 iterasi)** mengunci data dengan passphrase dokter |
| Paket dikirim lewat kurir | **Steganografi `2D Haar DWT QIM`** menyisipkan ciphertext ke sub-band `LH` & `HL` foto rontgen (output `.png` lossless) |
| Pembeli menerima barang & cek segel | Dokter penerima mengunggah PNG stego + memasukkan passphrase → segel **GCM Tag** & **SHA-256** diverifikasi → data pasien pulih 100% |
| Riwayat transaksi (tanpa simpan PIN kartu) | **Audit Ledger (SQLite WAL)** mencatat waktu, ukuran, PSNR/SSIM, dan hash — **tidak pernah** menyimpan data pasien maupun passphrase |

---

## 4. Fungsi 4 Tab Utama di Aplikasi Web

| Tab | Siapa yang Memakai? | Tugas Utama |
| :--- | :--- | :--- |
| **1. Secure & Embed** | Pengirim (Dokter / RS A) | Mengunggah foto rontgen, mengisi/mengimpor data pasien, mengatur passphrase & parameter kuantisasi `Δ`, lalu menghasilkan dan mengunduh **Stego-Image (.png)**. |
| **2. Extract & Restore** | Penerima (Dokter / RS B) | Mengunggah Stego-Image PNG dan memasukkan passphrase yang sama. Jika cocok dan tidak dimodifikasi, data pasien asli tampil utuh dan bisa diunduh sebagai JSON (`BER = 0.00%`). Jika salah kunci atau file dirusak, sistem langsung menolak (*fail-closed*). |
| **3. Forensic & Quality Lab** | Penguji / Dosen / Auditor | Membandingkan foto asli (*Cover*) vs *Stego* secara objektif: **PSNR ≥ 40 dB**, **SSIM ≥ 0.990**, selisih entropi, **uji steganalisis Chi-Square (`χ²`, `p > 0.05`)**, histogram 256-bin, *split view*, dan peta selisih piksel. |
| **4. Audit Ledger** | Pengawas / Admin Keamanan | Menampilkan histori seluruh operasi dari database SQLite WAL dengan prinsip **Zero-Plaintext** — hanya metadata numerik dan digest `SHA-256`, tanpa isi rekam medis pasien atau kata sandi. |

---

## 5. Jawaban 1 Paragraf Siap Pakai Saat Presentasi / Tanya Jawab Dosen

> *"MedCrypt-Vault adalah workstation pengamanan rekam medis berbasis web yang menggabungkan tiga lapis perlindungan dalam satu alur: pertama, data rekam medis JSON dikompresi secara lossless menggunakan LZ77 dan Canonical Huffman untuk menekan ukuran payload; kedua, hasilnya dikunci dengan enkripsi terautentikasi AES-256-GCM (derivasi kunci PBKDF2 600.000 iterasi) lengkap dengan header biner MCVT 90-byte; ketiga, bit terenkripsi disisipkan ke dalam sub-band frekuensi menengah (LH dan HL) citra radiologi menggunakan 2D Haar DWT QIM sehingga sub-band anatomi utama (LL) tetap 100% utuh. Hasilnya dapat diuji langsung melalui Laboratorium Forensik (PSNR ≥ 40 dB, SSIM ≥ 0.990, Chi-Square p > 0.05, BER 0.00%) serta diaudit tanpa menyimpan plaintext pasien di Audit Ledger SQLite WAL."*

---

*Ingin detail teknis, rumus matematis, atau kontrak API? Lanjutkan ke [`PRD.md`](PRD.md), [`TRD.md`](TRD.md), dan [`API.md`](API.md).*

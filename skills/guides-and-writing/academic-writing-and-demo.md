# Guides & Academic Writing Skill
> Adaptasi dari kategori **Writing & Content** dan **Guides** ([brochbuilds.com/skills](https://brochbuilds.com/skills)) untuk pelaporan ilmiah dan sesi sidang/presentasi **TK-PD Kelas 7A UHAMKA**.

## 1. Gaya Penulisan Akademik (Bahasa Indonesia)
- Gunakan bahasa Indonesia baku, objektif, lugas, dan konsisten dalam penggunaan istilah teknis (*stego image*, *cover image*, *sub-band*, *payload*, *bitstream* dicetak miring pada kemunculan pertama atau konsisten di seluruh dokumen).
- Hindari klaim berlebih tanpa angka: setiap pernyataan performa wajib didukung hasil pengujian aktual (contoh: *"ruang simpan berkas EHR multi-kunjungan turun dari 8.465 B menjadi 1.536 B, hemat 81,85% dengan BER = 0,00%"*).
- Cantumkan rujukan yang dapat diverifikasi (format APA 7th Edition) selaras dengan RPS dan materi dosen.

## 2. Panduan Kesiapan Tanya Jawab (Lecturer Defense)
Setiap anggota tim harus menyiapkan ringkasan 1 menit + antisipasi pertanyaan dosen penguji:
- **Anggota 1 (Kompresi):** mengapa LZ77 + Canonical Huffman? Bagaimana cara kerja *prefix property* dan *canonical code derivation*? Mengapa entropi data terkompresi naik mendekati 8 bit/byte?
- **Anggota 2 (Steganografi):** mengapa domain frekuensi 2D Haar DWT lebih unggul dari LSB spasial? Mengapa sub-band `LL` dilarang disisipi bit? Apa pengaruh parameter $\Delta$ (QIM) terhadap *trade-off* PSNR vs ketahanan?
- **Anggota 3 (Kriptografi & Forensik):** mengapa memakai AES-256-GCM (bukan ECB/CBC)? Mengapa PBKDF2 600.000 iterasi? Bagaimana membuktikan tidak ada manipulasi data (tag GCM + SHA-256) dan lolos uji $\chi^2$ ($p > 0.05$)?
- **Anggota 4 (Arsitektur & UI):** mengapa memisahkan `core/` dari `api/` dan `frontend/`? Bagaimana alur data end-to-end dan mengapa citra keluaran wajib format lossless PNG?

## 3. Checklist Skrip Demo Live (10 Menit)
1. Jalankan `python run_system.py` dan pastikan status *Engine Online*.
2. **Skenario Normal (Encode → Extract):** upload `chest_xray_512.png`, isi data pasien fiktif, kompresi + enkripsi + embed, unduh stego PNG, pindah Tab 2, masukkan sandi benar → data pulih 100% (`BER = 0.00%`).
3. **Skenario Keamanan (Tamper/Wrong Key):** masukkan sandi salah → akses ditolak (`GCM Tag Mismatch`) tanpa membocorkan satu byte pun data pasien.
4. **Skenario Forensik (Tab 3):** tampilkan perbandingan cover vs stego, `Diff Amplified ×20`, skor PSNR/SSIM, dan kurva $\chi^2$.
5. Siapkan satu berkas *backup* stego PNG yang sudah terverifikasi sebelumnya untuk mengantisipasi kendala teknis saat presentasi.

# Systematic Debugging Skill (`systematic-debugging`)
> Adaptasi dari kategori **Code Quality & Testing** ([agenticskills.io](https://agenticskills.io/category/testing)).

## Prinsip Utama
**Jangan menebak atau menambal gejala secara acak.** Temukan akar masalah (*root cause*) menggunakan siklus 4 tahap sebelum mengubah kode.

## Siklus Debugging 4 Tahap
1. **Reproduksi Minimal:**
   - Buat skrip kecil / test `pytest -k <nama_test>` yang selalu memunculkan kegagalan yang sama.
   - Catat input persis (dimensi citra, panjang payload byte, nilai `delta`, salt/nonce tetap untuk reproduksi unit test).
2. **Isolasi Lapisan Pipeline:**
   - MedCrypt-Vault adalah pipeline berantai: `Raw EHR -> LZ77 -> Huffman -> AES-256-GCM -> Frame 90B -> 2D-DWT QIM -> uint8 Clip -> IDWT -> Extract -> Verify`.
   - Periksa batas antar-tahap satu per satu (bandingkan SHA-256 atau panjang bitstream di setiap boundary) untuk mengetahui tahap pertama yang menghasilkan selisih.
3. **Hipotesis & Bukti:**
   - Nyatakan satu hipotesis konkret (mis. *"rounding `uint8` pada IDWT menggeser koefisien `LH` melewati ambang batas $\Delta/4$ sehingga bit terbalik"*).
   - Buktikan hipotesis dengan inspeksi numerik (`np.max(np.abs(lh_after - lh_before))`, *hex dump* header 90-byte) sebelum melakukan patch.
4. **Perbaikan Minimal & Uji Regresi:**
   - Ubah seminimal mungkin di akar masalah (hindari refactor besar saat memperbaiki bug).
   - Tambahkan *regression test* di `backend/tests/` untuk mencegah bug terulang.

## Daftar Kasus Klasik MedCrypt-Vault
- **Bit Error Rate (BER) > 0% setelah IDWT:** cek konversi float64 → uint8 (`np.clip(np.round(...), 0, 255)`) dan pastikan `delta` cukup besar (default `delta = 4`).
- **Magic Header `MCVT` tidak ditemukan saat ekstraksi:** cek urutan flattening sub-band (`LH` lalu `HL`, `order='C'`) harus identik di embedder dan extractor, dan pastikan citra disimpan sebagai **PNG lossless** (bukan JPEG).
- **Dimensi citra ganjil:** 2D Haar DWT membulatkan ke dimensi genap; pad/crop konsisten dan dokumentasikan pada `dwt.py`.
- **Error `AES-GCM InvalidTag`:** cek konsistensi AAD (Associated Data), urutan byte salt/nonce/tag di header 90-byte, serta encoding UTF-8 passphrase.

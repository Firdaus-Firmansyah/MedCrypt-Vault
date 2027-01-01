# Berkas Cadangan Demo Presentasi (100% Data Sintetis)

Berkas **`chest_xray_stego_demo.png`** disediakan sebagai cadangan (*fallback*) apabila saat sesi presentasi/sidang terjadi kendala saat menjalankan ulang proses *Encode*.

- **Citra Cover Asal:** `../medical_images/chest_xray_512.png` (`512×512`, 8-bit grayscale)
- **Payload EHR Asal:** `../patient_records/sample_ehr_01.json` (`1.693 B` raw → `1.201 B` terkompresi, hemat `29.06%`)
- **Passphrase Demo:** `MedCryptDemo!2027`
- **Langkah Kuantisasi (`Δ`):** `4.0`
- **Ukuran Berkas Stego PNG:** `93.988 B` (lossless)
- **SHA-256 Plaintext EHR:** `001f41fa6f7d483f9d1172f372104b7fd4597f2e21b4d36458372b8ca6b5a857`
- **Metrik Terukur (API Live):** `PSNR = 62.13 dB`, `SSIM = 0.999410`, `MSE = 0.039787`, `LL Utuh = True`, `BER = 0.00%`, `Chi-Square = 1383.33 (df=118, skor chi2.cdf = 1.0000, LOLOS)`

> *Catatan: Seluruh identitas pasien dan passphrase di berkas ini bersifat 100% sintetis untuk keperluan demonstrasi akademik TK-PD 7A FTII UHAMKA.*

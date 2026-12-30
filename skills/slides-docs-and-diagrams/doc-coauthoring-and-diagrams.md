# Slides, Docs & Diagrams Skill (`doc-coauthoring` + `xyflow` Standard)
> Adaptasi dari kategori **Document Creation** ([agenticskills.io](https://agenticskills.io/category/documents)) dan **Slides, Docs & Diagrams** ([brochbuilds.com/skills](https://brochbuilds.com/skills)).

## 1. Standar Pembuatan Diagram & Flowchart
- **Untuk Web Interaktif (React / Vite / Next.js):**
  - **Wajib gunakan React Flow (`@xyflow/react`)** dari `https://github.com/xyflow/xyflow` (jangan pakai paket legacy `reactflow`).
  - Selalu impor `import '@xyflow/react/dist/style.css'`.
  - Berikan ukuran wrapper eksplisit (`w-full h-[450px]`), aktifkan `fitView`, dan sertakan `<Background>`, `<Controls>`, serta `<MiniMap>` bila node kompleks.
  - Gunakan `@dagrejs/dagre` atau `elkjs` untuk *auto-layout* multi-layer; pertahankan badge atribusi MIT bawaan `xyflow`.
- **Untuk Media Statis (`.md` GitHub, `.docx`, `.pdf`, `.pptx`):**
  - Gunakan **Mermaid** (untuk GitHub Markdown) atau gambar **PNG/SVG 300 DPI** (untuk Word/PDF/PPTX).
  - Bila relevan, tawarkan atau sediakan versi web interaktifnya memakai `@xyflow/react`.

## 2. Co-Authoring Dokumentasi Teknis (`docs/`)
- Pastikan setiap perubahan API, schema database, atau rumus algoritma langsung tercermin pada: `PRD.md`, `TRD.md`, `API.md`, `DATABASE.md`, `IMPLEMENTATION_PLAN.md`, dan `README.md`.
- Gunakan **tautan relatif** (`docs/TRD.md`) di dalam file Markdown repositori GitHub agar dapat diklik oleh semua anggota tim (hindari path lokal `C:/...` di file yang di-push ke GitHub).
- Cantumkan tabel ringkas, diagram alur, dan contoh request/response yang nyata (bukan placeholder).

## 3. Penyusunan Dokumen Akademik & Slide Presentasi (Fase 9)
- Gunakan **GenOffice** untuk membuat atau mengedit laporan `.docx`, PDF, atau deck `.pptx` presentasi akhir dengan hierarki `Heading 1/2/3`, Daftar Isi otomatis (hilangkan flag `w:dirty` atau update di Word sebelum pengiriman), header/footer nomor halaman, serta gambar/tabel bernomor.
- Selalu verifikasi visual setiap halaman dokumen/slide hasil render sebelum diserahkan ke dosen penguji.
- Struktur slide presentasi Tugas Akhir minimal memuat: Latar Belakang Masalah Medis → Tujuan & Manfaat → Teori & Rumus (Kompresi + AES-GCM + 2D-DWT) → Arsitektur Pipeline (diagram) → Demo Live Aplikasi → Hasil Pengujian Kuantitatif (CR, PSNR, SSIM, BER, $\chi^2$) → Kesimpulan & Tanya Jawab.

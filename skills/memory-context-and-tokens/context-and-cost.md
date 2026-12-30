# Memory, Context & Tokens/Cost Skill
> Adaptasi dari kategori **Memory & Context** dan **Tokens & Cost** ([brochbuilds.com/skills](https://brochbuilds.com/skills)) serta **Productivity** ([agenticskills.io](https://agenticskills.io/category/productivity)).

## 1. Progressive Disclosure (Hemat Konteks & Token)
- Simpan instruksi ringkas dan pemicu (*trigger*) di `.agents/skills/<name>/SKILL.md`, sementara detail panjang, rumus, dan checklist disimpan di `skills/` atau `docs/`.
- Saat berkolaborasi dengan AI coding assistant, **buka/lampirkan hanya file yang relevan** dengan fase aktif (mis. saat mengerjakan Fase 3, cukup rujuk `docs/SECURITY.md`, `docs/TRD.md` bagian 2.4 & 3, dan `skills/security.md`).
- Hindari menempelkan ulang seluruh log output `npm install`, `pytest`, atau isi file JSON besar berulang kali di percakapan.

## 2. Disiplin Memori Proyek (Single Source of Truth)
- Catat setiap keputusan arsitektur penting langsung di repositori (`README.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/API.md`), **bukan hanya di chat pribadi**, agar keempat anggota tim (dan sesi AI baru) selalu memiliki konteks terbaru yang akurat.
- Gunakan commit message yang informatif agar `git log --oneline` berfungsi sebagai *changelog* ringkas progres kelompok.
- Manfaatkan `/compact` saat percakapan AI sudah panjang agar konteks tetap tajam dan hemat token.

## 3. Efisiensi Iterasi Engineering
- Batch perubahan dan verifikasi terkait dalam satu langkah (mis. tulis modul + unit test → jalankan `pytest` sekali untuk memvalidasi semua kasus).
- Untuk tugas sederhana/eksplorasi cepat gunakan model ringan/cepat; simpan model penalaran tinggi untuk desain algoritma matematika (2D-DWT QIM, framing biner) dan review keamanan.
- Jangan memasang library atau skill yang tidak dipakai proyek agar context window tetap bersih dan bebas gangguan.

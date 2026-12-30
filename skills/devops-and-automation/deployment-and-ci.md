# DevOps, Infrastructure & Automation Skill
> Adaptasi dari kategori **DevOps & Infrastructure** ([agenticskills.io](https://agenticskills.io/category/devops)) dan **Engineering Workflow** ([brochbuilds.com/skills](https://brochbuilds.com/skills)).

## 1. Alur Kerja Git Kelompok (4 Anggota)
- **Branch utama:** `main` (selalu dalam keadaan bisa dijalankan dan lulus test).
- **Branch fitur:** buat branch terpisah per anggota/fase:
  - `feat/security` (Fase 3 — Anggota 3)
  - `feat/stego` (Fase 4 — Anggota 2)
  - `feat/forensics` (Fase 5 — Anggota 3)
  - `feat/api-ui` (Fase 6–7 — Anggota 4)
- **Conventional Commits:** `feat(security): ...`, `feat(stego): ...`, `fix(api): ...`, `test(metrics): ...`, `docs: ...`.
- **Aturan sebelum PR / merge ke `main`:**
  1. `git pull origin main` dan selesaikan konflik di branch lokal.
  2. `cd medcrypt-vault/backend && python -m pytest tests -v` (wajib 100% PASS).
  3. `cd medcrypt-vault/frontend && npm run build` (wajib 0 error TypeScript/Vite).

## 2. Automasi Lingkungan Lokal & CI
- **Single-command launcher:** gunakan `python medcrypt-vault/run_system.py` untuk menjalankan FastAPI (`127.0.0.1:8000`) dan Vite (`127.0.0.1:5173`) bersamaan.
- **GitHub Actions (opsional direkomendasikan sebelum Fase 8):** tambahkan workflow `.github/workflows/ci.yml` yang otomatis menjalankan:
  - Backend: Python 3.12 → `pip install -r medcrypt-vault/backend/requirements.txt` → `pytest tests -v`.
  - Frontend: Node 20/22 → `npm ci` → `npm run build`.
- **Kebersihan `.gitignore`:** jangan pernah commit `node_modules/`, `dist/`, `.venv/`, `__pycache__/`, `*.db-wal`, file `.env`, atau data medis pasien nyata (hanya gunakan data fiktif di `sample_data/`).

## 3. Opsi Deployment Demo (Jika Dibutuhkan)
- **Frontend preview statis:** dapat di-deploy ke **Vercel** (root directory: `medcrypt-vault/frontend`, build command: `npm run build`, output: `dist`, env var `VITE_API_BASE_URL` mengarah ke backend).
- **Backend demo:** jalankan lokal saat presentasi agar bebas latensi jaringan dan aman untuk demonstrasi `localhost` tanpa ekspos publik.

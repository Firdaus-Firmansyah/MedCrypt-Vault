# MedCrypt-Vault Skills Library

Katalog terkurasi panduan rekayasa (*agent skills*) untuk proyek **MedCrypt-Vault**, diadaptasi dari kategori pada:
- [agenticskills.io](https://agenticskills.io/)
- [brochbuilds.com/skills](https://brochbuilds.com/skills)

Seluruh skill yang bersifat aktif bagi AI IDE (Antigravity, Claude Code, Cursor, dll.) juga didaftarkan dalam format standar auto-discovery di [`../.agents/skills/`](../.agents/skills/) dengan prinsip *progressive disclosure*.

---

## 1. Katalog Skills Aktif (Relevan dengan MedCrypt-Vault)

| Kategori | File Panduan (`skills/`) | Auto-Discovery Skill (`.agents/skills/`) | Relevansi Fase & Anggota |
| :--- | :--- | :--- | :--- |
| **Engineering Workflow & Productivity** | [`engineering-workflow.md`](engineering-workflow.md) | `medcrypt-engineering-workflow` | Semua Fase (1–9) • Seluruh Tim |
| **Codebase Understanding** | [`codebase-understanding.md`](codebase-understanding.md) | `medcrypt-engineering-workflow` | Semua Fase • Onboarding Tim |
| **Directories & Organization** | [`directories.md`](directories.md) | `medcrypt-engineering-workflow` | Fase 1, 6, 7 • Seluruh Tim |
| **Web Development** | [`web-development/react-best-practices.md`](web-development/react-best-practices.md) | `medcrypt-react-shadcn-xyflow` | Fase 7 • Anggota 4 |
| **Design & UI/UX** | [`design-and-ui.md`](design-and-ui.md) | `medcrypt-react-shadcn-xyflow` | Fase 7 • Anggota 4 |
| **Backend, APIs & Database** | [`backend-and-apis/fastapi-and-sqlite.md`](backend-and-apis/fastapi-and-sqlite.md) | `medcrypt-fastapi-sqlite` | Fase 6 • Anggota 4 |
| **Code Quality & Debugging** | [`code-quality-and-testing/systematic-debugging.md`](code-quality-and-testing/systematic-debugging.md) | `medcrypt-debugging-and-testing` | Fase 3–8 • Seluruh Tim |
| **Web & E2E Testing** | [`code-quality-and-testing/webapp-testing.md`](code-quality-and-testing/webapp-testing.md) | `medcrypt-debugging-and-testing` | Fase 7–8 • Anggota 1, 4 |
| **Security & Static Analysis** | [`security.md`](security.md) | `medcrypt-security-cryptography` | Fase 3, 6, 8 • Anggota 3 |
| **Research, Science & Data Science** | [`research-and-science.md`](research-and-science.md) | `medcrypt-dwt-compression-science` | Fase 2, 4, 5 • Anggota 1, 2, 3 |
| **Slides, Docs & Diagrams** | [`slides-docs-and-diagrams/doc-coauthoring-and-diagrams.md`](slides-docs-and-diagrams/doc-coauthoring-and-diagrams.md) | `medcrypt-docs-slides-diagrams` | Fase 7, 9 • Anggota 4 & Tim |
| **Guides & Academic Writing** | [`guides-and-writing/academic-writing-and-demo.md`](guides-and-writing/academic-writing-and-demo.md) | `medcrypt-docs-slides-diagrams` | Fase 9 • Seluruh Tim |
| **DevOps, Infra & Automation** | [`devops-and-automation/deployment-and-ci.md`](devops-and-automation/deployment-and-ci.md) | `medcrypt-devops-and-context` | Fase 6–9 • Seluruh Tim |
| **Memory, Context & Tokens/Cost** | [`memory-context-and-tokens/context-and-cost.md`](memory-context-and-tokens/context-and-cost.md) | `medcrypt-devops-and-context` | Semua Fase • Kolaborasi AI |

### Anti-Slop UI, Copy & Code Discipline ([`miqdadbadjuber/anti-slop`](https://github.com/miqdadbadjuber/anti-slop))

Dipasang langsung ke [`.agents/skills/`](../.agents/skills/) untuk menjaga kualitas desain antarmuka, bahasa, aksesibilitas, responsivitas mobile, dan kebersihan kode pada frontend `medcrypt-vault/frontend/`:

| Skill Folder (`.agents/skills/`) | Peran Utama |
| :--- | :--- |
| `antislop/` | Aturan inti (*purpose test*, tiga tier aturan, *Delivery Gate*). |
| `antislop-ui/` | Arah visual (`DESIGN.md`), disiplin warna, tipografi, radius, elevasi, & bebas gradien default AI. |
| `antislop-copywriting/` | Bahasa klinis/manusia yang lugas tanpa *buzzword* AI generik. |
| `antislop-human/` | Kontras WCAG AA, fokus keyboard, aksesibilitas Light/Dark mode (`contrast-check.py` + `references/`). |
| `antislop-layoutmobile/` | Responsivitas dari lebar `360px`, target sentuh, dan pencegahan *overflow* horizontal. |
| `antislop-code/` | Disiplin diff minimal, bebas komentar/kode sisa, dan konsistensi arsitektur. |

---

## 2. Kategori yang Sengaja Dikecualikan (Bebas *Bloat*)

Untuk menjaga repositori tetap fokus pada **MedCrypt-Vault** (FastAPI + Python Signal/Crypto + React 18/Vite/shadcn/ui), kategori berikut **sengaja tidak dipasang**:

| Kategori Sumber | Alasan Pengecualian |
| :--- | :--- |
| **Mobile Development** (`react-native`, iOS, Android, `.NET MAUI`) | Target MedCrypt-Vault adalah web workstation desktop PACS, bukan aplikasi mobile native. |
| **Content, Marketing, SEO & Growth** (`copywriting`, `claude-seo`, `geo-optimizer`) | Proyek tugas akhir akademik internal (bukan SaaS publik / kampanye pemasaran). |
| **AI/ML Model Training** (`claude-api`, `microsoft-foundry`, `dotnet-ai`) | Algoritma inti bersifat deterministik (*pure math* LZ77, Huffman, 2D Haar DWT, AES-256-GCM) tanpa model ML. |
| **Video & Audio** | Media penyamaran utama adalah citra radiologi (X-Ray / MRI / CT-Scan), bukan audio/video. |
| **Agent Architecture / MCP Builder** (`mcp-builder`, `loki-mode`) | MedCrypt-Vault tidak membangun server MCP maupun sistem multi-agen runtime. |

---

## 3. Cara Penggunaan oleh Tim

- **Antigravity / AI IDE yang mendukung `.agents/skills/`:** otomatis membaca `SKILL.md` yang relevan berdasarkan `description` (tanpa membebani konteks jika tidak dibutuhkan).
- **Manual / Referensi Anggota Kelompok:** buka file Markdown di `skills/` sesuai peran Anda (Anggota 1–4) sebelum mulai mengerjakan Fase 3–9.

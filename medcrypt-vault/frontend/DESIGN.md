# MedCrypt-Vault Frontend Design Direction (`DESIGN.md`)

> **Status:** Active design direction (`antislop active: during`)  
> **Reference Inspiration:** Modern Clinical Trust & Radiology Precision (inspired by `https://websiteprompts.ai/prompts/dentist#preview`)  
> **Scope:** `medcrypt-vault/frontend/` (Tabs 1–4, Header, Hero, Pipeline Visualizer, Dialogs)

---

## 1. Brand & Aesthetic Direction

MedCrypt-Vault is a **medical PACS security workstation** — calm, precise, high-trust, and legible under both daylight review and radiology dark-room viewing.

- **Hero Mood:** Full-bleed **Dark Atmospheric Clinical Hero** (`#080E1A` → `#0C1524`) with clean typography, a crisp framed Chest X-Ray showcase, restrained telemetry badges, and a pill primary CTA. Zero purple/indigo glow, zero buzzword eyebrows.
- **Workstation Surfaces:** Calm, border-first architectural cards with generous breathing room and sharp typographic hierarchy (`01`–`04` monospace step numerals instead of repetitive tinted icon boxes or colored top-border stripes).
- **Theme Support:** Full **Light Mode** (default clinical review) and **Radiology Dark Mode** toggle — every token below has a WCAG AA paired variant.

---

## 2. Color Tokens (Strictly 1 Primary Accent + Neutrals + Semantic States)

| Role | Light Mode | Dark Mode | Contrast Note |
| :--- | :--- | :--- | :--- |
| **Primary Accent (Clinical Teal)** | `#0F766E` (CTA fill & text) / `#0D9488` (focus & bar) | `#14B8A6` (CTA fill, `#020617` ink) / `#2DD4BF` (text) | `#0F766E` on `#FFFFFF` ≥ 5.4:1; `#2DD4BF` on `#0D1524` ≥ 8.8:1 |
| **Primary Hover** | `#115E59` | `#0D9488` | Crisp hover shift without gradient |
| **Hero Surface (Fixed Dark)** | `#080E1A` → `#0C1524` | `#080E1A` → `#0C1524` | Subtle monochrome radiology vignette only |
| **Workstation Canvas** | `#F8FAFC` | `#070C16` | Quiet neutral backdrop |
| **Card Surface** | `#FFFFFF` | `#0D1524` | Flat architectural plane |
| **Recessed Surface / Wells** | `#F1F5F9` | `#111C2F` | Metric tiles, code blocks, table headers |
| **Hairline Border** | `#E2E8F0` (default) / `#CBD5E1` (strong) | `#1E293B` (default) / `#334155` (strong) | Structure comes from borders, not heavy shadows |
| **Primary Ink** | `#0F172A` | `#F1F5F9` | Headings & primary values |
| **Secondary Ink** | `#475569` | `#94A3B8` | Descriptions, metadata, labels |
| **Semantic Verified / Pass** | Emerald `#059669` / `#ECFDF5` | `#34D399` / `rgba(16,185,129,0.12)` | Reserved strictly for `LL Untouched`, `VERIFIED`, `LOLOS`, `SUCCESS` |
| **Semantic Warning** | Amber `#D97706` / `#FFFBEB` | `#FBBF24` / `rgba(245,158,11,0.12)` | Capacity warning / offline preview |
| **Semantic Error / Tamper** | Rose `#E11D48` / `#FFF1F2` | `#FB7185` / `rgba(244,63,94,0.12)` | `AUTH_FAILED`, `INVALID_TAG`, GCM Tag field |

**Explicitly Forbidden (`R-01`, `R-29`):**
- No indigo (`#4F46E5`), purple, violet, or competing bright blue (`#2563EB`) primary accents.
- No multi-stop CTA gradients (`teal → sky`, `indigo → teal`).
- No rainbow pastel metric grids or 8-color header field boxes.
- No decorative `border-t-[3px]` colored stripes on cards.

---

## 3. Typography

- **UI & Display:** `Plus Jakarta Sans` (400, 500, 600, 700, 800)
- **Technical / Data / Telemetry:** `JetBrains Mono` (400, 500, 600) with `tabular-nums` for all byte sizes, dimensions, PSNR, SSIM, BER, Chi-Square values, SHA-256 hashes, timestamps, and step indices (`01`–`04`).
- **Line Height & Measure:** Hero headline tight (`leading-[1.1] tracking-[-0.03em]`), body copy relaxed (`leading-relaxed`, max measure `~62ch`).

---

## 4. Radii, Elevation & Component Discipline (`R-10`, `R-11`, `R-12`)

- **Border Radii:**
  - Hero showcase container: `rounded-2xl`
  - Cards & dialogs: `rounded-xl`
  - Inputs, table wrappers, metric wells, secondary buttons: `rounded-lg`
  - Primary pill CTAs & status indicator dots only: `rounded-full`
- **Elevation (Shadow Cap):**
  - Default cards, metric tiles, tables, pipeline strip: **flat** (`shadow-none`, `1px` border).
  - Elevation shadow reserved strictly for: sticky header subtle backdrop, modal dialogs, primary hero/execute CTA button, and `@xyflow/react` selected node ring.
- **Glassmorphism Cap (`R-10`):** Restricted strictly to the sticky top navigation bar (`backdrop-blur-md`). All cards, panels, and dialogs stay solid.
- **Card Header Rhythm:** Use crisp monospace step numerals (`01`, `02`, `03`, `04`) and understated inline `lucide-react` icons — zero repetitive tinted square icon badges.

---

## 5. Copywriting & Voice (`R-16`)

- Clear, grounded clinical Indonesian — explain *what* the tool does in plain words.
- Avoid hype/AI clichés: `"semua di satu tempat"`, `"revolusioner"`, `"canggih"`, `"AI-powered"`, and `Sparkles` eyebrow icons.
- Label metrics honestly with real units and backend thresholds (`PSNR ≥ 40 dB`, `SSIM ≥ 0.990`, `BER 0.00%`, `PBKDF2 600.000×`).

---

## 6. Interactive Diagram (`@xyflow/react`) & Mobile Reflow (`R-03`)

- `@xyflow/react` v13.1.0 MUST use `forceColorMode={isDarkMode ? "dark" : "light"}` (never `colorMode`), import `@xyflow/react/dist/style.css`, wrap in explicit height container, enable `fitView`, and preserve the default `xyflow` MIT attribution badge.
- Nodes use neutral Slate surfaces with Clinical Teal active/focus borders and Emerald verified state (zero 5-color rainbow nodes).
- Responsive from `360px` upward: hero stacks vertically cleanly, tab bar wraps into a neat 2×2 grid on narrow phones (`grid-cols-2 sm:inline-flex`), tables and SHA-256 hashes scroll/wrap inside their own containers with zero horizontal page overflow.

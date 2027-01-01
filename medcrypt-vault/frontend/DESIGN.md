# MedCrypt-Vault Frontend Design Direction (`DESIGN.md`)

> **Reference:** Exact visual system adapted from `https://websiteprompts.ai/prompts/dentist#preview` (**DENTORA**)  
> **Scope:** `medcrypt-vault/frontend/` (full-bleed alternating section rhythm + live PACS Workstation Tabs 1–4)

---

## 1. Alternating Section Cadence (Dentora Rhythm)

1. **Navbar (`HeaderBar`):** Fixed transparent over hero → transitions to frosted dark navy (`#060C14/90`) on scroll.
2. **Hero (`HeroSection`):** Full-bleed dark radiology photograph (`hero-radiology.jpg`) with directional dark navy fade + bottom fade, teal accent last headline line, pill CTAs, translucent tag pills.
3. **Interactive 4-Step Progress Bar (`HeroSection`):** Pure white (`#FFFFFF`) bar directly below hero with `border-b-2 border-[#0BB8B8]` active step linked to Tabs 1–4.
4. **About / Animated Stats (`AboutStatsSection`):** Pure white (`#FFFFFF`) editorial statement with teal highlight, `IntersectionObserver` animated counters (`62.2 dB`, `0.999`, `0.00%`), and rounded clinic PACS photo (`clinic-pacs.webp`).
5. **Live PACS Workstation (`#workspace`):** Cool off-white (`#EEF2F7`), collapsible `@xyflow/react` pipeline diagram, pill tab switcher, and all 4 live tabs (`Enkripsi & Sisipkan`, `Ekstrak & Pulihkan`, `Lab Forensik`, `Audit Ledger`).
6. **Kapabilitas & Skenario Klinis (`#kapabilitas`):** Pure white (`#FFFFFF`), 6 interactive **3D Tilt** photo cards (`Tilt3DCard` + optimized WebP studio photography).
7. **Arsitektur Berlapis 3D (`#arsitektur-3d`):** Cool off-white (`#EEF2F7`), 2-column checklist + interactive **3D Exploded Stego Layers** (`ExplodedStego3D`, drag-to-orbit + spread slider) with toggle to `medical-team.webp`.
8. **Cara Kerja (`#cara-kerja`):** Deep dark navy (`#0A1520`) interactive `01 > 02 > 03 > 04` pipeline with WebP thumbnails, auto-play, `layoutId` active ring, and live micro-visualizer.
9. **Full-Width Photo CTA Banner:** Consultation photo (`consult-doctor.webp`) with directional dark navy fade.
10. **FAQ (`#faq`):** Cool off-white (`#EEF2F7`) centered `max-w-3xl` accordion with `AnimatePresence`.
11. **Final CTA:** Solid accessible teal band (`#088080`) with white pill primary button and ghost secondary button.
12. **Footer:** Deep dark navy (`#0A1520`) 4-column layout with bottom divider.

### Studio WebP Asset Inventory (`public/images/`, Zero Watermarks, Offline-Safe)
- `hero-radiology.webp` (`1600×900`, `fetchPriority="high"` LCP)
- `consult-doctor.webp` (`1440×960`, `loading="lazy"`)
- `medical-team.webp` (`960×720`, `loading="lazy"`)
- `clinic-pacs.webp`, `card-xray-lab.webp`, `card-ehr-tablet.webp`, `card-security-vault.webp`, `card-forensic-audit.webp` (`900×600`, `loading="lazy"`)

*(Radiology Dark Mode cleanly adapts White & Cool Off-White workstation sections to `#060C14` / `#0A1520` / `#0D1826`.)*

---

## 2. Exact Color Tokens

| Role | Hex | Usage |
| :--- | :--- | :--- |
| Deep Dark Navy | `#060C14` | Hero background, Dark Mode page canvas |
| Surface Dark | `#0A1520` | Process section, Footer, secondary dark pill |
| Surface Light | `#EEF2F7` | Workstation & FAQ light canvas |
| Pure White | `#FFFFFF` | Progress bar, About/Stats, Cards |
| Dentora Teal (Dark) | `#0BB8B8` | Primary CTA on dark (`#060C14` text, 8.00:1), active underline, dark-mode accent |
| Accessible Teal (Light text) | `#077E7E` | Overlines, links, small teal labels on white/`#EEF2F7` (WCAG AA) |
| Accessible Teal (Light fill) | `#088080` | Solid teal Final CTA band & primary pill on light (`#FFFFFF` text) |
| Pale Teal Tint | `#EBF9F9` | Chips, subtle active callouts |
| Light Border | `#DDE4EE` | Hairline borders on white/`#EEF2F7` |
| Muted Text | `#5B6D82` | Light-mode secondary ink (`#94A3B8` on dark) |
| Semantic States | Emerald `#059669` · Amber `#D97706` · Rose `#E11D48` | Verified/pass, warning, fail-closed/GCM Auth Tag only |

**Forbidden:** indigo, violet, purple, bright blue (`#2563EB`), multi-stop CTA gradients, fake testimonials, fake doctors, or fake pricing.

---

## 3. Typography, Motion & Layout Rules

- **Editorial Display Headings (`H1`, `H2`, hero & section titles):** `PT Serif` (`400;700`, normal & italic — Hongkiat Top 10 Free Fonts #10), italicizing teal accent phrases for medical-journal authority.
- **UI, Body, Forms, Tables & Buttons:** `Cabin` (`400;500;600;700` — Hongkiat Top 10 Free Fonts #3), a humanist sans-serif with clean clinical warmth.
- **Technical Telemetry, Byte Offsets, Metrics & SHA-256:** `JetBrains Mono` (`400;500;600`) with `tabular-nums`.
- **Motion Architecture (all respecting `prefers-reduced-motion: reduce`):**
  - **Lenis** (`lenis.dev`): smooth wheel scrolling synced to `gsap.ticker`, explicitly excluding `.react-flow` zoom canvas and `[role="dialog"]` modals.
  - **GSAP + ScrollTrigger** (`gsap.com`): word-by-word masked reveal on display headings (`SplitWordHeading.tsx`), wrapped in `gsap.context()` for React 19 StrictMode safety.
  - **Motion** (`motion.dev`, `<MotionConfig reducedMotion="user">`): card entrance reveals, restrained hover lifts (`MotionCard.tsx`), hero stagger, and FAQ accordion `AnimatePresence`.
- **Container:** `max-w-[1200px] mx-auto px-6 lg:px-[60px]` on every section wrapper; `max-w-3xl mx-auto` for FAQ/narrow blocks.
- **Buttons:** Pill-shaped (`rounded-full`) for all primary, secondary, ghost, and tab switcher buttons.
- **Cards:** `rounded-2xl border border-[#DDE4EE]` (no colored top stripes, no heavy shadows at rest).

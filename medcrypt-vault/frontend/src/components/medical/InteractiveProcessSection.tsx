import { useEffect, useRef, useState } from "react"
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  Layers,
  Lock,
  Pause,
  Play,
  ShieldCheck,
} from "lucide-react"
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
} from "motion/react"

import { SplitWordHeading } from "@/components/motion/SplitWordHeading"
import { Button } from "@/components/ui/button"

const AUTO_CYCLE_MS = 4800

interface ProcessStage {
  id: string
  num: string
  phase: string
  title: string
  shortDesc: string
  detailTitle: string
  detailDesc: string
  chip: string
  ctaLabel: string
  targetTab: string
  image: string
  imageAlt: string
  icon: "compress" | "crypto" | "dwt" | "forensic"
}

const STAGES: ProcessStage[] = [
  {
    id: "compress",
    num: "01",
    phase: "Fase 2",
    title: "Kompresi Lossless",
    shortDesc:
      "LZ77 (32 KB) dan Canonical Huffman memangkas ukuran JSON pasien tanpa kehilangan bit.",
    detailTitle: "Mengecilkan rekam medis sebelum dikunci.",
    detailDesc:
      "Pola berulang di JSON pasien (seperti nama field, kode ICD-10, dan daftar obat) dipangkas memakai jendela geser LZ77 32 KB lalu dipadatkan secara deterministik oleh kode prefix-free Canonical Huffman.",
    chip: "1.693 B → 1.201 B",
    ctaLabel: "Uji Kompresi di Tab 1",
    targetTab: "embed",
    image: "/images/card-ehr-tablet.webp",
    imageAlt: "Tablet rekam medis elektronik di ruang konsultasi klinik",
    icon: "compress",
  },
  {
    id: "crypto",
    num: "02",
    phase: "Fase 3",
    title: "Enkripsi AES-256-GCM",
    shortDesc:
      "Derivasi kunci PBKDF2 600.000 iterasi, dibungkus header biner MCVT 90-byte dan AAD.",
    detailTitle: "Mengunci payload dengan autentikasi 128-bit.",
    detailDesc:
      "Passphrase dokter diubah menjadi kunci 256-bit via PBKDF2-HMAC-SHA256 (600.000 iterasi). Header 74-byte diikat sebagai AAD sehingga modifikasi 1 bit saja langsung menggagalkan GCM Auth Tag.",
    chip: "MCVT 90 B · AEAD",
    ctaLabel: "Inspeksi Frame MCVT",
    targetTab: "embed",
    image: "/images/card-security-vault.webp",
    imageAlt: "Render 3D perisai kaca dan lapisan data keamanan klinis",
    icon: "crypto",
  },
  {
    id: "dwt",
    num: "03",
    phase: "Fase 4",
    title: "Sisipkan 2D Haar DWT",
    shortDesc:
      "Bit terenkripsi dimodulasi ke sub-band LH dan HL via QIM; anatomi utama LL 100% utuh.",
    detailTitle: "Menyembunyikan bit di luar area anatomi vital.",
    detailDesc:
      "Citra rontgen dipecah menjadi 4 sub-band frekuensi. Sub-band LL (struktur tulang & organ) tidak disentuh sama sekali; payload masuk ke LH dan HL memakai kuantisasi integer QIM (Δ=4.0) dengan rekonsiliasi paritas HH.",
    chip: "LL 100% Untouched",
    ctaLabel: "Coba Steganografi 2D-DWT",
    targetTab: "embed",
    image: "/images/card-xray-lab.webp",
    imageAlt: "Monitor PACS menampilkan rontgen dada dengan cahaya teal halus",
    icon: "dwt",
  },
  {
    id: "forensic",
    num: "04",
    phase: "Fase 5–6",
    title: "Forensik & Audit WAL",
    shortDesc:
      "Kualitas diuji via PSNR, SSIM, Chi-Square, dan dicatat tanpa plaintext di SQLite WAL.",
    detailTitle: "Membuktikan kualitas klinis & nol kebocoran.",
    detailDesc:
      "Setiap hasil encode dan decode divalidasi secara objektif lewat MSE, PSNR, SSIM, dan uji Chi-Square. Audit Ledger SQLite WAL hanya menyimpan metrik serta hash SHA-256 — tanpa data pasien maupun passphrase.",
    chip: "PSNR 62.2 dB · BER 0%",
    ctaLabel: "Buka Lab Forensik",
    targetTab: "forensics",
    image: "/images/card-forensic-audit.webp",
    imageAlt: "Workstation laboratorium forensik medis dengan dual monitor",
    icon: "forensic",
  },
]

const MCVT_SEGMENTS = [
  { label: "MCVT", bytes: "4B", flex: "col-span-2", isTag: false },
  { label: "Ver", bytes: "2B", flex: "col-span-1", isTag: false },
  { label: "Salt", bytes: "16B", flex: "col-span-2", isTag: false },
  { label: "Nonce", bytes: "12B", flex: "col-span-2", isTag: false },
  { label: "Sizes", bytes: "8B", flex: "col-span-2", isTag: false },
  { label: "Tag", bytes: "16B", flex: "col-span-3", isTag: true },
  { label: "SHA-256 Digest", bytes: "32B", flex: "col-span-12", isTag: false },
]

const BIT_STREAM = [
  "1", "0", "1", "1", "0", "0", "1", "0",
  "0", "1", "1", "0", "1", "0", "0", "1",
]

function StageIcon({
  icon,
  active,
}: {
  icon: ProcessStage["icon"]
  active: boolean
}) {
  const cls = active ? "h-4 w-4 text-[#0BB8B8]" : "h-4 w-4 text-white/55"
  switch (icon) {
    case "compress":
      return <Cpu className={cls} aria-hidden="true" />
    case "crypto":
      return <Lock className={cls} aria-hidden="true" />
    case "dwt":
      return <Layers className={cls} aria-hidden="true" />
    case "forensic":
      return <ShieldCheck className={cls} aria-hidden="true" />
  }
}

function CompressionVisual({ reducedMotion }: { reducedMotion: boolean }) {
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-mono">
          <span className="text-white/65">JSON Mentah (sample_ehr_01)</span>
          <span className="tabular-nums font-semibold text-white">1.693 B</span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <motion.div
            initial={{ scaleX: reducedMotion ? 1 : 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: "left" }}
            className="h-full w-full rounded-full bg-white/35"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-mono">
          <span className="text-[#0BB8B8]">LZ77 + Canonical Huffman</span>
          <span className="tabular-nums font-semibold text-[#0BB8B8]">
            1.201 B (−29.1%)
          </span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <motion.div
            initial={{ scaleX: reducedMotion ? 0.709 : 0 }}
            animate={{ scaleX: 0.709 }}
            transition={{ duration: 0.85, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: "left" }}
            className="h-full w-full rounded-full bg-[#0BB8B8]"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-2">
        {["LZ77 32 KB Window", "Canonical Min-Heap", "Prefix-Free Lossless"].map(
          (chip, i) => (
            <motion.span
              key={chip}
              initial={{ opacity: reducedMotion ? 1 : 0, y: reducedMotion ? 0 : 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.25 + i * 0.08 }}
              className="rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 font-mono text-[10px] text-white/80"
            >
              {chip}
            </motion.span>
          )
        )}
      </div>
    </div>
  )
}

function CryptoVisual({ reducedMotion }: { reducedMotion: boolean }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between font-mono text-[10px] text-white/60">
        <span>STRUKTUR FRAME BINER MCVT (90 BYTE)</span>
        <span className="text-[#0BB8B8]">AAD 74 B · Tag 16 B</span>
      </div>

      <div className="grid grid-cols-12 gap-1.5">
        {MCVT_SEGMENTS.map((seg, i) => (
          <motion.div
            key={seg.label}
            initial={{ opacity: reducedMotion ? 1 : 0, scale: reducedMotion ? 1 : 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.28, delay: i * 0.06 }}
            className={`${seg.flex} rounded-lg border px-2 py-2 text-center font-mono ${
              seg.isTag
                ? "border-rose-400/50 bg-rose-500/15 text-rose-200"
                : "border-[#0BB8B8]/35 bg-[#0BB8B8]/10 text-white"
            }`}
          >
            <span className="block text-[10px] font-semibold leading-tight">
              {seg.label}
            </span>
            <span className="block text-[9px] opacity-75">{seg.bytes}</span>
          </motion.div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 font-mono text-[10px] text-white/70">
        <span className="truncate">
          AES-256-GCM: <span className="text-[#0BB8B8]">8f3a 91c4 e07b 5d21…</span>
        </span>
        <span className="shrink-0 text-emerald-300">PBKDF2 600k×</span>
      </div>
    </div>
  )
}

function DwtVisual({ reducedMotion }: { reducedMotion: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {/* LL Protected */}
      <div className="relative flex flex-col justify-between rounded-xl border border-emerald-400/45 bg-emerald-500/10 p-3.5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-xs font-bold text-emerald-300">LL</span>
          <Lock className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
        </div>
        <div className="mt-4 space-y-1">
          <p className="text-[11px] font-semibold text-emerald-200">
            100% Untouched
          </p>
          <p className="text-[10px] text-emerald-200/75">
            Anatomi utama rontgen
          </p>
        </div>
      </div>

      {/* HL Embedding */}
      <div className="rounded-xl border border-[#0BB8B8]/45 bg-[#0BB8B8]/10 p-3.5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-xs font-bold text-[#0BB8B8]">HL</span>
          <span className="font-mono text-[9px] text-white/70">QIM Δ=4.0</span>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1">
          {BIT_STREAM.slice(0, 8).map((bit, i) => (
            <motion.span
              key={`hl-${i}`}
              animate={
                reducedMotion
                  ? undefined
                  : { opacity: [0.45, 1, 0.45] }
              }
              transition={{
                duration: 1.8,
                repeat: Infinity,
                delay: i * 0.14,
              }}
              className="rounded bg-[#0BB8B8]/25 py-0.5 text-center font-mono text-[10px] font-semibold text-[#0BB8B8]"
            >
              {bit}
            </motion.span>
          ))}
        </div>
      </div>

      {/* LH Embedding */}
      <div className="rounded-xl border border-[#0BB8B8]/45 bg-[#0BB8B8]/10 p-3.5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-xs font-bold text-[#0BB8B8]">LH</span>
          <span className="font-mono text-[9px] text-white/70">10.328 bit</span>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1">
          {BIT_STREAM.slice(8, 16).map((bit, i) => (
            <motion.span
              key={`lh-${i}`}
              animate={
                reducedMotion
                  ? undefined
                  : { opacity: [0.45, 1, 0.45] }
              }
              transition={{
                duration: 1.8,
                repeat: Infinity,
                delay: 0.25 + i * 0.14,
              }}
              className="rounded bg-[#0BB8B8]/25 py-0.5 text-center font-mono text-[10px] font-semibold text-[#0BB8B8]"
            >
              {bit}
            </motion.span>
          ))}
        </div>
      </div>

      {/* HH Parity */}
      <div className="flex flex-col justify-between rounded-xl border border-white/15 bg-white/[0.04] p-3.5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-xs font-bold text-white/80">HH</span>
          <span className="font-mono text-[9px] text-white/55">mod-4</span>
        </div>
        <div className="mt-4 space-y-1">
          <p className="text-[11px] font-semibold text-white/85">
            Rekonsiliasi Paritas
          </p>
          <p className="text-[10px] text-white/55">Detail diagonal halus</p>
        </div>
      </div>
    </div>
  )
}

function ForensicVisual({ reducedMotion }: { reducedMotion: boolean }) {
  const meters = [
    { label: "PSNR (Target ≥ 40 dB)", value: "62.20 dB", pct: 92 },
    { label: "SSIM (Target ≥ 0.990)", value: "0.9994", pct: 99 },
    { label: "BER Lossless", value: "0.00%", pct: 100 },
  ]

  return (
    <div className="space-y-3.5">
      {meters.map((m, i) => (
        <div key={m.label} className="space-y-1">
          <div className="flex items-center justify-between font-mono text-[11px]">
            <span className="text-white/70">{m.label}</span>
            <span className="tabular-nums font-semibold text-emerald-300">
              {m.value}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <motion.div
              initial={{ scaleX: reducedMotion ? m.pct / 100 : 0 }}
              animate={{ scaleX: m.pct / 100 }}
              transition={{
                duration: 0.65,
                delay: i * 0.1,
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{ transformOrigin: "left" }}
              className="h-full w-full rounded-full bg-emerald-400"
            />
          </div>
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-[10px]">
        <span className="inline-flex items-center gap-1.5 font-mono text-[#0BB8B8]">
          <Database className="h-3.5 w-3.5" aria-hidden="true" />
          SQLite WAL: Zero-Plaintext
        </span>
        <span className="font-mono text-white/65">
          χ² LOLOS · SHA-256 Only
        </span>
      </div>
    </div>
  )
}

interface InteractiveProcessSectionProps {
  onSelectTab: (tab: string) => void
}

export function InteractiveProcessSection({
  onSelectTab,
}: InteractiveProcessSectionProps) {
  const sectionRef = useRef<HTMLElement>(null)
  const prefersReduced = Boolean(useReducedMotion())
  const isInView = useInView(sectionRef, { amount: 0.25 })

  const [activeStep, setActiveStep] = useState(0)
  const [isAutoPlaying, setIsAutoPlaying] = useState(true)
  const [cycleKey, setCycleKey] = useState(0)

  const shouldRunTimer = isAutoPlaying && isInView && !prefersReduced

  useEffect(() => {
    if (!shouldRunTimer) return
    const timer = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % STAGES.length)
      setCycleKey((k) => k + 1)
    }, AUTO_CYCLE_MS)
    return () => window.clearInterval(timer)
  }, [shouldRunTimer])

  const selectStep = (idx: number, pauseAuto = true) => {
    const wrapped = (idx + STAGES.length) % STAGES.length
    setActiveStep(wrapped)
    setCycleKey((k) => k + 1)
    if (pauseAuto) setIsAutoPlaying(false)
  }

  const current = STAGES[activeStep]

  return (
    <section
      id="cara-kerja"
      ref={sectionRef}
      className="relative scroll-mt-20 overflow-hidden bg-[#0A1520] py-20 text-white"
    >
      {/* Subtle atmospheric teal top spotlight */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(11,184,184,0.12),transparent_70%)]"
        aria-hidden="true"
      />

      <div className="dentora-container relative z-10">
        {/* Heading */}
        <div className="mx-auto mb-10 max-w-[640px] text-center">
          <p className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-[#0BB8B8]">
            Cara Kerja
          </p>
          <SplitWordHeading
            as="h2"
            className="font-display mt-3 text-[clamp(1.9rem,3.2vw,2.85rem)] font-bold leading-[1.15] tracking-[-0.015em] text-white"
            segments={[
              { text: "Empat tahap" },
              {
                text: "perlindungan data medis.",
                className: "italic text-[#0BB8B8]",
              },
            ]}
          />

          {/* Interactive 1 > 2 > 3 > 4 Step Jumper & Playback Bar */}
          <div className="mt-7 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/10 bg-white/[0.04] p-1.5">
            <button
              type="button"
              onClick={() => setIsAutoPlaying((prev) => !prev)}
              aria-label={isAutoPlaying ? "Jeda animasi otomatis" : "Putar animasi otomatis"}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 text-[11px] font-semibold text-white/85 transition-colors hover:border-[#0BB8B8]/50 hover:text-white"
            >
              {shouldRunTimer ? (
                <>
                  <Pause className="h-3 w-3 text-[#0BB8B8]" aria-hidden="true" />
                  Jeda
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 text-[#0BB8B8]" aria-hidden="true" />
                  Auto-Play
                </>
              )}
            </button>

            <div className="flex items-center gap-1" role="tablist" aria-label="Pilih tahap cara kerja">
              {STAGES.map((stage, idx) => {
                const isActive = idx === activeStep
                return (
                  <div key={stage.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => selectStep(idx)}
                      className={`relative h-8 rounded-full px-3 font-mono text-xs font-semibold transition-colors ${
                        isActive ? "text-[#060C14]" : "text-white/65 hover:text-white"
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="process-step-pill"
                          transition={{ type: "spring", stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-full bg-[#0BB8B8]"
                        />
                      )}
                      <span className="relative z-10">{stage.num}</span>
                    </button>
                    {idx < STAGES.length - 1 && (
                      <ChevronRight
                        className={`h-3.5 w-3.5 transition-colors ${
                          idx < activeStep ? "text-[#0BB8B8]" : "text-white/25"
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                )
              })}
            </div>

            <div className="flex items-center gap-1 pl-1">
              <button
                type="button"
                onClick={() => selectStep(activeStep - 1)}
                aria-label="Tahap sebelumnya"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-white/75 transition-colors hover:border-[#0BB8B8]/50 hover:text-white"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => selectStep(activeStep + 1)}
                aria-label="Tahap berikutnya"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-white/75 transition-colors hover:border-[#0BB8B8]/50 hover:text-white"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Interactive 01 > 02 > 03 > 04 Card Pipeline */}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-7">
          {STAGES.map((step, idx) => {
            const isActive = idx === activeStep
            const isPassed = idx < activeStep

            return (
              <div key={step.id} className="relative flex">
                {/* Animated '>' Flow Connector between desktop cards */}
                {idx < STAGES.length - 1 && (
                  <div
                    className="pointer-events-none absolute -right-[22px] top-1/2 z-20 hidden -translate-y-1/2 items-center justify-center lg:flex"
                    aria-hidden="true"
                  >
                    <motion.span
                      animate={
                        isActive && !prefersReduced
                          ? { x: [0, 4, 0], opacity: [0.55, 1, 0.55] }
                          : { x: 0, opacity: isPassed ? 0.9 : 0.3 }
                      }
                      transition={
                        isActive && !prefersReduced
                          ? { duration: 1.2, repeat: Infinity, ease: "easeInOut" }
                          : { duration: 0.25 }
                      }
                      className={`flex h-6 w-6 items-center justify-center rounded-full border bg-[#0A1520] ${
                        isActive || isPassed
                          ? "border-[#0BB8B8] text-[#0BB8B8]"
                          : "border-white/20 text-white/40"
                      }`}
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </motion.span>
                  </div>
                )}

                <motion.button
                  type="button"
                  onClick={() => selectStep(idx)}
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ duration: 0.18 }}
                  className={`group relative flex w-full flex-col overflow-hidden rounded-2xl border p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8] ${
                    isActive
                      ? "border-[#0BB8B8]/70 bg-white/[0.07]"
                      : isPassed
                        ? "border-white/20 bg-white/[0.04] hover:border-[#0BB8B8]/40"
                        : "border-white/[0.08] bg-white/[0.03] hover:border-white/25"
                  }`}
                >
                  {/* Shared-layout glowing border highlight on active step */}
                  {isActive && (
                    <motion.span
                      layoutId="process-active-card-ring"
                      transition={{ type: "spring", stiffness: 360, damping: 30 }}
                      className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-[#0BB8B8]/60"
                      aria-hidden="true"
                    />
                  )}

                  {/* Top subtle spotlight */}
                  {isActive && (
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-[linear-gradient(180deg,rgba(11,184,184,0.14),transparent)]"
                      aria-hidden="true"
                    />
                  )}

                  <div className="relative z-10 flex w-full items-start justify-between">
                    <span
                      className={`font-display tabular-nums text-[2.4rem] font-bold leading-none tracking-[-0.03em] transition-colors ${
                        isActive ? "text-[#0BB8B8]/40" : "text-white/[0.12]"
                      }`}
                      aria-hidden="true"
                    >
                      {step.num}
                    </span>
                    <StageIcon icon={step.icon} active={isActive} />
                  </div>

                  {/* Dentora-style Stage Thumbnail */}
                  <div className="relative z-10 mt-3.5 h-[116px] w-full overflow-hidden rounded-xl border border-white/10 bg-[#060C14]">
                    <img
                      src={step.image}
                      alt={step.imageAlt}
                      width={900}
                      height={600}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover opacity-90 transition-transform duration-300 ease-out group-hover:scale-105"
                    />
                  </div>

                  <div className="relative z-10 mb-2 mt-4 flex items-center gap-2.5">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[0.68rem] font-bold transition-colors ${
                        isActive || isPassed
                          ? "bg-[#0BB8B8] text-[#060C14]"
                          : "bg-white/10 text-white/75"
                      }`}
                    >
                      {step.num}
                    </span>
                    <h3 className="text-[0.94rem] font-bold text-white">
                      {step.title}
                    </h3>
                  </div>

                  <p className="relative z-10 flex-1 text-[0.82rem] leading-relaxed text-white/70">
                    {step.shortDesc}
                  </p>

                  <div className="relative z-10 mt-4 flex items-center justify-between pt-3 border-t border-white/[0.08]">
                    <span className="font-mono text-[10px] font-medium text-[#0BB8B8]">
                      {step.chip}
                    </span>
                    <span className="font-mono text-[10px] text-white/45">
                      {step.phase}
                    </span>
                  </div>

                  {/* Animated Auto-Advance Progress Line */}
                  {isActive && (
                    <span
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-white/10"
                      aria-hidden="true"
                    >
                      <motion.span
                        key={`${activeStep}-${cycleKey}-${shouldRunTimer ? "play" : "pause"}`}
                        initial={{ scaleX: shouldRunTimer ? 0 : 1 }}
                        animate={{ scaleX: 1 }}
                        transition={
                          shouldRunTimer
                            ? { duration: AUTO_CYCLE_MS / 1000, ease: "linear" }
                            : { duration: 0.25 }
                        }
                        style={{ transformOrigin: "left" }}
                        className="block h-full w-full bg-[#0BB8B8]"
                      />
                    </span>
                  )}
                </motion.button>
              </div>
            )
          })}
        </div>

        {/* Live Interactive Stage Visualizer Panel */}
        <div className="mt-7 rounded-2xl border border-white/10 bg-[#060C14]/90 p-6 sm:p-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: prefersReduced ? 1 : 0, y: prefersReduced ? 0 : 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: prefersReduced ? 1 : 0, y: prefersReduced ? 0 : -10 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="grid min-h-[220px] grid-cols-1 items-center gap-8 lg:grid-cols-12"
            >
              {/* Stage Narrative */}
              <div className="space-y-4 lg:col-span-6">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="rounded-full border border-[#0BB8B8]/40 bg-[#0BB8B8]/15 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#0BB8B8]">
                    Tahap {current.num} · {current.phase}
                  </span>
                  <span className="font-mono text-[11px] text-white/50">
                    Langkah {activeStep + 1} dari {STAGES.length}
                  </span>
                </div>

                <h3 className="font-display text-2xl font-bold leading-snug text-white sm:text-[1.7rem]">
                  {current.detailTitle}
                </h3>

                <p className="max-w-xl text-sm leading-relaxed text-white/70">
                  {current.detailDesc}
                </p>

                <Button
                  type="button"
                  onClick={() => onSelectTab(current.targetTab)}
                  className="h-10 rounded-full bg-[#0BB8B8] px-5 text-xs font-bold text-[#060C14] transition-colors hover:bg-[#19CCCC]"
                >
                  {current.ctaLabel}
                  <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>

              {/* Animated Micro-Visualization */}
              <div className="lg:col-span-6">
                <div className="rounded-xl border border-white/10 bg-[#0A1520] p-5">
                  {current.id === "compress" && (
                    <CompressionVisual reducedMotion={prefersReduced} />
                  )}
                  {current.id === "crypto" && (
                    <CryptoVisual reducedMotion={prefersReduced} />
                  )}
                  {current.id === "dwt" && (
                    <DwtVisual reducedMotion={prefersReduced} />
                  )}
                  {current.id === "forensic" && (
                    <ForensicVisual reducedMotion={prefersReduced} />
                  )}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  )
}

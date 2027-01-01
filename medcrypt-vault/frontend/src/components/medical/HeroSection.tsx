import { ArrowRight, FlaskConical, Lock, ShieldCheck } from "lucide-react"

import { Button } from "@/components/ui/button"

interface HeroSectionProps {
  onStartEmbed: () => void
  onOpenForensics: () => void
  capacityText: string
  delta: number
}

const VERIFIED_METRICS = [
  { label: "Target PSNR", value: "≥ 40 dB", note: "Kualitas klinis" },
  { label: "Target SSIM", value: "≥ 0.990", note: "Struktur utuh" },
  { label: "Bit Error Rate", value: "0.00%", note: "Lossless PNG" },
  { label: "KDF Iterasi", value: "600.000×", note: "PBKDF2-SHA256" },
]

const WORKFLOW_STEPS = [
  {
    num: "01",
    title: "Kompresi LZ77 + Huffman",
    desc: "Memperkecil ukuran rekam medis JSON secara lossless sebelum proses penguncian kriptografi.",
  },
  {
    num: "02",
    title: "Enkripsi AES-256-GCM",
    desc: "Kunci PBKDF2 600.000 iterasi, tag autentikasi 128-bit, dan header biner MCVT 90-byte.",
  },
  {
    num: "03",
    title: "Sisipkan 2D Haar DWT",
    desc: "Bit terenkripsi disisipkan ke sub-band LH dan HL; area anatomi utama LL 100% utuh.",
  },
  {
    num: "04",
    title: "Forensik & Audit Ledger",
    desc: "Verifikasi PSNR, SSIM, uji Chi-Square, SHA-256, dan log SQLite WAL tanpa plaintext.",
  },
]

export function HeroSection({
  onStartEmbed,
  onOpenForensics,
  capacityText,
  delta,
}: HeroSectionProps) {
  return (
    <div id="top" className="w-full">
      {/* Full-Bleed Dark Atmospheric Clinical Hero */}
      <section className="hero-radiology-surface border-b border-slate-800/80 text-slate-100">
        <div className="mx-auto w-full max-w-7xl px-4 pb-10 pt-10 sm:px-6 sm:pb-12 sm:pt-14">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left Column: Plain Clinical Headline & CTAs */}
            <div className="space-y-6 lg:col-span-7">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[#2DD4BF]">
                PACS Steganography Workstation · AES-256-GCM + 2D Haar DWT
              </p>

              <h1 className="max-w-2xl text-3xl font-extrabold leading-[1.1] tracking-[-0.03em] text-white sm:text-5xl">
                Sembunyikan rekam medis rahasia di dalam foto rontgen.
              </h1>

              <p className="max-w-[58ch] text-sm leading-relaxed text-slate-300 sm:text-base">
                MedCrypt-Vault mengecilkan data pasien dengan kompresi lossless,
                menguncinya memakai AES-256-GCM, lalu menyisipkannya ke domain
                frekuensi LH dan HL sehingga gambar diagnosis tetap utuh untuk
                dokter.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  type="button"
                  onClick={onStartEmbed}
                  className="h-11 rounded-full bg-[#14B8A6] px-6 text-sm font-semibold text-slate-950 shadow-lg shadow-teal-950/50 transition-colors hover:bg-[#0D9488] hover:text-white"
                >
                  Mulai Enkripsi &amp; Sisipkan
                  <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={onOpenForensics}
                  className="h-11 rounded-full border-slate-700 bg-transparent px-5 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800/70 hover:text-white"
                >
                  <FlaskConical
                    className="mr-2 h-4 w-4 text-[#2DD4BF]"
                    aria-hidden="true"
                  />
                  Buka Lab Forensik
                </Button>
              </div>
            </div>

            {/* Right Column: Clean Framed Radiology Preview */}
            <div className="lg:col-span-5">
              <div className="mx-auto max-w-sm rounded-2xl border border-slate-800 bg-[#0D1524] p-3">
                <div className="overflow-hidden rounded-xl bg-[#020617]">
                  <img
                    src="/chest_xray_512.png"
                    alt="Pratinjau citra rontgen dada Chest X-Ray pada MedCrypt-Vault"
                    className="mx-auto aspect-square w-full max-h-[290px] object-cover"
                  />
                </div>

                {/* Only 2 understated verified telemetry readouts */}
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <div className="rounded-lg border border-slate-800 bg-[#080E1A] px-3 py-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-medium text-slate-400">
                      <ShieldCheck
                        className="h-3.5 w-3.5 text-emerald-400"
                        aria-hidden="true"
                      />
                      Sub-band LL
                    </span>
                    <span className="mt-0.5 block font-mono text-xs font-semibold text-emerald-300">
                      100% Untouched
                    </span>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#080E1A] px-3 py-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-medium text-slate-400">
                      <Lock
                        className="h-3.5 w-3.5 text-[#2DD4BF]"
                        aria-hidden="true"
                      />
                      QIM LH + HL
                    </span>
                    <span className="tabular-nums mt-0.5 block font-mono text-xs font-semibold text-slate-100">
                      {capacityText} · Δ={delta}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Integrated Verified 4-Metric Bar */}
          <div className="mt-10 grid grid-cols-2 gap-4 border-t border-slate-800 pt-7 sm:grid-cols-4 sm:gap-6">
            {VERIFIED_METRICS.map((metric) => (
              <div key={metric.label} className="space-y-1">
                <p className="text-[11px] font-medium text-slate-400">
                  {metric.label}
                </p>
                <p className="tabular-nums font-mono text-xl font-semibold tracking-tight text-white sm:text-2xl">
                  {metric.value}
                </p>
                <p className="text-[11px] text-slate-500">{metric.note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Flat Editorial 4-Step Pipeline Strip */}
      <section className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-[#091120]">
        <div className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-6">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold tracking-[-0.01em] text-slate-900 dark:text-slate-100">
              Alur pemrosesan 4 tahap
            </h2>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Zero-Plaintext · Fail-Closed Verification
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-slate-200 dark:lg:divide-slate-800">
            {WORKFLOW_STEPS.map((step, idx) => (
              <div
                key={step.num}
                className={`space-y-1.5 ${
                  idx === 0
                    ? "lg:pr-6"
                    : idx === WORKFLOW_STEPS.length - 1
                      ? "lg:pl-6"
                      : "lg:px-6"
                }`}
              >
                <span className="tabular-nums font-mono text-xs font-semibold text-[#0F766E] dark:text-[#2DD4BF]">
                  {step.num}
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {step.title}
                </h3>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}

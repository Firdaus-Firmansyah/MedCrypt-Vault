import {
  ArrowRight,
  Lock,
  Play,
  ShieldCheck,
  Sparkles,
} from "lucide-react"

import { Button } from "@/components/ui/button"

interface HeroSectionProps {
  onStartEmbed: () => void
  onOpenForensics: () => void
  capacityText: string
  delta: number
}

const WORKFLOW_STEPS = [
  {
    num: "01",
    title: "Kompresi Rekam Medis",
    desc: "LZ77 (32 KB) + Canonical Huffman memangkas ukuran JSON pasien tanpa kehilangan bit.",
    accent: "border-b-[#F59E0B]",
    numColor: "text-[#0F172A]",
  },
  {
    num: "02",
    title: "Enkripsi AES-256-GCM",
    desc: "Derivasi kunci PBKDF2 600.000 iterasi dengan frame biner MCVT 90-byte dan AAD.",
    accent: "border-b-[#4F46E5]",
    numColor: "text-[#0F172A]",
  },
  {
    num: "03",
    title: "Sisipkan ke 2D-DWT",
    desc: "Modulasi QIM pada sub-band frekuensi LH & HL; anatomi vital pada LL 100% aman.",
    accent: "border-b-[#0D9488]",
    numColor: "text-[#0F172A]",
  },
  {
    num: "04",
    title: "Verifikasi Forensik",
    desc: "Validasi integritas SHA-256, PSNR ≥ 40 dB, SSIM ≥ 0.990, dan Chi-Square.",
    accent: "border-b-[#059669]",
    numColor: "text-[#0F172A]",
  },
]

export function HeroSection({
  onStartEmbed,
  onOpenForensics,
  capacityText,
  delta,
}: HeroSectionProps) {
  return (
    <section className="space-y-8">
      {/* Clean Refera-inspired Editorial Hero */}
      <div className="overflow-hidden rounded-3xl border border-[#CBD5E1] bg-white shadow-[0_12px_36px_-16px_rgba(15,23,42,0.12)] dark:border-slate-800 dark:bg-[#0D1526]">
        <div className="grid grid-cols-1 items-center gap-8 p-6 sm:p-10 lg:grid-cols-12">
          {/* Left Copy */}
          <div className="space-y-5 lg:col-span-7">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F5F4] px-3 py-1 text-[11px] font-bold text-[#0F766E] dark:bg-teal-500/15 dark:text-teal-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Medical PACS Security Workstation
            </span>

            <h2 className="text-3xl font-extrabold leading-[1.12] tracking-[-0.03em] text-[#0F172A] sm:text-4xl lg:text-[42px] dark:text-white">
              Semua data medis{" "}
              <span className="text-[#4F46E5] dark:text-indigo-400">
                aman di satu tempat
              </span>
            </h2>

            <p className="max-w-xl text-sm leading-relaxed text-[#475569] sm:text-base dark:text-slate-300">
              Kompres rekam medis elektronik, enkripsi dengan{" "}
              <strong className="font-semibold text-[#0F172A] dark:text-white">
                AES-256-GCM
              </strong>
              , lalu sembunyikan langsung di dalam citra radiologi menggunakan
              transformasi{" "}
              <strong className="font-semibold text-[#0F172A] dark:text-white">
                2D-DWT Haar
              </strong>{" "}
              tanpa merusak kualitas diagnosa.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                type="button"
                onClick={onStartEmbed}
                className="h-11 rounded-xl bg-[#4F46E5] px-5 text-sm font-bold text-white shadow-md shadow-indigo-600/25 transition-all hover:bg-[#4338CA]"
              >
                Mulai Secure &amp; Embed
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={onOpenForensics}
                className="h-11 rounded-xl border-[#CBD5E1] bg-white px-5 text-sm font-semibold text-[#0F172A] hover:bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <Play className="mr-2 h-3.5 w-3.5 text-[#0D9488]" aria-hidden="true" />
                Lihat Lab Forensik
              </Button>
            </div>
          </div>

          {/* Right Clean Visual Preview */}
          <div className="relative lg:col-span-5">
            <div className="relative mx-auto max-w-sm rounded-2xl border border-[#E2E8F0] bg-[#EEF2F6] p-4 dark:border-slate-700 dark:bg-slate-900/70">
              <div className="overflow-hidden rounded-xl bg-[#020617] p-2 shadow-lg">
                <img
                  src="/chest_xray_512.png"
                  alt="Pratinjau citra radiologi MedCrypt-Vault"
                  className="mx-auto aspect-square w-full max-h-[240px] rounded-lg object-cover opacity-95"
                />
              </div>

              {/* Floating clean status chips inspired by Refera UI */}
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <div className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 shadow-sm dark:border-slate-700 dark:bg-[#0D1526]">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#059669] dark:bg-emerald-500/15 dark:text-emerald-300">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-medium text-[#475569]">
                      Kualitas LL
                    </p>
                    <p className="tabular-nums text-xs font-bold text-[#059669] dark:text-emerald-300">
                      100% Untouched
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 shadow-sm dark:border-slate-700 dark:bg-[#0D1526]">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-[#4F46E5] dark:bg-indigo-500/15 dark:text-indigo-300">
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-medium text-[#475569]">
                      Kapasitas LH+HL
                    </p>
                    <p className="tabular-nums text-xs font-bold text-[#0F172A] dark:text-white">
                      {capacityText} • Δ={delta}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Refera-style Numbered 01–04 "Cara Kerja" Card Strip */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold tracking-[-0.02em] text-[#0F172A] dark:text-white">
            Cara kerja pipeline
          </h3>
          <span className="text-xs font-medium text-[#475569]">
            4 tahap terverifikasi • BER 0.00%
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((step) => (
            <div
              key={step.num}
              className={`rounded-2xl border border-[#E2E8F0] border-b-[3px] bg-white p-5 shadow-[0_4px_16px_-6px_rgba(15,23,42,0.08)] transition-transform duration-200 hover:-translate-y-0.5 dark:border-slate-800 dark:bg-[#0D1526] ${step.accent}`}
            >
              <span
                className={`tabular-nums text-xl font-extrabold tracking-tight ${step.numColor} dark:text-white`}
              >
                {step.num}
              </span>
              <h4 className="mt-2 text-sm font-bold text-[#0F172A] dark:text-white">
                {step.title}
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-[#475569] dark:text-slate-300">
                {step.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

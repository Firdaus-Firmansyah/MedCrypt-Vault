import { ArrowRight } from "lucide-react"

import { Button } from "@/components/ui/button"

interface HeroSectionProps {
  activeTab: string
  onSelectTab: (tab: string) => void
  onStartEmbed: () => void
  onOpenForensics: () => void
  capacityText: string
  delta: number
}

const PROGRESS_STEPS = [
  { id: "embed", num: "01", label: "Enkripsi & Sisipkan" },
  { id: "extract", num: "02", label: "Ekstrak & Pulihkan" },
  { id: "forensics", num: "03", label: "Lab Forensik" },
  { id: "audit", num: "04", label: "Audit Ledger" },
]

export function HeroSection({
  activeTab,
  onSelectTab,
  onStartEmbed,
  onOpenForensics,
  capacityText,
  delta,
}: HeroSectionProps) {
  const tags = [
    "LZ77 + Canonical Huffman",
    "AES-256-GCM AEAD",
    `2D Haar DWT (Δ=${delta})`,
    "Header MCVT 90 B",
    `Kapasitas ${capacityText}`,
    "Uji Chi-Square χ²",
  ]

  return (
    <div id="top" className="w-full">
      {/* Dentora Section 02 — Full-Bleed Dark Photo Hero */}
      <section className="relative flex min-h-[82vh] items-end overflow-hidden bg-[#060C14] lg:min-h-[88vh]">
        <img
          src="/images/hero-radiology.jpg"
          alt="Radiolog memeriksa citra rontgen dada pada workstation PACS gelap"
          className="absolute inset-0 z-0 h-full w-full object-cover object-center"
        />

        {/* Exact Dentora 2-layer directional + bottom fade overlay */}
        <div
          className="dentora-hero-overlay pointer-events-none absolute inset-0 z-[1]"
          aria-hidden="true"
        />

        <div className="dentora-container relative z-10 pb-14 pt-32 sm:pb-16">
          {/* Badge Pill */}
          <div className="animate-dentora-up mb-7 inline-flex items-center gap-2 rounded-full border border-[#0BB8B8]/35 bg-[#0BB8B8]/15 px-4 py-1.5">
            <span
              className="h-1.5 w-1.5 rounded-full bg-[#0BB8B8]"
              aria-hidden="true"
            />
            <span className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-[#0BB8B8]">
              Medical PACS Security · FTII UHAMKA
            </span>
          </div>

          {/* Massive Editorial Display Headline */}
          <h1
            className="animate-dentora-up mb-6 max-w-[640px] text-[clamp(2.65rem,5.4vw,4.9rem)] font-extrabold leading-[1.01] tracking-[-0.03em] text-white"
            style={{ animationDelay: "80ms" }}
          >
            Proteksi
            <br />
            Rekam Medis
            <br />
            <span className="text-[#0BB8B8]">Tanpa Jejak.</span>
          </h1>

          {/* Light-Weight Subline */}
          <p
            className="animate-dentora-up mb-9 max-w-[440px] text-[0.94rem] font-light leading-[1.75] text-white/70"
            style={{ animationDelay: "160ms" }}
          >
            Kompresi lossless LZ77 + Huffman, enkripsi AES-256-GCM, dan
            steganografi 2D Haar DWT langsung di dalam foto rontgen — menjaga
            kualitas diagnostik sub-band LL 100% utuh.
          </p>

          {/* Pill CTA Row */}
          <div
            className="animate-dentora-up mb-11 flex flex-wrap items-center gap-5"
            style={{ animationDelay: "240ms" }}
          >
            <Button
              type="button"
              onClick={onStartEmbed}
              className="h-12 shrink-0 whitespace-nowrap rounded-full bg-[#0BB8B8] px-8 text-[0.84rem] font-bold text-[#060C14] transition-colors hover:bg-[#19CCCC]"
            >
              Mulai Enkripsi
              <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" />
            </Button>

            <button
              type="button"
              onClick={onOpenForensics}
              className="text-[0.84rem] font-normal text-white/75 underline-offset-4 transition-colors hover:text-[#0BB8B8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8]"
            >
              Atau Buka Lab Forensik
            </button>
          </div>

          {/* Signature Dentora Translucent Tag Pills */}
          <div
            className="animate-dentora-up flex flex-wrap gap-2.5"
            style={{ animationDelay: "320ms" }}
          >
            {tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-white/15 bg-white/[0.08] px-4 py-1.5 font-mono text-[0.7rem] font-medium text-white/80"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Dentora Section 03 — White Interactive 4-Step Progress Bar */}
      <nav
        aria-label="Tahapan workstation MedCrypt-Vault"
        className="border-b border-[#DDE4EE] bg-white dark:border-slate-800 dark:bg-[#0A1520]"
      >
        <div className="dentora-container grid grid-cols-2 md:grid-cols-4">
          {PROGRESS_STEPS.map((step, idx) => {
            const active = activeTab === step.id
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => onSelectTab(step.id)}
                className={`group flex items-center gap-2.5 border-b-2 px-4 py-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0BB8B8] md:px-6 ${
                  idx < 3
                    ? "md:border-r md:border-r-[#DDE4EE] dark:md:border-r-slate-800"
                    : ""
                } ${
                  idx % 2 === 0
                    ? "border-r border-r-[#DDE4EE] md:border-r-[#DDE4EE] dark:border-r-slate-800"
                    : ""
                } ${
                  active
                    ? "border-b-[#0BB8B8] text-[#0A1520] dark:text-white"
                    : "border-b-transparent text-[#5B6D82] hover:text-[#0A1520] dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                <span
                  className={`tabular-nums font-mono text-[0.72rem] font-semibold ${
                    active
                      ? "text-[#066E6E] dark:text-[#0BB8B8]"
                      : "text-[#5B6D82]/80 group-hover:text-[#066E6E] dark:text-slate-500 dark:group-hover:text-[#0BB8B8]"
                  }`}
                >
                  {step.num}
                </span>
                <span
                  className={`truncate text-[0.74rem] tracking-[0.02em] ${
                    active ? "font-bold" : "font-medium"
                  }`}
                >
                  {step.label}
                </span>
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}

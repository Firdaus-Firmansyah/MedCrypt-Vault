import { ArrowRight } from "lucide-react"
import { motion } from "motion/react"

import { SplitWordHeading } from "@/components/motion/SplitWordHeading"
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
          src="/images/hero-radiology.webp"
          alt="Radiolog memeriksa citra rontgen dada pada workstation PACS gelap"
          width={1600}
          height={900}
          fetchPriority="high"
          className="absolute inset-0 z-0 h-full w-full object-cover object-center"
        />

        {/* Exact Dentora 2-layer directional + bottom fade overlay */}
        <div
          className="dentora-hero-overlay pointer-events-none absolute inset-0 z-[1]"
          aria-hidden="true"
        />

        <div className="dentora-container relative z-10 pb-14 pt-32 sm:pb-16">
          {/* Badge Pill */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="mb-7 inline-flex items-center gap-2 rounded-full border border-[#0BB8B8]/35 bg-[#0BB8B8]/15 px-4 py-1.5"
          >
            <span
              className="h-1.5 w-1.5 rounded-full bg-[#0BB8B8]"
              aria-hidden="true"
            />
            <span className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-[#0BB8B8]">
              Medical PACS Security · FTII UHAMKA
            </span>
          </motion.div>

          {/* Editorial PT Serif Display Headline with GSAP word-by-word reveal */}
          <SplitWordHeading
            as="h1"
            triggerOnMount
            delay={0.08}
            className="font-display mb-6 max-w-[680px] text-[clamp(2.75rem,5.4vw,4.95rem)] font-bold leading-[1.04] tracking-[-0.02em] text-white"
            segments={[
              { text: "Proteksi", lineBreakAfter: true },
              { text: "Rekam Medis", lineBreakAfter: true },
              { text: "Tanpa Jejak.", className: "italic text-[#0BB8B8]" },
            ]}
          />

          {/* Cabin Body Subline */}
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.52, delay: 0.34, ease: [0.22, 1, 0.36, 1] }}
            className="mb-9 max-w-[460px] text-[0.98rem] font-normal leading-[1.7] text-white/75"
          >
            Kompresi lossless LZ77 + Huffman, enkripsi AES-256-GCM, dan
            steganografi 2D Haar DWT langsung di dalam foto rontgen — menjaga
            kualitas diagnostik sub-band LL 100% utuh.
          </motion.p>

          {/* Pill CTA Row */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.44, ease: [0.22, 1, 0.36, 1] }}
            className="mb-11 flex flex-wrap items-center gap-5"
          >
            <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}>
              <Button
                type="button"
                onClick={onStartEmbed}
                className="h-12 shrink-0 whitespace-nowrap rounded-full bg-[#0BB8B8] px-8 text-[0.86rem] font-bold text-[#060C14] transition-colors hover:bg-[#19CCCC]"
              >
                Mulai Enkripsi
                <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" />
              </Button>
            </motion.div>

            <button
              type="button"
              onClick={onOpenForensics}
              className="text-[0.86rem] font-medium text-white/75 underline-offset-4 transition-colors hover:text-[#0BB8B8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8]"
            >
              Atau Buka Lab Forensik
            </button>
          </motion.div>

          {/* Signature Dentora Translucent Tag Pills */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.56, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-wrap gap-2.5"
          >
            {tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-white/15 bg-white/[0.08] px-4 py-1.5 font-mono text-[0.7rem] font-medium text-white/80 transition-colors hover:border-[#0BB8B8]/40 hover:bg-white/[0.12]"
              >
                {tag}
              </span>
            ))}
          </motion.div>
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
                  className={`truncate text-[0.76rem] tracking-[0.015em] ${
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

import { useState } from "react"
import { ArrowRight, CheckCircle2, Image as ImageIcon, Layers } from "lucide-react"

import { ExplodedStego3D } from "@/components/motion/ExplodedStego3D"
import { SplitWordHeading } from "@/components/motion/SplitWordHeading"
import { Tilt3DCard } from "@/components/motion/Tilt3DCard"
import { Button } from "@/components/ui/button"

const HIGHLIGHTS = [
  "Sub-band LL 100% utuh",
  "PBKDF2 600.000 iterasi",
  "Header MCVT 90 B + AAD",
  "Lossless BER 0.00%",
  "Lolos Chi-Square (p > 0.05)",
  "Audit Zero-Plaintext",
]

interface WhyMedCryptSectionProps {
  onStartEmbed: () => void
}

export function WhyMedCryptSection({ onStartEmbed }: WhyMedCryptSectionProps) {
  const [viewMode, setViewMode] = useState<"3d" | "photo">("3d")

  return (
    <section
      id="arsitektur-3d"
      className="scroll-mt-20 bg-[#EEF2F7] py-20 dark:bg-[#0A1520]"
    >
      <div className="dentora-container">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Narrative & Verified Checklist */}
          <div className="space-y-6 lg:col-span-5">
            <div>
              <p className="mb-3 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-[#066E6E] dark:text-[#0BB8B8]">
                Arsitektur Berlapis 3D
              </p>
              <SplitWordHeading
                as="h2"
                className="font-display text-[clamp(1.75rem,3vw,2.55rem)] font-bold leading-[1.18] tracking-[-0.015em] text-[#0A1520] dark:text-white"
                segments={[
                  { text: "Mengapa data pasien tetap" },
                  {
                    text: "tersembunyi di dalam rontgen?",
                    className: "italic text-[#088080] dark:text-[#0BB8B8]",
                  },
                ]}
              />
            </div>

            <p className="max-w-md text-[0.9rem] leading-[1.75] text-[#5B6D82] dark:text-slate-300">
              Pisahkan keempat lapisan keamanan di samping dengan menggeser sudut
              pandang 3D atau mengatur jarak antar-layer. Setiap lapis bekerja
              saling mengunci dari kompresi teks sampai audit SQLite WAL.
            </p>

            <div className="grid grid-cols-1 gap-x-6 gap-y-3 pt-1 sm:grid-cols-2">
              {HIGHLIGHTS.map((item) => (
                <div key={item} className="flex items-center gap-2">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-[#066E6E] dark:text-[#0BB8B8]"
                    aria-hidden="true"
                  />
                  <span className="text-[0.84rem] font-medium text-[#0A1520] dark:text-slate-100">
                    {item}
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-2">
              <Button
                type="button"
                onClick={onStartEmbed}
                className="h-11 rounded-full bg-[#0A1520] px-7 text-xs font-semibold text-white transition-colors hover:bg-[#162738] dark:bg-white dark:text-[#060C14] dark:hover:bg-slate-200"
              >
                Uji Sekarang di Workstation
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {/* Right Interactive 3D Exploded Vault / Clinical Team Photo Toggle */}
          <div className="space-y-3 lg:col-span-7">
            <div className="flex justify-start lg:justify-end">
              <div className="inline-flex rounded-full border border-[#DDE4EE] bg-white p-1 dark:border-slate-800 dark:bg-[#0D1826]">
                <button
                  type="button"
                  aria-pressed={viewMode === "3d"}
                  onClick={() => setViewMode("3d")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    viewMode === "3d"
                      ? "bg-[#088080] text-white dark:bg-[#0BB8B8] dark:text-[#060C14]"
                      : "text-[#5B6D82] hover:text-[#0A1520] dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  3D Exploded Layers
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "photo"}
                  onClick={() => setViewMode("photo")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    viewMode === "photo"
                      ? "bg-[#088080] text-white dark:bg-[#0BB8B8] dark:text-[#060C14]"
                      : "text-[#5B6D82] hover:text-[#0A1520] dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Kolaborasi Tim Klinis
                </button>
              </div>
            </div>

            {viewMode === "3d" ? (
              <ExplodedStego3D />
            ) : (
              <Tilt3DCard maxTilt={5} className="rounded-2xl">
                <div className="overflow-hidden rounded-2xl border border-[#DDE4EE] bg-white dark:border-slate-800 dark:bg-[#0D1826]">
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#0A1520]">
                    <img
                      src="/images/medical-team.webp"
                      alt="Tim dokter dan radiolog berkolaborasi di ruang diagnostik rumah sakit modern"
                      width={960}
                      height={720}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-xs">
                    <span className="font-semibold text-[#0A1520] dark:text-white">
                      Alur rujukan terproteksi antar-unit radiologi
                    </span>
                    <span className="font-mono text-[11px] text-[#066E6E] dark:text-[#0BB8B8]">
                      UU PDP No. 27/2022 Ready
                    </span>
                  </div>
                </div>
              </Tilt3DCard>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

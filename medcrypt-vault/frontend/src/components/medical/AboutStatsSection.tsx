import { useEffect, useRef, useState } from "react"
import { CheckCircle2 } from "lucide-react"

import { MotionCard } from "@/components/motion/MotionCard"
import { SplitWordHeading } from "@/components/motion/SplitWordHeading"

interface CounterProps {
  target: number
  decimals?: number
  suffix?: string
  trigger: boolean
}

function AnimatedCounter({
  target,
  decimals = 0,
  suffix = "",
  trigger,
}: CounterProps) {
  const [value, setValue] = useState(target)

  useEffect(() => {
    if (!trigger) return
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches
    if (prefersReduced || target === 0) {
      return
    }

    let rafId = 0
    const duration = 1200
    const start = performance.now()

    const tick = (now: number) => {
      const elapsed = now - start
      const t = Math.min(1, elapsed / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setValue(target * eased)
      if (t < 1) {
        rafId = requestAnimationFrame(tick)
      } else {
        setValue(target)
      }
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [target, trigger])

  return (
    <span className="tabular-nums">
      {value.toFixed(decimals)}
      {suffix}
    </span>
  )
}

export function AboutStatsSection() {
  const sectionRef = useRef<HTMLDivElement>(null)
  const [inView, setInView] = useState(false)

  useEffect(() => {
    const el = sectionRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setInView(true)
          observer.disconnect()
        }
      },
      { threshold: 0.3 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <section
      id="tentang"
      className="scroll-mt-20 bg-white py-16 sm:py-20 dark:bg-[#060C14]"
    >
      <div className="dentora-container">
        <p className="mb-6 text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-[#066E6E] dark:text-[#0BB8B8]">
          Tentang MedCrypt-Vault
        </p>

        <SplitWordHeading
          as="h2"
          className="font-display mb-12 max-w-[820px] text-[clamp(1.6rem,3vw,2.65rem)] font-bold leading-[1.24] tracking-[-0.015em] text-[#0A1520] dark:text-white"
          segments={[
            { text: "Kami menggabungkan" },
            {
              text: "kompresi lossless dan steganografi domain frekuensi",
              className: "italic text-[#088080] dark:text-[#0BB8B8]",
            },
            {
              text: "agar data rekam medis terkirim aman di dalam citra rontgen tanpa mengganggu diagnosa klinis.",
            },
          ]}
        />

        {/* Dentora Bordered Stats Row + Right Clinic PACS Photo */}
        <div
          ref={sectionRef}
          className="flex flex-col gap-8 border-b border-t border-[#DDE4EE] py-8 md:flex-row md:items-center md:gap-10 dark:border-slate-800"
        >
          <p className="max-w-[160px] text-[0.76rem] font-normal leading-[1.65] text-[#5B6D82] dark:text-slate-400">
            Diverifikasi pada dataset Chest X-Ray &amp; 136 automated tests.
          </p>

          <div className="grid grid-cols-3 gap-6 sm:gap-10">
            <div>
              <p className="font-display text-[clamp(1.75rem,3vw,2.65rem)] font-bold leading-none tracking-[-0.02em] text-[#0A1520] dark:text-white">
                <AnimatedCounter
                  target={62.2}
                  decimals={1}
                  suffix=" dB"
                  trigger={inView}
                />
              </p>
              <p className="mt-2 text-[0.72rem] text-[#5B6D82] dark:text-slate-400">
                PSNR Terukur (Target ≥ 40)
              </p>
            </div>
            <div>
              <p className="font-display text-[clamp(1.75rem,3vw,2.65rem)] font-bold leading-none tracking-[-0.02em] text-[#0A1520] dark:text-white">
                <AnimatedCounter
                  target={0.999}
                  decimals={3}
                  trigger={inView}
                />
              </p>
              <p className="mt-2 text-[0.72rem] text-[#5B6D82] dark:text-slate-400">
                SSIM Klinis (Target ≥ 0.99)
              </p>
            </div>
            <div>
              <p className="font-display text-[clamp(1.75rem,3vw,2.65rem)] font-bold leading-none tracking-[-0.02em] text-[#0A1520] dark:text-white">
                <AnimatedCounter
                  target={0}
                  decimals={2}
                  suffix="%"
                  trigger={inView}
                />
              </p>
              <p className="mt-2 text-[0.72rem] text-[#5B6D82] dark:text-slate-400">
                Bit Error Rate (Lossless)
              </p>
            </div>
          </div>

          <MotionCard
            delay={0.1}
            hoverLift
            className="group h-[150px] w-full shrink-0 overflow-hidden rounded-2xl border border-[#DDE4EE] bg-[#EEF2F7] md:ml-auto md:w-[225px] dark:border-slate-800 dark:bg-[#0D1826]"
          >
            <img
              src="/images/clinic-pacs.webp"
              alt="Ruang kerja radiologi modern PACS MedCrypt-Vault"
              width={900}
              height={600}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105"
            />
          </MotionCard>
        </div>

        {/* Authentic Institutional Strip */}
        <div className="mt-7 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#EBF9F9] font-mono text-xs font-bold text-[#066E6E] ring-1 ring-[#DDE4EE] dark:bg-[#0BB8B8]/15 dark:text-[#0BB8B8] dark:ring-slate-800">
            TK
          </div>
          <div>
            <p className="flex items-center gap-1.5 text-[0.92rem] font-bold text-[#0A1520] dark:text-white">
              Teknik Kompresi &amp; Penyamaran Data (Kelas 7A)
              <CheckCircle2
                className="h-4 w-4 text-[#059669] dark:text-emerald-400"
                aria-hidden="true"
              />
            </p>
            <p className="mt-0.5 text-[0.76rem] text-[#5B6D82] dark:text-slate-400">
              FTII Universitas Muhammadiyah Prof. DR. HAMKA · FastAPI + React +
              SQLite WAL Zero-Plaintext
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}

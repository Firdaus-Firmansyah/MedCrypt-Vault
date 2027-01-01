import { useEffect, useState } from "react"
import { BookOpen, Menu, Moon, Sun, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import type { SystemHealth } from "@/lib/api"

interface HeaderBarProps {
  health: SystemHealth | null
  loadingHealth: boolean
  isDarkMode: boolean
  onToggleTheme: () => void
  onStartEmbed: () => void
  onNavigateSection: (sectionId: string) => void
  onScrollTop?: () => void
}

const SECTION_LINKS = [
  { id: "tentang", label: "Tentang" },
  { id: "workspace", label: "Aplikasi" },
  { id: "kapabilitas", label: "Fitur" },
  { id: "cara-kerja", label: "Cara Kerja" },
  { id: "faq", label: "FAQ" },
]

export function HeaderBar({
  health,
  loadingHealth,
  isDarkMode,
  onToggleTheme,
  onStartEmbed,
  onNavigateSection,
  onScrollTop,
}: HeaderBarProps) {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [activeSection, setActiveSection] = useState<string>("")

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 40)
    }
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  useEffect(() => {
    const sectionEls = SECTION_LINKS.map((item) =>
      document.getElementById(item.id)
    ).filter((el): el is HTMLElement => el !== null)
    if (sectionEls.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id)
        }
      },
      {
        rootMargin: "-20% 0px -55% 0px",
        threshold: [0.1, 0.25, 0.5],
      }
    )

    sectionEls.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])

  return (
    <>
      <header
        className={`fixed left-0 right-0 top-0 z-40 transition-colors duration-200 ${
          scrolled
            ? "border-b border-white/10 bg-[#060C14]/90 backdrop-blur-md"
            : "bg-transparent"
        }`}
      >
        <div className="dentora-container flex h-[72px] items-center justify-between gap-4">
          {/* Left: Official UHAMKA Logo + Besok Wisuda */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault()
              setMobileOpen(false)
              setActiveSection("")
              if (onScrollTop) {
                onScrollTop()
              } else {
                window.scrollTo({ top: 0, behavior: "smooth" })
              }
            }}
            className="flex shrink-0 items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/95 p-1 ring-1 ring-white/30">
              <img
                src="/images/logo-uhamka.png"
                alt="Logo UHAMKA"
                width={36}
                height={36}
                className="h-full w-full object-contain"
              />
            </div>
            <div className="leading-tight">
              <span className="block text-[0.98rem] font-bold tracking-[-0.01em] text-white">
                Besok <span className="text-[#0BB8B8]">Wisuda</span>
              </span>
              <span className="hidden text-[10px] font-medium text-white/60 sm:block">
                MedCrypt-Vault · UHAMKA
              </span>
            </div>
          </a>

          {/* Center: Clear Chronological Indonesian Navigation Flow */}
          <nav
            className="hidden items-center gap-1 md:flex"
            aria-label="Navigasi utama"
          >
            {SECTION_LINKS.map((item) => {
              const active = activeSection === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(item.id)
                    onNavigateSection(item.id)
                  }}
                  className={`relative rounded-full px-3.5 py-1.5 text-[0.78rem] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8] ${
                    active
                      ? "bg-white/10 font-semibold text-[#0BB8B8]"
                      : "font-medium text-white/75 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </nav>

          {/* Right: Live API Dot, Spec Dialog, Theme Toggle & Teal Pill CTA */}
          <div className="flex items-center gap-2.5">
            <span
              className="hidden items-center gap-1.5 text-[0.72rem] font-medium text-white/75 lg:inline-flex"
              aria-live="polite"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  loadingHealth
                    ? "animate-pulse bg-slate-400"
                    : health
                      ? "bg-[#10B981]"
                      : "bg-amber-400"
                }`}
                aria-hidden="true"
              />
              {loadingHealth
                ? "Menghubungkan…"
                : health
                  ? "API Online"
                  : "Offline"}
            </span>

            <Dialog>
              <DialogTrigger asChild>
                <button
                  type="button"
                  aria-label="Ringkasan spesifikasi arsitektur"
                  title="Spesifikasi Arsitektur"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white/85 transition-colors hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8]"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </DialogTrigger>
              <DialogContent className="max-w-xl rounded-2xl border-[#DDE4EE] bg-white text-[#0A1520] shadow-xl dark:border-slate-800 dark:bg-[#0D1826] dark:text-slate-100">
                <DialogHeader>
                  <DialogTitle className="font-display text-lg font-bold text-[#0A1520] dark:text-white">
                    Arsitektur MedCrypt-Vault
                  </DialogTitle>
                  <DialogDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
                    Tiga lapis perlindungan berurutan untuk rekam medis
                    elektronik di dalam citra radiologi.
                  </DialogDescription>
                </DialogHeader>
                <div className="mt-2 divide-y divide-[#DDE4EE] rounded-xl border border-[#DDE4EE] text-xs leading-relaxed dark:divide-slate-800 dark:border-slate-800">
                  <div className="p-3.5">
                    <div className="mb-1 flex items-center gap-2 font-semibold text-[#0A1520] dark:text-white">
                      <span className="font-mono text-[11px] text-[#066E6E] dark:text-[#0BB8B8]">
                        01
                      </span>
                      Kompresi Lossless (Fase 2)
                    </div>
                    <p className="text-[#5B6D82] dark:text-slate-300">
                      <strong>LZ77 Sliding Window</strong> (32 KB,
                      hash-chaining) diikuti <strong>Canonical Huffman</strong>{" "}
                      (prefix-free) memperkecil JSON pasien sebelum dienkripsi.
                    </p>
                  </div>
                  <div className="p-3.5">
                    <div className="mb-1 flex items-center gap-2 font-semibold text-[#0A1520] dark:text-white">
                      <span className="font-mono text-[11px] text-[#066E6E] dark:text-[#0BB8B8]">
                        02
                      </span>
                      Kriptografi &amp; Framing (Fase 3)
                    </div>
                    <p className="text-[#5B6D82] dark:text-slate-300">
                      <strong>AES-256-GCM AEAD</strong> dengan derivasi kunci{" "}
                      <strong>PBKDF2-HMAC-SHA256</strong> (600.000 iterasi, salt
                      16 B, nonce 12 B) dan header biner{" "}
                      <code className="font-mono">MCVT</code> 90-byte.
                    </p>
                  </div>
                  <div className="p-3.5">
                    <div className="mb-1 flex items-center gap-2 font-semibold text-[#0A1520] dark:text-white">
                      <span className="font-mono text-[11px] text-[#066E6E] dark:text-[#0BB8B8]">
                        03
                      </span>
                      Steganografi, Forensik &amp; API (Fase 4–6)
                    </div>
                    <p className="text-[#5B6D82] dark:text-slate-300">
                      <strong>2D Haar DWT</strong> dengan QIM (Δ=2–6) pada
                      sub-band LH dan HL; sub-band LL tidak disentuh. Diaudit
                      via PSNR ≥ 40 dB, SSIM ≥ 0.990, Chi-Square, dan SQLite WAL
                      Zero-Plaintext.
                    </p>
                  </div>
                </div>
              </DialogContent>
            </Dialog>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                isDarkMode
                  ? "Beralih ke mode terang"
                  : "Beralih ke mode gelap radiologi"
              }
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white/85 transition-colors hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8]"
            >
              {isDarkMode ? (
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            <Button
              type="button"
              onClick={onStartEmbed}
              className="hidden h-9 shrink-0 whitespace-nowrap rounded-full bg-[#0BB8B8] px-5 text-[0.74rem] font-bold text-[#060C14] transition-colors hover:bg-[#19CCCC] sm:inline-flex"
            >
              Mulai Enkripsi
            </Button>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? "Tutup menu" : "Buka menu navigasi"}
              aria-expanded={mobileOpen}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white md:hidden"
            >
              {mobileOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Dark Overlay Menu */}
      {mobileOpen && (
        <div className="fixed inset-0 z-30 flex flex-col justify-between bg-[#060C14]/95 px-6 pb-10 pt-24 text-white backdrop-blur-md md:hidden">
          <nav className="flex flex-col gap-5" aria-label="Navigasi mobile">
            {SECTION_LINKS.map((item) => {
              const active = activeSection === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setMobileOpen(false)
                    setActiveSection(item.id)
                    onNavigateSection(item.id)
                  }}
                  className={`border-b border-white/10 pb-4 text-left text-xl font-bold transition-colors ${
                    active ? "text-[#0BB8B8]" : "text-white hover:text-[#0BB8B8]"
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </nav>

          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs text-white/70">
              <span
                className={`h-2 w-2 rounded-full ${
                  loadingHealth
                    ? "animate-pulse bg-slate-400"
                    : health
                      ? "bg-[#10B981]"
                      : "bg-amber-400"
                }`}
                aria-hidden="true"
              />
              {loadingHealth
                ? "Memeriksa status backend…"
                : health
                  ? "Backend API Online"
                  : "Backend Offline Preview"}
            </div>
            <Button
              type="button"
              onClick={() => {
                setMobileOpen(false)
                onStartEmbed()
              }}
              className="h-12 w-full rounded-full bg-[#0BB8B8] text-sm font-bold text-[#060C14] hover:bg-[#19CCCC]"
            >
              Mulai Enkripsi &amp; Sisipkan
            </Button>
          </div>
        </div>
      )}
    </>
  )
}

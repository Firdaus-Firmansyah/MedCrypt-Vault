import { BookOpen, Moon, Server, ShieldCheck, Sun } from "lucide-react"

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
  activeTab: string
  onTabChange: (tab: string) => void
}

const NAV_ITEMS = [
  { id: "embed", label: "Enkripsi" },
  { id: "extract", label: "Ekstrak" },
  { id: "forensics", label: "Lab Forensik" },
  { id: "audit", label: "Audit Ledger" },
]

export function HeaderBar({
  health,
  loadingHealth,
  isDarkMode,
  onToggleTheme,
  activeTab,
  onTabChange,
}: HeaderBarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-[#080E1A]/95">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        {/* Restrained Clinical Brand Mark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault()
            window.scrollTo({ top: 0, behavior: "smooth" })
          }}
          className="flex shrink-0 items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F766E] text-white dark:bg-[#14B8A6] dark:text-slate-950">
            <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
          </div>
          <div className="leading-none">
            <span className="block text-[15px] font-bold tracking-[-0.02em] text-slate-900 dark:text-slate-100">
              MedCrypt-
              <span className="text-[#0F766E] dark:text-[#2DD4BF]">Vault</span>
            </span>
            <span className="mt-0.5 hidden font-mono text-[10px] font-medium text-slate-500 sm:block dark:text-slate-400">
              PACS Security Workstation
            </span>
          </div>
        </a>

        {/* Clean Desktop Navigation */}
        <nav
          className="hidden items-center gap-1 md:flex"
          aria-label="Navigasi utama"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] ${
                  active
                    ? "bg-teal-50 text-[#0F766E] dark:bg-teal-500/15 dark:text-[#2DD4BF]"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white"
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </nav>

        {/* Right Controls: Live Engine Status, Architecture Dialog, Theme Toggle */}
        <div className="flex items-center gap-2">
          {loadingHealth ? (
            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
              <Server
                className="mr-1.5 h-3 w-3 animate-pulse"
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Memeriksa API</span>
            </span>
          ) : health ? (
            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-300">
              <span
                className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500"
                aria-hidden="true"
              />
              <span className="hidden sm:inline">API Online</span>
              <span className="sm:hidden">Online</span>
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-300">
              <Server className="mr-1.5 h-3 w-3" aria-hidden="true" />
              <span className="hidden sm:inline">Offline</span>
            </span>
          )}

          <Dialog>
            <DialogTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-8 rounded-lg border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-[#0D1524] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <BookOpen
                  className="h-3.5 w-3.5 text-[#0F766E] sm:mr-1.5 dark:text-[#2DD4BF]"
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">Arsitektur</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-xl rounded-xl border-slate-200 bg-white text-slate-900 shadow-xl dark:border-slate-800 dark:bg-[#0D1524] dark:text-slate-100">
              <DialogHeader>
                <DialogTitle className="text-base font-bold text-slate-900 dark:text-white">
                  Arsitektur MedCrypt-Vault
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-600 dark:text-slate-400">
                  Tiga lapis perlindungan berurutan untuk rekam medis elektronik
                  di dalam citra radiologi.
                </DialogDescription>
              </DialogHeader>
              <div className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 text-xs leading-relaxed dark:divide-slate-800 dark:border-slate-800">
                <div className="p-3.5">
                  <div className="mb-1 flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                    <span className="font-mono text-[11px] text-[#0F766E] dark:text-[#2DD4BF]">
                      01
                    </span>
                    Kompresi Lossless (Fase 2)
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">
                    <strong>LZ77 Sliding Window</strong> (32 KB, hash-chaining)
                    diikuti <strong>Canonical Huffman</strong> (prefix-free)
                    memperkecil JSON pasien sebelum dienkripsi.
                  </p>
                </div>
                <div className="p-3.5">
                  <div className="mb-1 flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                    <span className="font-mono text-[11px] text-[#0F766E] dark:text-[#2DD4BF]">
                      02
                    </span>
                    Kriptografi &amp; Framing (Fase 3)
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">
                    <strong>AES-256-GCM AEAD</strong> dengan derivasi kunci{" "}
                    <strong>PBKDF2-HMAC-SHA256</strong> (600.000 iterasi, salt
                    16 B, nonce 12 B) dan header biner{" "}
                    <code className="font-mono">MCVT</code> 90-byte.
                  </p>
                </div>
                <div className="p-3.5">
                  <div className="mb-1 flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                    <span className="font-mono text-[11px] text-[#0F766E] dark:text-[#2DD4BF]">
                      03
                    </span>
                    Steganografi, Forensik &amp; API (Fase 4–6)
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">
                    <strong>2D Haar DWT</strong> dengan QIM (Δ=2–6) pada
                    sub-band LH dan HL; sub-band LL tidak disentuh. Diaudit via
                    PSNR ≥ 40 dB, SSIM ≥ 0.990, Chi-Square, dan SQLite WAL
                    Zero-Plaintext.
                  </p>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onToggleTheme}
            aria-label={
              isDarkMode
                ? "Beralih ke mode terang"
                : "Beralih ke mode gelap radiologi"
            }
            className="h-8 w-8 rounded-lg border-slate-200 bg-white text-slate-600 hover:border-[#0D9488] hover:text-[#0F766E] dark:border-slate-700 dark:bg-[#0D1524] dark:text-slate-300 dark:hover:border-[#14B8A6] dark:hover:text-[#2DD4BF]"
          >
            {isDarkMode ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>
    </header>
  )
}

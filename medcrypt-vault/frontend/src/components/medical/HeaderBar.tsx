import { FileText, Moon, Server, ShieldCheck, Sparkles, Sun } from "lucide-react"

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

export function HeaderBar({
  health,
  loadingHealth,
  isDarkMode,
  onToggleTheme,
  activeTab,
  onTabChange,
}: HeaderBarProps) {
  const navItems = [
    { id: "embed", label: "Secure & Embed" },
    { id: "extract", label: "Extract & Restore" },
    { id: "forensics", label: "Forensic Lab" },
    { id: "audit", label: "Audit Ledger" },
  ]

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-[#090F1C]/90">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Clean Brand Logo */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#4F46E5] to-[#0D9488] text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="leading-tight">
            <h1 className="text-base font-extrabold tracking-[-0.025em] text-[#0F172A] dark:text-white">
              MedCrypt-<span className="text-[#4F46E5] dark:text-indigo-400">Vault</span>
            </h1>
            <p className="hidden text-[11px] text-[#475569] sm:block">
              PACS Compression &amp; Steganography
            </p>
          </div>
        </div>

        {/* Center Refera-style Clean Navigation Links */}
        <nav
          className="hidden items-center gap-1 md:flex"
          aria-label="Navigasi utama"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[#EEF2FF] text-[#4F46E5] dark:bg-indigo-500/20 dark:text-indigo-300"
                    : "text-[#475569] hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </nav>

        {/* Right Status & Actions */}
        <div className="flex items-center gap-2">
          {loadingHealth ? (
            <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-[#475569]">
              <Server className="mr-1.5 h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
              Connecting...
            </span>
          ) : health ? (
            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#059669] dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
              <span
                className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#10B981] motion-safe:animate-pulse"
                aria-hidden="true"
              />
              Engine Online
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
              <Server className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Offline Preview
            </span>
          )}

          <Dialog>
            <DialogTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <FileText
                  className="mr-1.5 h-3.5 w-3.5 text-[#4F46E5]"
                  aria-hidden="true"
                />
                Arsitektur
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl rounded-2xl border-[#CBD5E1] bg-white text-[#0F172A] shadow-2xl dark:border-slate-800 dark:bg-[#0D1526] dark:text-slate-100">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-lg font-bold text-[#0F172A]">
                  <Sparkles
                    className="h-5 w-5 text-[#4F46E5]"
                    aria-hidden="true"
                  />
                  Arsitektur MedCrypt-Vault
                </DialogTitle>
                <DialogDescription className="text-xs text-[#475569]">
                  Kompresi lossless, enkripsi AEAD, dan steganografi domain
                  frekuensi 2D-DWT Haar.
                </DialogDescription>
              </DialogHeader>
              <div className="mt-2 space-y-3 text-xs leading-relaxed">
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 dark:border-blue-500/30 dark:bg-blue-950/30">
                  <h4 className="mb-1 font-bold text-blue-800 dark:text-blue-300">
                    1. Kompresi Teks — Fase 2 (Selesai)
                  </h4>
                  <p className="text-[#334155]">
                    <strong>LZ77 Sliding Window</strong> (32 KB, hash-chaining)
                    + <strong>Canonical Huffman Coding</strong> (Min-Heap,
                    Prefix-Free).
                  </p>
                </div>
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 dark:border-indigo-500/30 dark:bg-indigo-950/30">
                  <h4 className="mb-1 font-bold text-indigo-800 dark:text-indigo-300">
                    2. Kriptografi &amp; Framing — Fase 3 (Selesai)
                  </h4>
                  <p className="text-[#334155]">
                    <strong>AES-256-GCM AEAD</strong> dengan{" "}
                    <strong>PBKDF2-HMAC-SHA256</strong> (600.000 iterasi, salt 16
                    B, nonce 12 B) dan header biner{" "}
                    <strong>90-byte MCVT</strong>.
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-500/30 dark:bg-emerald-950/30">
                  <h4 className="mb-1 font-bold text-emerald-800 dark:text-emerald-300">
                    3. Steganografi, Forensik &amp; REST API — Fase 4–6 (Selesai)
                  </h4>
                  <p className="text-[#334155]">
                    <strong>2D Haar DWT</strong> dengan QIM (Δ=4) pada sub-band
                    LH/HL sementara sub-band LL terlindungi 100%, disertai REST
                    API FastAPI + SQLite WAL audit ledger. Target:{" "}
                    <strong>PSNR ≥ 40 dB</strong>,{" "}
                    <strong>SSIM ≥ 0.990</strong>,{" "}
                    <strong>BER = 0.00%</strong>.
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
                ? "Beralih ke Clinical Light Mode"
                : "Beralih ke Radiology Dark Mode"
            }
            className="h-8 w-8 rounded-lg border-[#CBD5E1] bg-white text-[#475569] hover:border-[#4F46E5] hover:text-[#4F46E5] dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-300"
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

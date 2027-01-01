import { useState } from "react"
import { Binary, ShieldCheck } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { cn } from "@/lib/utils"

interface FrameField {
  key: string
  label: string
  offset: string
  bytes: number
  aadProtected: boolean
  color: string
  description: string
}

const MCVT_FIELDS: FrameField[] = [
  {
    key: "magic",
    label: "Magic",
    offset: "0x00",
    bytes: 4,
    aadProtected: true,
    color: "bg-[#E0F5F4] border-[#8DD3CE] text-[#0E7A72] dark:bg-teal-950/50 dark:border-teal-500/40 dark:text-teal-200",
    description:
      "Signature ASCII 'MCVT' (MedCrypt Vault) untuk validasi awal stream biner.",
  },
  {
    key: "version",
    label: "Ver",
    offset: "0x04",
    bytes: 2,
    aadProtected: true,
    color: "bg-sky-50 border-sky-200 text-sky-800 dark:bg-sky-950/50 dark:border-sky-500/40 dark:text-sky-200",
    description: "Flag versi protokol (uint16 big-endian: 0x0100 untuk v1.0).",
  },
  {
    key: "salt",
    label: "Salt",
    offset: "0x06",
    bytes: 16,
    aadProtected: true,
    color: "bg-indigo-50 border-indigo-200 text-indigo-800 dark:bg-indigo-950/50 dark:border-indigo-500/40 dark:text-indigo-200",
    description:
      "Salt acak kriptografis 128-bit untuk PBKDF2-HMAC-SHA256 (600.000 iterasi).",
  },
  {
    key: "nonce",
    label: "Nonce",
    offset: "0x16",
    bytes: 12,
    aadProtected: true,
    color: "bg-violet-50 border-violet-200 text-violet-800 dark:bg-violet-950/50 dark:border-violet-500/40 dark:text-violet-200",
    description:
      "Initialization Vector 96-bit unik per sesi enkripsi AES-256-GCM.",
  },
  {
    key: "csize",
    label: "Comp Sz",
    offset: "0x22",
    bytes: 4,
    aadProtected: true,
    color: "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/50 dark:border-amber-500/40 dark:text-amber-200",
    description: "Panjang ciphertext terkompresi dalam byte (uint32 big-endian).",
  },
  {
    key: "osize",
    label: "Orig Sz",
    offset: "0x26",
    bytes: 4,
    aadProtected: true,
    color: "bg-orange-50 border-orange-200 text-orange-800 dark:bg-orange-950/50 dark:border-orange-500/40 dark:text-orange-200",
    description:
      "Panjang data rekam medis asli sebelum kompresi (uint32 big-endian).",
  },
  {
    key: "tag",
    label: "Auth Tag",
    offset: "0x2A",
    bytes: 16,
    aadProtected: false,
    color: "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/50 dark:border-rose-500/40 dark:text-rose-200",
    description:
      "Tag autentikasi AES-256-GCM (128-bit). Mendeteksi modifikasi 1-bit pada ciphertext maupun header AAD.",
  },
  {
    key: "sha",
    label: "SHA-256",
    offset: "0x3A",
    bytes: 32,
    aadProtected: true,
    color: "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-500/40 dark:text-emerald-200",
    description:
      "Digest integritas lapis kedua (256-bit) dari plaintext EHR asli sebelum kompresi.",
  },
]

interface McvtHeaderInspectorProps {
  compressedBytes: number
  originalBytes: number
  sha256Hash?: string | null
}

export function McvtHeaderInspector({
  compressedBytes,
  originalBytes,
  sha256Hash = null,
}: McvtHeaderInspectorProps) {
  const [selected, setSelected] = useState<FrameField>(MCVT_FIELDS[0])
  const totalFramedBytes = 90 + compressedBytes

  return (
    <Card className="clinical-card">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#1E293B]">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#12A89D]">
              <Binary className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>
              Struktur Frame Biner{" "}
              <span className="text-[#12A89D]">90-Byte</span> (MCVT • Fase 3)
            </span>
          </CardTitle>
          <Badge variant="success" className="px-3 py-1 text-[10px] font-semibold">
            <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
            AAD 74 B Terproteksi GCM
          </Badge>
        </div>
        <CardDescription className="text-xs text-[#64748B]">
          Klik segmen header untuk inspeksi offset byte, panjang, dan peran
          kriptografinya (total frame:{" "}
          <span className="tabular-nums font-mono font-semibold text-[#0E7A72]">
            {totalFramedBytes.toLocaleString("id-ID")} B
          </span>{" "}
          dari data asli{" "}
          <span className="tabular-nums font-mono font-semibold text-[#334155]">
            {originalBytes.toLocaleString("id-ID")} B
          </span>
          ).
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-8">
          {MCVT_FIELDS.map((field) => {
            const active = selected.key === field.key
            return (
              <button
                key={field.key}
                type="button"
                aria-pressed={active}
                onClick={() => setSelected(field)}
                className={cn(
                  "flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12A89D]",
                  field.color,
                  active
                    ? "ring-2 ring-[#12A89D] shadow-sm"
                    : "opacity-85 hover:opacity-100"
                )}
              >
                <span className="tabular-nums font-mono text-[10px] opacity-75">
                  {field.offset}
                </span>
                <span className="text-xs font-bold leading-tight">
                  {field.label}
                </span>
                <span className="tabular-nums text-[10px] font-medium opacity-90">
                  {field.bytes} B
                </span>
              </button>
            )
          })}
        </div>

        <div className="flex flex-col gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-[#1E293B]">
                {selected.label}
              </span>
              <Badge
                variant="outline"
                className="border-[#CBD5E1] bg-white tabular-nums font-mono text-[10px] text-[#334155] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Offset {selected.offset} • {selected.bytes} Byte
              </Badge>
              <Badge
                variant="outline"
                className={
                  selected.aadProtected
                    ? "border-emerald-200 bg-emerald-50 text-[10px] font-semibold text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-300"
                    : "border-rose-200 bg-rose-50 text-[10px] font-semibold text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300"
                }
              >
                {selected.aadProtected ? "Bound ke GCM AAD" : "Output GCM Tag"}
              </Badge>
            </div>
            <p className="text-[#475569] dark:text-slate-300">{selected.description}</p>
            {sha256Hash && (
              <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[10px] dark:border-emerald-500/30 dark:bg-emerald-950/40">
                <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                  SHA-256 Aktual (Backend):{" "}
                </span>
                <code className="break-all font-mono text-emerald-900 dark:text-emerald-200">
                  {sha256Hash}
                </code>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

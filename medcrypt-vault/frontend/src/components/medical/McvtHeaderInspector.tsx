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
  isTag?: boolean
  description: string
}

const MCVT_FIELDS: FrameField[] = [
  {
    key: "magic",
    label: "Magic",
    offset: "0x00",
    bytes: 4,
    aadProtected: true,
    description:
      "Signature ASCII 'MCVT' (MedCrypt Vault) untuk validasi awal stream biner.",
  },
  {
    key: "version",
    label: "Ver",
    offset: "0x04",
    bytes: 2,
    aadProtected: true,
    description: "Flag versi protokol (uint16 big-endian: 0x0100 untuk v1.0).",
  },
  {
    key: "salt",
    label: "Salt",
    offset: "0x06",
    bytes: 16,
    aadProtected: true,
    description:
      "Salt acak kriptografis 128-bit untuk PBKDF2-HMAC-SHA256 (600.000 iterasi).",
  },
  {
    key: "nonce",
    label: "Nonce",
    offset: "0x16",
    bytes: 12,
    aadProtected: true,
    description:
      "Initialization Vector 96-bit unik per sesi enkripsi AES-256-GCM.",
  },
  {
    key: "csize",
    label: "Comp Sz",
    offset: "0x22",
    bytes: 4,
    aadProtected: true,
    description: "Panjang ciphertext terkompresi dalam byte (uint32 big-endian).",
  },
  {
    key: "osize",
    label: "Orig Sz",
    offset: "0x26",
    bytes: 4,
    aadProtected: true,
    description:
      "Panjang data rekam medis asli sebelum kompresi (uint32 big-endian).",
  },
  {
    key: "tag",
    label: "Auth Tag",
    offset: "0x2A",
    bytes: 16,
    aadProtected: false,
    isTag: true,
    description:
      "Tag autentikasi AES-256-GCM (128-bit). Mendeteksi modifikasi 1-bit pada ciphertext maupun header AAD.",
  },
  {
    key: "sha",
    label: "SHA-256",
    offset: "0x3A",
    bytes: 32,
    aadProtected: true,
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
      <CardHeader className="p-5 pb-3 sm:p-6 sm:pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#0A1520] sm:text-base dark:text-slate-100">
            <Binary
              className="h-4 w-4 text-[#5B6D82] dark:text-slate-400"
              aria-hidden="true"
            />
            <span>Struktur Header Biner MCVT (90 Byte)</span>
          </CardTitle>
          <Badge
            variant="outline"
            className="border-[#B8EAEA] bg-[#EBF9F9] font-mono text-[10px] font-semibold text-[#066E6E] dark:border-teal-500/35 dark:bg-[#EBF9F9]0/10 dark:text-[#0BB8B8]"
          >
            <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
            AAD 74 B
          </Badge>
        </div>
        <CardDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
          Klik segmen untuk inspeksi offset byte. Total frame:{" "}
          <span className="tabular-nums font-mono font-semibold text-[#0A1520] dark:text-slate-100">
            {totalFramedBytes.toLocaleString("id-ID")} B
          </span>{" "}
          (data asli{" "}
          <span className="tabular-nums font-mono font-semibold text-slate-700 dark:text-slate-300">
            {originalBytes.toLocaleString("id-ID")} B
          </span>
          ).
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3 p-5 pt-0 sm:p-6 sm:pt-0">
        {/* Disciplined Slate grid: teal tint strictly for active AAD, rose strictly for GCM Tag */}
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
                  "flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8]",
                  field.isTag
                    ? active
                      ? "border-rose-500 bg-rose-50 text-rose-900 dark:border-rose-400 dark:bg-rose-950/45 dark:text-rose-100"
                      : "border-rose-200 bg-rose-50/60 text-rose-800 hover:border-rose-300 dark:border-rose-500/35 dark:bg-rose-950/25 dark:text-rose-200"
                    : active
                      ? "border-[#0BB8B8] bg-[#EBF9F9] text-[#066E6E] dark:border-[#0BB8B8] dark:bg-[#EBF9F9]0/15 dark:text-[#0BB8B8]"
                      : "border-[#DDE4EE] bg-[#EEF2F7]/65 text-slate-700 hover:border-slate-300 hover:bg-[#EEF2F7] dark:border-slate-800 dark:bg-[#0A1520] dark:text-slate-300 dark:hover:border-slate-700"
                )}
              >
                <span className="tabular-nums font-mono text-[10px] opacity-70">
                  {field.offset}
                </span>
                <span className="text-xs font-semibold leading-tight">
                  {field.label}
                </span>
                <span className="tabular-nums font-mono text-[10px] opacity-80">
                  {field.bytes} B
                </span>
              </button>
            )
          })}
        </div>

        <div className="rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 p-3.5 text-xs dark:border-slate-800 dark:bg-[#0A1520]">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-[#0A1520] dark:text-white">
                {selected.label}
              </span>
              <Badge
                variant="outline"
                className="border-slate-300 bg-white tabular-nums font-mono text-[10px] text-slate-700 dark:border-slate-700 dark:bg-[#0D1826] dark:text-slate-200"
              >
                Offset {selected.offset} · {selected.bytes} B
              </Badge>
              <Badge
                variant="outline"
                className={
                  selected.aadProtected
                    ? "border-[#B8EAEA] bg-[#EBF9F9] text-[10px] font-semibold text-[#066E6E] dark:border-teal-500/35 dark:bg-[#EBF9F9]0/10 dark:text-[#0BB8B8]"
                    : "border-rose-200 bg-rose-50 text-[10px] font-semibold text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/40 dark:text-rose-300"
                }
              >
                {selected.aadProtected ? "Terikat GCM AAD" : "Output GCM Tag"}
              </Badge>
            </div>
            <p className="text-[#5B6D82] dark:text-slate-300">
              {selected.description}
            </p>
            {sha256Hash && (
              <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[10px] dark:border-emerald-500/30 dark:bg-emerald-950/30">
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

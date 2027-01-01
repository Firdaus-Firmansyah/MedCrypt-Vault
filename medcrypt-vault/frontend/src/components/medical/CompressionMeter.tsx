import { CheckCircle2, Cpu, Zap } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

export interface CompressionStats {
  rawBytes: number
  compressedBytes: number
  compressionRatio: number
  spaceSavingPercent: number
  rawEntropy: number | null
  compressedEntropy: number
  algorithm: string
}

interface Props {
  stats: CompressionStats | null
  isProcessing?: boolean
}

export function CompressionMeter({ stats, isProcessing = false }: Props) {
  if (!stats) {
    return (
      <Card className="clinical-card">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#1E293B]">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#12A89D]">
                <Cpu className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>
                Metrik Compression <span className="text-[#12A89D]">Engine</span>
              </span>
            </CardTitle>
            <Badge variant="outline" className="px-3 py-1 text-[11px]">
              Menunggu Eksekusi
            </Badge>
          </div>
          <CardDescription className="text-xs text-[#64748B]">
            Pure LZ77 (32KB Window) + Canonical Huffman (Adaptive Hybrid)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-5 text-center text-xs text-[#64748B]">
            {isProcessing
              ? "Sedang menjalankan kompresi dan enkripsi pada server backend..."
              : "Jalankan Pipeline MedCrypt-Vault untuk melihat ukuran asli, hasil kompresi, rasio, dan entropi Shannon aktual dari backend."}
          </div>
        </CardContent>
      </Card>
    )
  }

  const clampedSaving = Math.max(0, Math.min(100, stats.spaceSavingPercent))

  return (
    <Card className="clinical-card">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#1E293B]">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#12A89D] dark:bg-teal-500/20 dark:text-teal-300">
              <Cpu className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>
              Metrik Compression <span className="text-[#12A89D] dark:text-teal-300">Engine</span>
            </span>
          </CardTitle>
          <Badge variant="success" className="px-3 py-1 text-[11px] font-semibold">
            <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
            Backend Live
          </Badge>
        </div>
        <CardDescription className="text-xs text-[#64748B]">
          {stats.algorithm}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Space Saving Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#475569]">
              Penghematan Ruang Penyimpanan (Space Saving)
            </span>
            <span className="tabular-nums font-mono text-sm font-bold text-[#12A89D]">
              {stats.spaceSavingPercent.toFixed(2)}%
            </span>
          </div>
          <Progress
            value={clampedSaving}
            aria-label={`Penghematan ruang ${stats.spaceSavingPercent.toFixed(2)} persen`}
            className="h-2.5 bg-[#E0F5F4] dark:bg-slate-800"
          />
        </div>

        {/* Statistical Table */}
        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-slate-800">
          <Table>
            <TableHeader className="bg-[#F8FAFC] dark:bg-slate-900/80">
              <TableRow className="border-[#E2E8F0] hover:bg-transparent dark:border-slate-800">
                <TableHead className="text-xs font-semibold text-[#475569] dark:text-slate-300">
                  Parameter
                </TableHead>
                <TableHead className="text-xs font-semibold text-[#475569] dark:text-slate-300">
                  Data Mentah (Raw)
                </TableHead>
                <TableHead className="text-xs font-semibold text-[#475569] dark:text-slate-300">
                  Hasil Kompresi
                </TableHead>
                <TableHead className="text-right text-xs font-semibold text-[#475569] dark:text-slate-300">
                  Efisiensi
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs">
              <TableRow className="border-[#E2E8F0] hover:bg-[#F6FBFB] dark:border-slate-800 dark:hover:bg-slate-800/40">
                <TableCell className="font-semibold text-[#1E293B] dark:text-slate-100">
                  Ukuran Berkas
                </TableCell>
                <TableCell className="tabular-nums font-mono text-[#64748B] dark:text-slate-400">
                  {stats.rawBytes.toLocaleString("id-ID")} Byte
                </TableCell>
                <TableCell className="tabular-nums font-mono font-semibold text-[#0E7A72] dark:text-teal-300">
                  {stats.compressedBytes.toLocaleString("id-ID")} Byte
                </TableCell>
                <TableCell className="tabular-nums text-right font-bold text-emerald-700 dark:text-emerald-300">
                  Rasio {stats.compressionRatio.toFixed(2)}:1
                </TableCell>
              </TableRow>
              <TableRow className="border-[#E2E8F0] hover:bg-[#F6FBFB] dark:border-slate-800 dark:hover:bg-slate-800/40">
                <TableCell className="font-semibold text-[#1E293B] dark:text-slate-100">
                  Shannon Entropy
                </TableCell>
                <TableCell className="tabular-nums font-mono text-[#64748B] dark:text-slate-400">
                  {stats.rawEntropy !== null
                    ? `${stats.rawEntropy.toFixed(4)} bit/B`
                    : "-"}
                </TableCell>
                <TableCell className="tabular-nums font-mono font-semibold text-[#0E7A72] dark:text-teal-300">
                  {stats.compressedEntropy.toFixed(4)} bit/B
                </TableCell>
                <TableCell className="text-right text-[#64748B] dark:text-slate-400">
                  Maks. teoritis: 8.0
                </TableCell>
              </TableRow>
              <TableRow className="border-[#E2E8F0] hover:bg-[#F6FBFB] dark:border-slate-800 dark:hover:bg-slate-800/40">
                <TableCell className="font-semibold text-[#1E293B] dark:text-slate-100">
                  Struktur Kamus
                </TableCell>
                <TableCell className="text-[#64748B] dark:text-slate-400">
                  Sliding Window 32 KB
                </TableCell>
                <TableCell className="font-medium text-[#0E7A72] dark:text-teal-300">
                  Canonical Bit-Lengths
                </TableCell>
                <TableCell className="text-right font-semibold text-emerald-700 dark:text-emerald-300">
                  Prefix-Free
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-[#CBEBE9] bg-[#E0F5F4]/60 p-3 text-xs text-[#0E7A72] dark:border-teal-500/30 dark:bg-teal-950/35 dark:text-teal-200">
          <Zap
            className="mt-0.5 h-4 w-4 shrink-0 text-[#12A89D] dark:text-teal-300"
            aria-hidden="true"
          />
          <span>
            <strong>Inspeksi Akademik:</strong> Tokenisasi LZ77 memangkas
            redundansi pola kata berulang, disusul Canonical Huffman yang
            mengoptimalkan panjang bit simbol secara deterministik.
          </span>
        </div>
      </CardContent>
    </Card>
  )
}

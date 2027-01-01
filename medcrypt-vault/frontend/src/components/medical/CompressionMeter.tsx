import { CheckCircle2, Cpu, Info } from "lucide-react"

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
        <CardHeader className="p-5 pb-3 sm:p-6 sm:pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#0A1520] sm:text-base dark:text-slate-100">
              <Cpu
                className="h-4 w-4 text-[#5B6D82] dark:text-slate-400"
                aria-hidden="true"
              />
              <span>Metrik Kompresi Lossless</span>
            </CardTitle>
            <Badge variant="outline" className="font-mono text-[10px]">
              Menunggu Eksekusi
            </Badge>
          </div>
          <CardDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
            Pure LZ77 (32 KB Window) + Canonical Huffman (Adaptive Hybrid)
          </CardDescription>
        </CardHeader>
        <CardContent className="p-5 pt-0 sm:p-6 sm:pt-0">
          <div className="rounded-lg border border-dashed border-slate-300 bg-[#EEF2F7]/65 p-5 text-center text-xs text-[#5B6D82] dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-400">
            {isProcessing
              ? "Sedang menjalankan kompresi dan enkripsi pada server backend..."
              : "Jalankan pipeline untuk melihat ukuran asli, hasil kompresi, rasio, dan entropi Shannon aktual."}
          </div>
        </CardContent>
      </Card>
    )
  }

  const clampedSaving = Math.max(0, Math.min(100, stats.spaceSavingPercent))

  return (
    <Card className="clinical-card">
      <CardHeader className="p-5 pb-3 sm:p-6 sm:pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#0A1520] sm:text-base dark:text-slate-100">
            <Cpu
              className="h-4 w-4 text-[#066E6E] dark:text-[#0BB8B8]"
              aria-hidden="true"
            />
            <span>Metrik Kompresi Lossless</span>
          </CardTitle>
          <Badge variant="success" className="text-[10px] font-semibold">
            <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
            Backend Live
          </Badge>
        </div>
        <CardDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
          {stats.algorithm}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4 p-5 pt-0 sm:p-6 sm:pt-0">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#5B6D82] dark:text-slate-300">
              Penghematan Ruang (Space Saving)
            </span>
            <span className="tabular-nums font-mono text-sm font-semibold text-[#066E6E] dark:text-[#0BB8B8]">
              {stats.spaceSavingPercent.toFixed(2)}%
            </span>
          </div>
          <Progress
            value={clampedSaving}
            aria-label={`Penghematan ruang ${stats.spaceSavingPercent.toFixed(2)} persen`}
            className="h-2 bg-slate-200 dark:bg-slate-800"
          />
        </div>

        <div className="overflow-x-auto rounded-lg border border-[#DDE4EE] dark:border-slate-800">
          <Table>
            <TableHeader className="bg-[#EEF2F7]/65 dark:bg-[#0A1520]">
              <TableRow className="border-[#DDE4EE] hover:bg-transparent dark:border-slate-800">
                <TableHead className="text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                  Parameter
                </TableHead>
                <TableHead className="text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                  Data Mentah (Raw)
                </TableHead>
                <TableHead className="text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                  Hasil Kompresi
                </TableHead>
                <TableHead className="text-right text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                  Efisiensi
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs">
              <TableRow className="border-[#DDE4EE] hover:bg-[#EEF2F7]/65/70 dark:border-slate-800 dark:hover:bg-slate-800/40">
                <TableCell className="font-semibold text-[#0A1520] dark:text-slate-100">
                  Ukuran Berkas
                </TableCell>
                <TableCell className="tabular-nums font-mono text-[#5B6D82] dark:text-slate-400">
                  {stats.rawBytes.toLocaleString("id-ID")} B
                </TableCell>
                <TableCell className="tabular-nums font-mono font-semibold text-[#066E6E] dark:text-[#0BB8B8]">
                  {stats.compressedBytes.toLocaleString("id-ID")} B
                </TableCell>
                <TableCell className="tabular-nums text-right font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                  {stats.compressionRatio.toFixed(2)}:1
                </TableCell>
              </TableRow>
              <TableRow className="border-[#DDE4EE] hover:bg-[#EEF2F7]/65/70 dark:border-slate-800 dark:hover:bg-slate-800/40">
                <TableCell className="font-semibold text-[#0A1520] dark:text-slate-100">
                  Shannon Entropy
                </TableCell>
                <TableCell className="tabular-nums font-mono text-[#5B6D82] dark:text-slate-400">
                  {stats.rawEntropy !== null
                    ? `${stats.rawEntropy.toFixed(4)} bit/B`
                    : "-"}
                </TableCell>
                <TableCell className="tabular-nums font-mono font-semibold text-[#066E6E] dark:text-[#0BB8B8]">
                  {stats.compressedEntropy.toFixed(4)} bit/B
                </TableCell>
                <TableCell className="text-right font-mono text-[11px] text-[#5B6D82] dark:text-slate-400">
                  Maks. 8.0
                </TableCell>
              </TableRow>
              <TableRow className="border-[#DDE4EE] hover:bg-[#EEF2F7]/65/70 dark:border-slate-800 dark:hover:bg-slate-800/40">
                <TableCell className="font-semibold text-[#0A1520] dark:text-slate-100">
                  Struktur Kamus
                </TableCell>
                <TableCell className="text-[#5B6D82] dark:text-slate-400">
                  Sliding Window 32 KB
                </TableCell>
                <TableCell className="font-medium text-[#0A1520] dark:text-slate-200">
                  Canonical Bit-Lengths
                </TableCell>
                <TableCell className="text-right font-semibold text-emerald-700 dark:text-emerald-300">
                  Prefix-Free
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 p-3 text-xs text-[#5B6D82] dark:border-slate-800 dark:bg-[#0A1520] dark:text-slate-300">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-[#066E6E] dark:text-[#0BB8B8]"
            aria-hidden="true"
          />
          <span>
            Tokenisasi LZ77 memangkas redundansi pola berulang pada JSON medis,
            lalu Canonical Huffman memadatkan simbol secara deterministik tanpa
            kehilangan bit.
          </span>
        </div>
      </CardContent>
    </Card>
  )
}

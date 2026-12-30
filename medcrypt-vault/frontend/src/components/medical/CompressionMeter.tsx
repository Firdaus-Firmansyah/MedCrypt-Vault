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
  rawEntropy: number
  compressedEntropy: number
  algorithm: string
  hexPreview?: string
}

interface Props {
  stats?: CompressionStats
}

export function CompressionMeter({
  stats = {
    rawBytes: 8465,
    compressedBytes: 1536,
    compressionRatio: 5.51,
    spaceSavingPercent: 81.85,
    rawEntropy: 4.8987,
    compressedEntropy: 7.684,
    algorithm: "Pure LZ77 (32KB Window) + Canonical Huffman",
  },
}: Props) {
  const clampedSaving = Math.max(0, Math.min(100, stats.spaceSavingPercent))

  return (
    <Card className="clinical-card">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#1E293B]">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#12A89D]">
              <Cpu className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>
              Metrik Compression <span className="text-[#12A89D]">Engine</span>{" "}
              (Modul 1, 2, 4, 6)
            </span>
          </CardTitle>
          <Badge variant="success" className="px-3 py-1 text-[11px] font-semibold">
            <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
            Lossless (BER = 0.00%)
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
            className="h-2.5 bg-[#E0F5F4]"
          />
        </div>

        {/* Statistical Table */}
        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
          <Table>
            <TableHeader className="bg-[#F8FAFC]">
              <TableRow className="border-[#E2E8F0] hover:bg-transparent">
                <TableHead className="text-xs font-semibold text-[#475569]">
                  Parameter
                </TableHead>
                <TableHead className="text-xs font-semibold text-[#475569]">
                  Data Mentah (Raw)
                </TableHead>
                <TableHead className="text-xs font-semibold text-[#475569]">
                  Hasil Kompresi
                </TableHead>
                <TableHead className="text-right text-xs font-semibold text-[#475569]">
                  Efisiensi
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs">
              <TableRow className="border-[#E2E8F0] hover:bg-[#F6FBFB]">
                <TableCell className="font-semibold text-[#1E293B]">
                  Ukuran Berkas
                </TableCell>
                <TableCell className="tabular-nums font-mono text-[#64748B]">
                  {stats.rawBytes.toLocaleString("id-ID")} Byte
                </TableCell>
                <TableCell className="tabular-nums font-mono font-semibold text-[#0E7A72]">
                  {stats.compressedBytes.toLocaleString("id-ID")} Byte
                </TableCell>
                <TableCell className="tabular-nums text-right font-bold text-emerald-700">
                  Rasio {stats.compressionRatio.toFixed(2)}:1
                </TableCell>
              </TableRow>
              <TableRow className="border-[#E2E8F0] hover:bg-[#F6FBFB]">
                <TableCell className="font-semibold text-[#1E293B]">
                  Shannon Entropy
                </TableCell>
                <TableCell className="tabular-nums font-mono text-[#64748B]">
                  {stats.rawEntropy.toFixed(4)} bit/B
                </TableCell>
                <TableCell className="tabular-nums font-mono font-semibold text-[#0E7A72]">
                  {stats.compressedEntropy.toFixed(4)} bit/B
                </TableCell>
                <TableCell className="text-right text-[#64748B]">
                  Maks. teoritis: 8.0
                </TableCell>
              </TableRow>
              <TableRow className="border-[#E2E8F0] hover:bg-[#F6FBFB]">
                <TableCell className="font-semibold text-[#1E293B]">
                  Struktur Kamus
                </TableCell>
                <TableCell className="text-[#64748B]">
                  Sliding Window 32 KB
                </TableCell>
                <TableCell className="font-medium text-[#0E7A72]">
                  Canonical Bit-Lengths
                </TableCell>
                <TableCell className="text-right font-semibold text-emerald-700">
                  Prefix-Free
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>

        {stats.hexPreview && (
          <div className="rounded-xl border border-[#CBEBE9] bg-[#F6FBFB] px-3.5 py-2.5 text-[11px]">
            <span className="mb-1 block font-medium text-[#64748B]">
              Preview Hex Bitstream Terkompresi (32 Byte pertama):
            </span>
            <code className="block break-all font-mono font-semibold text-[#0E7A72]">
              {stats.hexPreview}
            </code>
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-xl border border-[#CBEBE9] bg-[#E0F5F4]/60 p-3 text-xs text-[#0E7A72]">
          <Zap
            className="mt-0.5 h-4 w-4 shrink-0 text-[#12A89D]"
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

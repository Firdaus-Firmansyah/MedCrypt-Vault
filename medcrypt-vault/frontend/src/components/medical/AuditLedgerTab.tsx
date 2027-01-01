import { useEffect, useState } from "react"
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Database,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  fetchAuditLogs,
  parseApiError,
  type AuditLogsResponse,
  type AuditOperationType,
  type AuditStatusType,
  type ParsedApiError,
} from "@/lib/api"
import { formatPsnr } from "@/lib/securityUtils"
import { cn } from "@/lib/utils"

interface AuditLedgerTabProps {
  refreshKey: number
}

const PAGE_SIZE = 10

const OPERATION_OPTIONS: Array<{ value: AuditOperationType | "ALL"; label: string }> = [
  { value: "ALL", label: "Semua" },
  { value: "ENCODE", label: "ENCODE" },
  { value: "DECODE", label: "DECODE" },
  { value: "FORENSICS", label: "FORENSICS" },
]

const STATUS_OPTIONS: Array<{ value: AuditStatusType | "ALL"; label: string }> = [
  { value: "ALL", label: "Semua" },
  { value: "SUCCESS", label: "SUCCESS" },
  { value: "CAPACITY_EXCEEDED", label: "CAPACITY_EXCEEDED" },
  { value: "AUTH_FAILED", label: "AUTH_FAILED" },
  { value: "CORRUPT_DATA", label: "CORRUPT_DATA" },
]

interface FetchState {
  key: string
  data: AuditLogsResponse | null
  error: ParsedApiError | null
}

function getOperationBadgeClass(op: AuditOperationType): string {
  switch (op) {
    case "ENCODE":
      return "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-200"
    case "DECODE":
      return "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-500/40 dark:bg-teal-950/60 dark:text-teal-200"
    case "FORENSICS":
      return "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-950/60 dark:text-sky-200"
  }
}

export function AuditLedgerTab({ refreshKey }: AuditLedgerTabProps) {
  const [operationFilter, setOperationFilter] = useState<
    AuditOperationType | "ALL"
  >("ALL")
  const [statusFilter, setStatusFilter] = useState<AuditStatusType | "ALL">("ALL")
  const [offset, setOffset] = useState(0)
  const [manualTick, setManualTick] = useState(0)
  const [fetchState, setFetchState] = useState<FetchState>({
    key: "",
    data: null,
    error: null,
  })

  const requestKey = `${offset}|${operationFilter}|${statusFilter}|${refreshKey}|${manualTick}`
  const isLoading = fetchState.key !== requestKey
  const data = fetchState.data
  const error = fetchState.error

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    fetchAuditLogs(
      {
        limit: PAGE_SIZE,
        offset,
        operationType: operationFilter,
        status: statusFilter,
      },
      controller.signal
    )
      .then((res) => {
        if (!active) return
        setFetchState({ key: requestKey, data: res, error: null })
      })
      .catch((err) => {
        if (!active) return
        const parsed = parseApiError(err)
        if (parsed.isCanceled) return
        setFetchState({ key: requestKey, data: null, error: parsed })
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [requestKey, offset, operationFilter, statusFilter])

  const total = data?.total ?? 0
  const items = data?.items ?? []
  const rangeStart = total === 0 ? 0 : offset + 1
  const rangeEnd = Math.min(offset + items.length, total)
  const hasPrev = offset > 0
  const hasNext = offset + PAGE_SIZE < total

  return (
    <Card className="clinical-card">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex flex-wrap items-center gap-2 text-base font-bold text-[#0F172A] dark:text-slate-100">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#0F766E] dark:bg-teal-500/20 dark:text-teal-300">
                <Database className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>
                Forensic{" "}
                <span className="text-[#0F766E] dark:text-teal-300">
                  Audit Ledger
                </span>
              </span>
              <Badge variant="success" className="text-[10px] font-semibold">
                <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                Zero-Plaintext Verified
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs text-[#475569] dark:text-slate-400">
              Riwayat metadata forensik dari SQLite WAL via{" "}
              <code className="font-mono font-semibold text-[#0F766E] dark:text-teal-300">
                GET /api/v1/audit/logs
              </code>
              . Tanpa plaintext rekam medis pasien maupun passphrase dokter.
            </CardDescription>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoading}
            onClick={() => setManualTick((t) => t + 1)}
            className="h-9 rounded-lg border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <RefreshCw
              className={cn("mr-1.5 h-3.5 w-3.5", isLoading && "animate-spin")}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>

        {/* Semantics Note */}
        <div className="mt-2 rounded-xl border border-[#CBEBE9] bg-[#F6FBFB] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#0E7A72] dark:border-teal-500/30 dark:bg-teal-950/30 dark:text-teal-200">
          <strong>Catatan Integritas:</strong> Kolom{" "}
          <code className="font-mono font-semibold">payload_sha256</code> memuat
          hash SHA-256 payload EHR untuk <code className="font-mono">ENCODE</code>{" "}
          / <code className="font-mono">DECODE</code> (sukses), atau hash artefak
          citra stego untuk <code className="font-mono">FORENSICS</code>.{" "}
          <em>
            (Kegagalan DECODE belum disimpan ke SQLite karena skema{" "}
            <code className="font-mono">NOT NULL</code> di{" "}
            <code className="font-mono">docs/DATABASE.md</code>.)
          </em>
        </div>

        {/* Filters */}
        <div className="mt-3 flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-slate-900/60">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold text-[#475569] dark:text-slate-300">
              Operasi:
            </span>
            {OPERATION_OPTIONS.map((opt) => {
              const active = operationFilter === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setOperationFilter(opt.value)
                    setOffset(0)
                  }}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                    active
                      ? "border-[#0F766E] bg-[#0F766E] text-white"
                      : "border-[#CBD5E1] bg-white text-[#334155] hover:border-[#0F766E] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  )}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold text-[#475569] dark:text-slate-300">
              Status:
            </span>
            {STATUS_OPTIONS.map((opt) => {
              const active = statusFilter === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setStatusFilter(opt.value)
                    setOffset(0)
                  }}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                    active
                      ? "border-[#4F46E5] bg-[#4F46E5] text-white"
                      : "border-[#CBD5E1] bg-white text-[#334155] hover:border-[#4F46E5] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  )}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {error && (
          <div
            role="alert"
            className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-bold text-rose-700 dark:text-rose-300">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                {error.title}
              </span>
              {error.status !== null && (
                <Badge variant="destructive" className="font-mono text-[10px]">
                  HTTP {error.status}
                </Badge>
              )}
            </div>
            <p className="flex items-start gap-1.5 text-[11px] text-rose-700/95 dark:text-rose-200/90">
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{error.detail}</span>
            </p>
          </div>
        )}

        {isLoading && !data && (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-10 text-xs text-[#64748B] dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
            <RefreshCw className="h-4 w-4 animate-spin text-[#0D9488]" aria-hidden="true" />
            Memuat riwayat audit dari SQLite WAL...
          </div>
        )}

        {!isLoading && !error && items.length === 0 && (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-10 text-center text-xs text-[#64748B] dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
            Belum ada catatan audit yang cocok dengan filter aktif. Jalankan{" "}
            <strong className="text-[#0F172A] dark:text-slate-200">
              Encode
            </strong>
            ,{" "}
            <strong className="text-[#0F172A] dark:text-slate-200">
              Extract
            </strong>
            , atau{" "}
            <strong className="text-[#0F172A] dark:text-slate-200">
              Audit Forensik
            </strong>{" "}
            untuk melihat transaksi tercatat otomatis.
          </div>
        )}

        {items.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] dark:border-slate-800">
            <Table>
              <TableHeader className="bg-[#F8FAFC] dark:bg-slate-900/80">
                <TableRow className="border-[#E2E8F0] hover:bg-transparent dark:border-slate-800">
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#475569] dark:text-slate-300">
                    #ID
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#475569] dark:text-slate-300">
                    Waktu (UTC)
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#475569] dark:text-slate-300">
                    Operasi
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#475569] dark:text-slate-300">
                    Status
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#475569] dark:text-slate-300">
                    Citra &amp; Dimensi
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#475569] dark:text-slate-300">
                    Kompresi
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#475569] dark:text-slate-300">
                    PSNR / SSIM
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#475569] dark:text-slate-300">
                    χ² (p)
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#475569] dark:text-slate-300">
                    SHA-256
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-right text-xs font-semibold text-[#475569] dark:text-slate-300">
                    Durasi
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs">
                {items.map((row) => (
                  <TableRow
                    key={row.id}
                    className="border-[#E2E8F0] hover:bg-[#F6FBFB] dark:border-slate-800 dark:hover:bg-slate-800/40"
                  >
                    <TableCell className="tabular-nums font-mono font-semibold text-[#0F172A] dark:text-slate-100">
                      #{row.id}
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums font-mono text-[11px] text-[#475569] dark:text-slate-300">
                      {row.timestamp}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn(
                          "font-mono text-[10px] font-bold",
                          getOperationBadgeClass(row.operation_type)
                        )}
                      >
                        {row.operation_type}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          row.status === "SUCCESS" ? "success" : "destructive"
                        }
                        className="font-mono text-[10px]"
                      >
                        {row.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <span className="block max-w-[160px] truncate font-mono text-[11px] font-medium text-[#0F172A] dark:text-slate-100" title={row.image_filename}>
                        {row.image_filename}
                      </span>
                      <span className="tabular-nums font-mono text-[10px] text-[#64748B] dark:text-slate-400">
                        {row.image_width}×{row.image_height} px
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums font-mono text-[11px] text-[#475569] dark:text-slate-300">
                      {row.raw_payload_bytes !== null &&
                      row.compressed_payload_bytes !== null ? (
                        <>
                          <span>
                            {row.raw_payload_bytes}B →{" "}
                            {row.compressed_payload_bytes}B
                          </span>
                          {row.compression_ratio !== null && (
                            <span className="block text-[10px] text-[#0F766E] dark:text-teal-300">
                              {row.compression_ratio.toFixed(2)}:1
                            </span>
                          )}
                        </>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums font-mono text-[11px] text-[#475569] dark:text-slate-300">
                      {row.psnr_db !== null || row.ssim_score !== null ? (
                        <>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                            {formatPsnr(row.psnr_db)}
                          </span>
                          <span className="block text-[10px]">
                            {row.ssim_score !== null
                              ? row.ssim_score.toFixed(4)
                              : "-"}
                          </span>
                        </>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums font-mono text-[11px] text-[#475569] dark:text-slate-300">
                      {row.chi_square_p_val !== null
                        ? row.chi_square_p_val.toFixed(4)
                        : "-"}
                    </TableCell>
                    <TableCell>
                      <code
                        className="font-mono text-[10px] text-[#0E7A72] dark:text-teal-300"
                        title={row.payload_sha256}
                      >
                        {row.payload_sha256.slice(0, 12)}…
                      </code>
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums text-right font-mono text-[11px] text-[#334155] dark:text-slate-200">
                      {row.execution_time_ms.toFixed(1)} ms
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {/* Pagination Bar */}
        <div className="flex flex-col items-center justify-between gap-3 pt-1 text-xs sm:flex-row">
          <span className="tabular-nums text-[#475569] dark:text-slate-400">
            Menampilkan <strong>{rangeStart}</strong>–<strong>{rangeEnd}</strong>{" "}
            dari <strong>{total}</strong> entri audit
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasPrev || isLoading}
              onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
              className="h-8 rounded-lg border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <ChevronLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Sebelumnya
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasNext || isLoading}
              onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
              className="h-8 rounded-lg border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#0F172A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              Berikutnya
              <ChevronRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

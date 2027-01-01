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

const OPERATION_OPTIONS: Array<{
  value: AuditOperationType | "ALL"
  label: string
}> = [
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
      return "border-[#B8EAEA] bg-[#EBF9F9] text-[#066E6E] dark:border-teal-500/35 dark:bg-[#EBF9F9]0/10 dark:text-[#0BB8B8]"
    case "DECODE":
      return "border-slate-300 bg-[#EEF2F7] text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
    case "FORENSICS":
      return "border-[#DDE4EE] bg-white text-slate-700 dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-300"
  }
}

export function AuditLedgerTab({ refreshKey }: AuditLedgerTabProps) {
  const [operationFilter, setOperationFilter] = useState<
    AuditOperationType | "ALL"
  >("ALL")
  const [statusFilter, setStatusFilter] = useState<AuditStatusType | "ALL">(
    "ALL"
  )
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
      <CardHeader className="p-5 pb-4 sm:p-6 sm:pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#0A1520] sm:text-base dark:text-slate-100">
              <Database
                className="h-4 w-4 text-[#066E6E] dark:text-[#0BB8B8]"
                aria-hidden="true"
              />
              <span>Audit Ledger (Zero-Plaintext)</span>
              <Badge variant="success" className="text-[10px] font-semibold">
                <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                Verified
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
              Riwayat metadata forensik SQLite WAL dari{" "}
              <code className="font-mono font-semibold text-[#066E6E] dark:text-[#0BB8B8]">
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
            className="h-9 rounded-lg border-[#DDE4EE] bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-[#EEF2F7]/65 dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-200"
          >
            <RefreshCw
              className={cn("mr-1.5 h-3.5 w-3.5", isLoading && "animate-spin")}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>

        <div className="mt-2 rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#5B6D82] dark:border-slate-800 dark:bg-[#0A1520] dark:text-slate-300">
          <strong className="text-[#0A1520] dark:text-slate-100">
            Catatan Integritas:
          </strong>{" "}
          Kolom <code className="font-mono font-semibold">payload_sha256</code>{" "}
          memuat hash SHA-256 payload EHR untuk{" "}
          <code className="font-mono">ENCODE</code> /{" "}
          <code className="font-mono">DECODE</code> (sukses), atau hash artefak
          citra stego untuk <code className="font-mono">FORENSICS</code>.{" "}
          <em>
            (Kegagalan DECODE belum disimpan ke SQLite karena skema{" "}
            <code className="font-mono">NOT NULL</code> di{" "}
            <code className="font-mono">docs/DATABASE.md</code>.)
          </em>
        </div>

        {/* Unified Slate + Clinical Teal Filters */}
        <div className="mt-3 flex flex-col gap-3 rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 p-3 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-[#0A1520]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold text-[#5B6D82] dark:text-slate-300">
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
                    "rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                    active
                      ? "border-[#088080] bg-[#088080] text-white dark:border-[#0BB8B8] dark:bg-[#0BB8B8] dark:text-[#060C14]"
                      : "border-[#DDE4EE] bg-white text-slate-700 hover:border-[#0BB8B8] dark:border-slate-700 dark:bg-[#0D1826] dark:text-slate-300"
                  )}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold text-[#5B6D82] dark:text-slate-300">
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
                    "rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                    active
                      ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-[#EEF2F7] dark:text-slate-950"
                      : "border-[#DDE4EE] bg-white text-slate-700 hover:border-slate-400 dark:border-slate-700 dark:bg-[#0D1826] dark:text-slate-300"
                  )}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 p-5 pt-0 sm:p-6 sm:pt-0">
        {error && (
          <div
            role="alert"
            className="space-y-1.5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/35 dark:text-rose-200"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold text-rose-800 dark:text-rose-300">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                {error.title}
              </span>
              {error.status !== null && (
                <Badge variant="destructive" className="font-mono text-[10px]">
                  HTTP {error.status}
                </Badge>
              )}
            </div>
            <p className="flex items-start gap-1.5 text-[11px] text-rose-800/95 dark:text-rose-200/90">
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{error.detail}</span>
            </p>
          </div>
        )}

        {isLoading && !data && (
          <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-[#EEF2F7]/65 p-10 text-xs text-[#5B6D82] dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-400">
            <RefreshCw
              className="h-4 w-4 animate-spin text-[#0BB8B8] dark:text-[#0BB8B8]"
              aria-hidden="true"
            />
            Memuat riwayat audit dari SQLite WAL...
          </div>
        )}

        {!isLoading && !error && items.length === 0 && (
          <div className="rounded-lg border border-dashed border-slate-300 bg-[#EEF2F7]/65 p-10 text-center text-xs text-[#5B6D82] dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-400">
            Belum ada catatan audit yang cocok dengan filter aktif. Jalankan{" "}
            <strong className="text-[#0A1520] dark:text-slate-200">
              Encode
            </strong>
            ,{" "}
            <strong className="text-[#0A1520] dark:text-slate-200">
              Extract
            </strong>
            , atau{" "}
            <strong className="text-[#0A1520] dark:text-slate-200">
              Audit Forensik
            </strong>{" "}
            agar transaksi tercatat otomatis.
          </div>
        )}

        {items.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-[#DDE4EE] dark:border-slate-800">
            <Table>
              <TableHeader className="bg-[#EEF2F7]/65 dark:bg-[#0A1520]">
                <TableRow className="border-[#DDE4EE] hover:bg-transparent dark:border-slate-800">
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                    #ID
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                    Waktu (UTC)
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                    Operasi
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                    Status
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                    Citra &amp; Dimensi
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                    Kompresi
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                    PSNR / SSIM
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                    χ² (p)
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                    SHA-256
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-right text-xs font-semibold text-[#5B6D82] dark:text-slate-300">
                    Durasi
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs">
                {items.map((row) => (
                  <TableRow
                    key={row.id}
                    className="border-[#DDE4EE] hover:bg-[#EEF2F7]/65/70 dark:border-slate-800 dark:hover:bg-slate-800/40"
                  >
                    <TableCell className="tabular-nums font-mono font-semibold text-[#0A1520] dark:text-slate-100">
                      #{row.id}
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums font-mono text-[11px] text-[#5B6D82] dark:text-slate-300">
                      {row.timestamp}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn(
                          "font-mono text-[10px] font-semibold",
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
                      <span
                        className="block max-w-[160px] truncate font-mono text-[11px] font-medium text-[#0A1520] dark:text-slate-100"
                        title={row.image_filename}
                      >
                        {row.image_filename}
                      </span>
                      <span className="tabular-nums font-mono text-[10px] text-[#5B6D82] dark:text-slate-400">
                        {row.image_width}×{row.image_height} px
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums font-mono text-[11px] text-[#5B6D82] dark:text-slate-300">
                      {row.raw_payload_bytes !== null &&
                      row.compressed_payload_bytes !== null ? (
                        <>
                          <span>
                            {row.raw_payload_bytes}B →{" "}
                            {row.compressed_payload_bytes}B
                          </span>
                          {row.compression_ratio !== null && (
                            <span className="block text-[10px] text-[#066E6E] dark:text-[#0BB8B8]">
                              {row.compression_ratio.toFixed(2)}:1
                            </span>
                          )}
                        </>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums font-mono text-[11px] text-[#5B6D82] dark:text-slate-300">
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
                    <TableCell className="tabular-nums font-mono text-[11px] text-[#5B6D82] dark:text-slate-300">
                      {row.chi_square_p_val !== null
                        ? row.chi_square_p_val.toFixed(4)
                        : "-"}
                    </TableCell>
                    <TableCell>
                      <code
                        className="font-mono text-[10px] text-[#066E6E] dark:text-[#0BB8B8]"
                        title={row.payload_sha256}
                      >
                        {row.payload_sha256.slice(0, 12)}…
                      </code>
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums text-right font-mono text-[11px] text-slate-700 dark:text-slate-200">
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
          <span className="tabular-nums text-[#5B6D82] dark:text-slate-400">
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
              className="h-8 rounded-lg border-[#DDE4EE] bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-200"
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
              className="h-8 rounded-lg border-[#DDE4EE] bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-200"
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

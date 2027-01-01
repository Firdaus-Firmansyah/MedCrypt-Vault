import { useEffect, useRef, useState } from "react"
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileImage,
  RefreshCw,
  ShieldAlert,
  Sliders,
  Unlock,
  Upload,
} from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import {
  extractPipeline,
  parseApiError,
  type ExtractResponse,
  type ParsedApiError,
} from "@/lib/api"
import { downloadJsonFile, formatBer, formatBytes } from "@/lib/securityUtils"
import { cn } from "@/lib/utils"

interface ExtractRestoreTabProps {
  stegoFile: File | null
  stegoPreviewUrl: string | null
  onSelectStegoFile: (file: File) => void
  initialDelta: number
  isStegoFromEncode?: boolean
  onExtractComplete?: () => void
}

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024

function formatRecordValue(val: unknown): string {
  if (val === null || val === undefined) return "-"
  if (typeof val === "string") return val
  if (typeof val === "number" || typeof val === "boolean") return String(val)
  return JSON.stringify(val, null, 2)
}

export function ExtractRestoreTab({
  stegoFile,
  stegoPreviewUrl,
  onSelectStegoFile,
  initialDelta,
  isStegoFromEncode = false,
  onExtractComplete,
}: ExtractRestoreTabProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [extractPassphrase, setExtractPassphrase] = useState("")
  const [extractDelta, setExtractDelta] = useState<number[]>([initialDelta])
  const [showPass, setShowPass] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [isExtracting, setIsExtracting] = useState(false)
  const [extractResult, setExtractResult] = useState<ExtractResponse | null>(
    null
  )
  const [extractError, setExtractError] = useState<ParsedApiError | null>(null)

  useEffect(() => {
    setExtractDelta([initialDelta])
  }, [initialDelta])

  // Clear previously recovered record whenever a new stego file is loaded
  useEffect(() => {
    setExtractResult(null)
    setExtractError(null)
  }, [stegoFile])

  const handleFilePick = (file: File | undefined) => {
    if (!file) return
    const typeOk = file.type === "image/png"
    const extOk = /\.png$/i.test(file.name)
    if (!typeOk && !extOk) {
      toast.error("Citra stego harus berformat PNG lossless.")
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error("Ukuran citra stego melebihi batas aman 15 MB.")
      return
    }
    onSelectStegoFile(file)
    setExtractResult(null)
    setExtractError(null)
    toast.info(`Citra stego dimuat: ${file.name}`)
  }

  const handleExtract = async () => {
    if (!stegoFile) {
      toast.error("Unggah atau encode citra stego PNG terlebih dahulu.")
      return
    }
    if (!extractPassphrase) {
      toast.error("Masukkan passphrase rahasia dokter terlebih dahulu.")
      return
    }

    setIsExtracting(true)
    setExtractResult(null)
    setExtractError(null)

    try {
      const result = await extractPipeline({
        stegoImage: stegoFile,
        passphrase: extractPassphrase,
        quantizationStep: extractDelta[0],
      })
      setExtractResult(result)
      onExtractComplete?.()
      toast.success(result.message)
    } catch (err) {
      const parsed = parseApiError(err)
      setExtractError(parsed)
      toast.error(`${parsed.title}: ${parsed.detail}`)
    } finally {
      setIsExtracting(false)
    }
  }

  const handleDownloadJson = () => {
    if (!extractResult) return
    downloadJsonFile("resume_medis_terpulihkan.json", {
      verified_by: "MedCrypt-Vault API (/api/v1/pipeline/extract)",
      execution_time_ms: extractResult.execution_time_ms,
      integrity: extractResult.integrity,
      patient_record: extractResult.patient_record,
      exported_at: new Date().toISOString(),
    })
    toast.success("Resume medis JSON berhasil diunduh.")
  }

  const recordEntries = extractResult
    ? Object.entries(extractResult.patient_record)
    : []

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Card className="clinical-card">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#1E293B]">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#12A89D]">
                <Unlock className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>
                Ekstraksi &amp; Pemulihan{" "}
                <span className="text-[#12A89D]">Rekam Medis</span>
              </span>
            </CardTitle>
            <Badge
              variant="secondary"
              className="px-3 py-0.5 text-[10px] font-semibold"
            >
              Live API • POST /pipeline/extract
            </Badge>
          </div>
          <CardDescription className="text-xs text-[#64748B]">
            Alur ekstraksi asli: Baca bit sub-band LH/HL → Validasi header
            90-byte{" "}
            <code className="font-mono font-semibold text-[#0E7A72]">MCVT</code>{" "}
            → Verifikasi tag AES-256-GCM → Dekompresi Huffman + LZ77 → Cocokkan
            SHA-256.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5 text-xs">
          {/* Drag-and-drop Stego Image Zone */}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setIsDragging(false)
              handleFilePick(e.dataTransfer.files[0])
            }}
            className={cn(
              "flex w-full flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed p-5 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12A89D] sm:flex-row sm:text-left",
              isDragging
                ? "border-[#12A89D] bg-[#E0F5F4]/60"
                : "border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#12A89D] hover:bg-[#F6FBFB]"
            )}
          >
            {/* Dark clinical viewer box for X-Ray diagnostic contrast */}
            <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#0F172A] bg-[#0F172A] p-1">
              {stegoPreviewUrl ? (
                <img
                  src={stegoPreviewUrl}
                  alt={`Pratinjau citra stego ${stegoFile?.name ?? ""}`}
                  className="h-full w-full rounded-lg object-cover"
                />
              ) : (
                <FileImage
                  className="h-8 w-8 text-slate-500"
                  aria-hidden="true"
                />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <FileImage
                  className="h-4 w-4 text-[#12A89D]"
                  aria-hidden="true"
                />
                <span className="truncate font-mono text-sm font-bold text-[#1E293B]">
                  {stegoFile ? stegoFile.name : "Belum ada citra stego dipilih"}
                </span>
                {stegoFile && isStegoFromEncode && (
                  <Badge variant="success" className="text-[10px]">
                    Dari Tab 1
                  </Badge>
                )}
              </div>
              <p className="text-[#64748B]">
                {stegoFile
                  ? `Ukuran: ${formatBytes(stegoFile.size)} • Klik atau seret PNG lain untuk mengganti.`
                  : "Seret berkas stego PNG hasil Encode ke sini atau klik untuk memilih berkas (maks. 15 MB)."}
              </p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E0F5F4] px-3 py-1 text-[11px] font-semibold text-[#0E7A72]">
                <Upload className="h-3 w-3" aria-hidden="true" />
                Pilih Citra Stego (.png lossless)
              </span>
            </div>
          </button>

          <input
            ref={inputRef}
            type="file"
            accept=".png,image/png"
            className="hidden"
            onChange={(e) => {
              handleFilePick(e.target.files?.[0])
              e.target.value = ""
            }}
          />

          {/* Quantization Step (Δ) matching Encode */}
          <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="ext-delta-slider"
                className="flex items-center gap-1.5 font-semibold text-[#334155]"
              >
                <Sliders
                  className="h-3.5 w-3.5 text-[#12A89D]"
                  aria-hidden="true"
                />
                Langkah Kuantisasi DWT (Δ)
              </Label>
              <span className="tabular-nums rounded-full border border-[#CBEBE9] bg-white px-2.5 py-0.5 font-mono text-xs font-bold text-[#0E7A72]">
                Δ = {extractDelta[0]}
              </span>
            </div>
            <Slider
              id="ext-delta-slider"
              value={extractDelta}
              onValueChange={setExtractDelta}
              min={2}
              max={6}
              step={1}
              aria-label="Langkah kuantisasi DWT untuk ekstraksi"
            />
            <p className="text-[11px] text-[#64748B]">
              Wajib sama dengan nilai Δ yang digunakan saat proses Encode
              (default: 4, rentang 2–6).
            </p>
          </div>

          {/* Passphrase input */}
          <div className="space-y-2">
            <Label htmlFor="ext-pass" className="font-semibold text-[#334155]">
              Passphrase Rahasia Dokter
            </Label>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Input
                  id="ext-pass"
                  type={showPass ? "text" : "password"}
                  value={extractPassphrase}
                  onChange={(e) => {
                    setExtractPassphrase(e.target.value)
                    if (extractError) setExtractError(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      void handleExtract()
                    }
                  }}
                  autoComplete="off"
                  placeholder="Masukkan passphrase yang dipakai saat Encode..."
                  className="border-[#E2E8F0] bg-[#F8FAFC] pr-10 font-mono text-xs text-[#1E293B] placeholder:text-[#94A3B8] focus-visible:border-[#12A89D] focus-visible:ring-2 focus-visible:ring-[#12A89D]/25"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((prev) => !prev)}
                  aria-label={
                    showPass ? "Sembunyikan passphrase" : "Tampilkan passphrase"
                  }
                  aria-pressed={showPass}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#64748B] hover:bg-[#E0F5F4] hover:text-[#0E7A72] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12A89D]"
                >
                  {showPass ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <Button
                type="button"
                onClick={() => {
                  void handleExtract()
                }}
                disabled={isExtracting || !stegoFile || !extractPassphrase}
                className="shrink-0 rounded-xl bg-[#12A89D] px-4 text-xs font-bold text-white shadow-[0_6px_16px_rgba(18,168,157,0.28)] hover:bg-[#0F8F86] disabled:bg-[#CBD5E1] disabled:text-[#64748B]"
              >
                {isExtracting ? (
                  <RefreshCw
                    className="mr-1.5 h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Unlock className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                )}
                {isExtracting ? "Mengekstrak..." : "Bongkar & Verifikasi"}
              </Button>
            </div>
          </div>

          {/* Empty state guidance */}
          {!extractResult && !extractError && !isExtracting && (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-[11px] text-[#64748B]">
              Belum ada proses ekstraksi aktif. Pilih citra stego PNG, masukkan
              passphrase dokter, lalu klik{" "}
              <strong className="text-[#1E293B]">Bongkar &amp; Verifikasi</strong>.
            </div>
          )}

          {/* Success State */}
          {extractResult && (
            <div
              role="status"
              aria-live="polite"
              className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/35 dark:text-emerald-100"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 pb-2 dark:border-emerald-500/30">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2
                    className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  {extractResult.message}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant={
                      extractResult.integrity.auth_tag_verified
                        ? "success"
                        : "destructive"
                    }
                    className="text-[10px]"
                  >
                    GCM Tag{" "}
                    {extractResult.integrity.auth_tag_verified
                      ? "Valid"
                      : "Invalid"}
                  </Badge>
                  <Badge
                    variant={
                      extractResult.integrity.sha256_verified
                        ? "success"
                        : "destructive"
                    }
                    className="text-[10px]"
                  >
                    SHA-256{" "}
                    {extractResult.integrity.sha256_verified
                      ? "Match"
                      : "Mismatch"}
                  </Badge>
                  <Badge variant="outline" className="bg-white text-[10px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                    BER:{" "}
                    {formatBer(extractResult.integrity.bit_error_rate_percent)}
                  </Badge>
                  <Badge variant="outline" className="bg-white text-[10px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                    {extractResult.execution_time_ms.toFixed(1)} ms
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 text-[11px] sm:grid-cols-2">
                {recordEntries.map(([key, value]) => {
                  const isComplex =
                    typeof value === "object" && value !== null
                  return (
                    <div
                      key={key}
                      className={cn(isComplex && "sm:col-span-2")}
                    >
                      <span className="block font-semibold uppercase tracking-wider text-emerald-700/80 dark:text-emerald-300/90">
                        {key}
                      </span>
                      {isComplex ? (
                        <pre className="mt-1 max-h-56 overflow-auto rounded-lg border border-emerald-200 bg-white/80 p-2.5 font-mono text-[11px] text-[#1E293B] dark:border-emerald-500/30 dark:bg-slate-900/80 dark:text-slate-100">
                          {formatRecordValue(value)}
                        </pre>
                      ) : (
                        <span className="break-words font-medium text-[#1E293B] dark:text-slate-100">
                          {formatRecordValue(value)}
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>

              <div className="rounded-lg border border-emerald-200 bg-white/70 px-3 py-2 text-[10px] dark:border-emerald-500/30 dark:bg-slate-900/70">
                <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                  SHA-256 Payload:{" "}
                </span>
                <code className="break-all font-mono text-[#0E7A72] dark:text-teal-300">
                  {extractResult.integrity.payload_sha256}
                </code>
              </div>

              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadJson}
                  className="rounded-lg border-emerald-300 bg-white text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Unduh Resume Medis (JSON)
                </Button>
              </div>
            </div>
          )}

          {/* Failure State (RFC 7807 Fail-Closed) */}
          {extractError && (
            <div
              role="alert"
              className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-rose-700 dark:text-rose-300">
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  {extractError.title}
                </div>
                {extractError.status !== null && (
                  <Badge variant="destructive" className="font-mono text-[10px]">
                    HTTP {extractError.status}
                  </Badge>
                )}
              </div>
              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-rose-700/95 dark:text-rose-200/90">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400"
                  aria-hidden="true"
                />
                <span>{extractError.detail}</span>
              </p>
              {extractError.errors && extractError.errors.length > 0 && (
                <ul className="list-inside list-disc space-y-0.5 rounded-lg border border-rose-200 bg-white/70 p-2.5 text-[11px] text-rose-700 dark:border-rose-500/30 dark:bg-slate-900/70 dark:text-rose-200">
                  {extractError.errors.map((issue, idx) => (
                    <li key={`${issue.loc.join(".")}-${idx}`}>
                      <span className="font-mono font-semibold">
                        {issue.loc.join(".")}
                      </span>
                      : {issue.msg}
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[10px] font-medium text-rose-600/90 dark:text-rose-300/90">
                Kebijakan fail-closed: tidak ada fragmen plaintext maupun data
                sebelumnya yang ditampilkan saat verifikasi gagal.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

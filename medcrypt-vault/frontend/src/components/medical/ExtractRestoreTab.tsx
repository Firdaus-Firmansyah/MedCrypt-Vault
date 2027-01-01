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
        <CardHeader className="p-5 pb-4 sm:p-6 sm:pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#0A1520] sm:text-base dark:text-slate-100">
              <Unlock
                className="h-4 w-4 text-[#066E6E] dark:text-[#0BB8B8]"
                aria-hidden="true"
              />
              <span>Ekstraksi &amp; Pemulihan Rekam Medis</span>
            </CardTitle>
            <Badge
              variant="outline"
              className="font-mono text-[10px] font-medium"
            >
              POST /api/v1/pipeline/extract
            </Badge>
          </div>
          <CardDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
            Baca bit sub-band LH/HL → validasi header{" "}
            <code className="font-mono font-semibold text-[#066E6E] dark:text-[#0BB8B8]">
              MCVT
            </code>{" "}
            90-byte → cek tag AES-256-GCM → dekompresi Huffman + LZ77 → cocokkan
            SHA-256.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5 p-5 pt-0 text-xs sm:p-6 sm:pt-0">
          {/* Stego Dropzone */}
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
              "flex w-full flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8] sm:flex-row sm:text-left",
              isDragging
                ? "border-[#0BB8B8] bg-[#EBF9F9] dark:bg-teal-950/30"
                : "border-slate-300 bg-[#EEF2F7]/65 hover:border-[#0BB8B8] hover:bg-[#EBF9F9]/70 dark:border-slate-700 dark:bg-[#0A1520] dark:hover:border-[#0BB8B8]"
            )}
          >
            <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-800 bg-[#020617] p-1">
              {stegoPreviewUrl ? (
                <img
                  src={stegoPreviewUrl}
                  alt={`Pratinjau citra stego ${stegoFile?.name ?? ""}`}
                  className="h-full w-full rounded object-cover"
                />
              ) : (
                <FileImage
                  className="h-8 w-8 text-[#5B6D82]"
                  aria-hidden="true"
                />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <span className="truncate font-mono text-sm font-semibold text-[#0A1520] dark:text-slate-100">
                  {stegoFile ? stegoFile.name : "Belum ada citra stego dipilih"}
                </span>
                {stegoFile && isStegoFromEncode && (
                  <Badge variant="success" className="text-[10px]">
                    Dari Tab 1
                  </Badge>
                )}
              </div>
              <p className="text-[#5B6D82] dark:text-slate-400">
                {stegoFile
                  ? `Ukuran: ${formatBytes(stegoFile.size)} · Klik atau seret PNG lain untuk mengganti.`
                  : "Seret berkas stego PNG hasil Encode ke sini atau klik untuk memilih berkas (maks. 15 MB)."}
              </p>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#DDE4EE] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#066E6E] dark:border-slate-700 dark:bg-[#0D1826] dark:text-[#0BB8B8]">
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

          {/* Quantization Step */}
          <div className="space-y-2 rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 p-3.5 dark:border-slate-800 dark:bg-[#0A1520]">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="ext-delta-slider"
                className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300"
              >
                <Sliders
                  className="h-3.5 w-3.5 text-[#066E6E] dark:text-[#0BB8B8]"
                  aria-hidden="true"
                />
                Langkah Kuantisasi DWT (Δ)
              </Label>
              <span className="tabular-nums rounded-md border border-[#DDE4EE] bg-white px-2 py-0.5 font-mono text-xs font-semibold text-[#066E6E] dark:border-slate-700 dark:bg-[#0D1826] dark:text-[#0BB8B8]">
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
              trackClassName="bg-slate-200 dark:bg-slate-800"
              rangeClassName="bg-[#0BB8B8] dark:bg-[#0BB8B8]"
              thumbClassName="border-[#066E6E] focus-visible:ring-[#0BB8B8]/25 dark:border-[#0BB8B8]"
              aria-label="Langkah kuantisasi DWT untuk ekstraksi"
            />
            <p className="text-[11px] text-[#5B6D82] dark:text-slate-400">
              Wajib sama dengan nilai Δ saat proses Encode (default: 4, rentang
              2–6).
            </p>
          </div>

          {/* Passphrase Input & Submit */}
          <div className="space-y-2">
            <Label
              htmlFor="ext-pass"
              className="font-semibold text-slate-700 dark:text-slate-300"
            >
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
                  className="h-10 rounded-lg border-[#DDE4EE] bg-[#EEF2F7]/65 pr-10 font-mono text-xs text-[#0A1520] placeholder:text-slate-400 focus-visible:border-[#0BB8B8] focus-visible:ring-2 focus-visible:ring-[#0BB8B8]/20 dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-100 dark:focus-visible:border-[#0BB8B8]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((prev) => !prev)}
                  aria-label={
                    showPass ? "Sembunyikan passphrase" : "Tampilkan passphrase"
                  }
                  aria-pressed={showPass}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#5B6D82] hover:bg-slate-200/70 hover:text-[#0A1520] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8] dark:text-slate-400 dark:hover:bg-slate-700"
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
                className="h-10 shrink-0 rounded-full bg-[#088080] px-5 text-xs font-semibold text-white hover:bg-[#066B6B] disabled:bg-[#DDE4EE] disabled:text-[#5B6D82] dark:bg-[#0BB8B8] dark:text-[#060C14] dark:hover:bg-[#19CCCC] dark:hover:text-[#060C14] dark:disabled:bg-slate-800 dark:disabled:text-[#5B6D82]"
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

          {!extractResult && !extractError && !isExtracting && (
            <div className="rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 p-3.5 text-[11px] text-[#5B6D82] dark:border-slate-800 dark:bg-[#0A1520] dark:text-slate-400">
              Pilih citra stego PNG, masukkan passphrase dokter, lalu klik{" "}
              <strong className="text-[#0A1520] dark:text-slate-200">
                Bongkar &amp; Verifikasi
              </strong>
              .
            </div>
          )}

          {/* Success State */}
          {extractResult && (
            <div
              role="status"
              aria-live="polite"
              className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/75 p-4 text-emerald-950 dark:border-emerald-500/35 dark:bg-emerald-950/30 dark:text-emerald-100"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 pb-2.5 dark:border-emerald-500/25">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-900 dark:text-emerald-200">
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
                  <Badge
                    variant="outline"
                    className="bg-white font-mono text-[10px] dark:border-slate-700 dark:bg-[#0D1826] dark:text-slate-200"
                  >
                    BER:{" "}
                    {formatBer(extractResult.integrity.bit_error_rate_percent)}
                  </Badge>
                  <Badge
                    variant="outline"
                    className="bg-white font-mono text-[10px] dark:border-slate-700 dark:bg-[#0D1826] dark:text-slate-200"
                  >
                    {extractResult.execution_time_ms.toFixed(1)} ms
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 text-[11px] sm:grid-cols-2">
                {recordEntries.map(([key, value]) => {
                  const isComplex = typeof value === "object" && value !== null
                  return (
                    <div key={key} className={cn(isComplex && "sm:col-span-2")}>
                      <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-800/80 dark:text-emerald-300/90">
                        {key}
                      </span>
                      {isComplex ? (
                        <pre className="mt-1 max-h-56 overflow-auto rounded-lg border border-emerald-200 bg-white/90 p-2.5 font-mono text-[11px] text-[#0A1520] dark:border-emerald-500/25 dark:bg-[#0D1826] dark:text-slate-100">
                          {formatRecordValue(value)}
                        </pre>
                      ) : (
                        <span className="break-words font-medium text-[#0A1520] dark:text-slate-100">
                          {formatRecordValue(value)}
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>

              <div className="rounded-lg border border-emerald-200 bg-white/80 px-3 py-2 text-[10px] dark:border-emerald-500/25 dark:bg-[#0D1826]">
                <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                  SHA-256 Payload:{" "}
                </span>
                <code className="break-all font-mono text-slate-700 dark:text-emerald-200">
                  {extractResult.integrity.payload_sha256}
                </code>
              </div>

              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadJson}
                  className="rounded-lg border-emerald-300 bg-white text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-[#0D1826] dark:text-emerald-300 dark:hover:bg-emerald-950/60"
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Unduh Resume Medis (JSON)
                </Button>
              </div>
            </div>
          )}

          {/* Fail-Closed Error State */}
          {extractError && (
            <div
              role="alert"
              className="space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/35 dark:text-rose-200"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-rose-800 dark:text-rose-300">
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  {extractError.title}
                </div>
                {extractError.status !== null && (
                  <Badge variant="destructive" className="font-mono text-[10px]">
                    HTTP {extractError.status}
                  </Badge>
                )}
              </div>
              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-rose-800/95 dark:text-rose-200/90">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400"
                  aria-hidden="true"
                />
                <span>{extractError.detail}</span>
              </p>
              {extractError.errors && extractError.errors.length > 0 && (
                <ul className="list-inside list-disc space-y-0.5 rounded-lg border border-rose-200 bg-white/80 p-2.5 text-[11px] text-rose-800 dark:border-rose-500/30 dark:bg-slate-900/70 dark:text-rose-200">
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
              <p className="text-[10px] font-medium text-rose-700/90 dark:text-rose-300/90">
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

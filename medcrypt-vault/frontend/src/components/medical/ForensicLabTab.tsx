import { useEffect, useMemo, useRef, useState } from "react"
import {
  Activity,
  AlertTriangle,
  BarChart3 as BarChartIcon,
  Eye,
  FileImage,
  Layers,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Upload,
} from "lucide-react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts"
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
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import {
  compareForensics,
  parseApiError,
  resolveApiUrl,
  type ForensicsCompareResponse,
  type ParsedApiError,
} from "@/lib/api"
import { formatBer, formatBytes, formatPsnr } from "@/lib/securityUtils"
import { cn } from "@/lib/utils"

type SubbandKey = "LL" | "LH" | "HL" | "HH"
type HistogramMode = "grouped" | "full"

interface ForensicLabTabProps {
  coverFile: File | null
  coverName: string
  coverUrl: string
  stegoFile: File | null
  stegoUrl: string | null
  delta: number
  onSelectCoverFile: (file: File) => void
  onSelectStegoFile: (file: File) => void
  onResolveCoverFile: () => Promise<File>
  onCoverEntropyUpdate?: (entropy: number | null) => void
  isDarkMode?: boolean
  onForensicsComplete?: () => void
}

const COVER_ACCEPTED_TYPES = [
  "image/png",
  "image/tiff",
  "image/bmp",
  "image/x-ms-bmp",
]
const COVER_ACCEPTED_EXT = /\.(png|tiff?|bmp)$/i
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024

export function ForensicLabTab({
  coverFile,
  coverName,
  coverUrl,
  stegoFile,
  stegoUrl,
  delta,
  onSelectCoverFile,
  onSelectStegoFile,
  onResolveCoverFile,
  onCoverEntropyUpdate,
  isDarkMode = false,
  onForensicsComplete,
}: ForensicLabTabProps) {
  const coverInputRef = useRef<HTMLInputElement>(null)
  const stegoInputRef = useRef<HTMLInputElement>(null)

  const [splitPercent, setSplitPercent] = useState<number[]>([50])
  const [amplification, setAmplification] = useState<number[]>([20])
  const [showDiffAmplified, setShowDiffAmplified] = useState(false)
  const [activeSubband, setActiveSubband] = useState<SubbandKey>("LH")
  const [histogramMode, setHistogramMode] = useState<HistogramMode>("grouped")

  const [isComparing, setIsComparing] = useState(false)
  const [result, setResult] = useState<ForensicsCompareResponse | null>(null)
  const [error, setError] = useState<ParsedApiError | null>(null)
  const [diffImgFailed, setDiffImgFailed] = useState(false)
  const [dwtImgFailed, setDwtImgFailed] = useState(false)

  // Clear stale forensic report whenever either image changes
  useEffect(() => {
    setResult(null)
    setError(null)
    setDiffImgFailed(false)
    setDwtImgFailed(false)
    onCoverEntropyUpdate?.(null)
  }, [coverFile, coverUrl, stegoFile, onCoverEntropyUpdate])

  const handleCoverPick = (file: File | undefined) => {
    if (!file) return
    const typeOk = file.type ? COVER_ACCEPTED_TYPES.includes(file.type) : false
    const extOk = COVER_ACCEPTED_EXT.test(file.name)
    if (!typeOk && !extOk) {
      toast.error(
        "Format citra cover tidak didukung. Gunakan PNG, TIFF, atau BMP."
      )
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error("Ukuran citra cover melebihi batas aman 15 MB.")
      return
    }
    onSelectCoverFile(file)
  }

  const handleStegoPick = (file: File | undefined) => {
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
    toast.info(`Citra stego untuk audit dimuat: ${file.name}`)
  }

  const handleRunCompare = async () => {
    if (!stegoFile) {
      toast.error(
        "Pilih citra stego PNG atau jalankan Encode di Tab 1 terlebih dahulu."
      )
      return
    }

    setIsComparing(true)
    setError(null)
    setDiffImgFailed(false)
    setDwtImgFailed(false)

    try {
      const resolvedCover = await onResolveCoverFile()
      const data = await compareForensics({
        coverImage: resolvedCover,
        stegoImage: stegoFile,
        amplification: amplification[0],
        curvePoints: 20,
        significanceLevel: 0.05,
      })
      setResult(data)
      setShowDiffAmplified(true)
      onCoverEntropyUpdate?.(data.metrics.entropy_cover)
      onForensicsComplete?.()
      toast.success(
        `Audit forensik selesai (${data.execution_time_ms.toFixed(1)} ms) — PSNR: ${formatPsnr(data.metrics.psnr_db)}`
      )
    } catch (err) {
      const parsed = parseApiError(err)
      setResult(null)
      setError(parsed)
      toast.error(`${parsed.title}: ${parsed.detail}`)
    } finally {
      setIsComparing(false)
    }
  }

  const chiSquareData = useMemo(() => {
    if (!result) return []
    return result.chi_square_curve.map((pt) => ({
      block: `${pt.sample_percent.toFixed(0)}%`,
      pValue: pt.p_value,
      chiSquare: pt.chi_square_statistic,
      pixelCount: pt.pixel_count,
      lsbProb: pt.lsb_embedding_probability,
    }))
  }, [result])

  const histogramData = useMemo(() => {
    if (!result) return []
    const { cover, stego } = result.histogram
    if (histogramMode === "full") {
      return cover.map((count, bin) => ({
        bin: String(bin),
        original: count,
        stego: stego[bin] ?? 0,
      }))
    }
    const grouped: Array<{ bin: string; original: number; stego: number }> = []
    for (let g = 0; g < 8; g++) {
      const start = g * 32
      const end = start + 32
      let origSum = 0
      let stegoSum = 0
      for (let i = start; i < end; i++) {
        origSum += cover[i] ?? 0
        stegoSum += stego[i] ?? 0
      }
      grouped.push({
        bin: `${start}-${end - 1}`,
        original: origSum,
        stego: stegoSum,
      })
    }
    return grouped
  }, [result, histogramMode])

  const diffMapUrl = result
    ? resolveApiUrl(result.visualization_urls.difference_map_url)
    : null
  const dwtSubbandUrl = result
    ? resolveApiUrl(result.visualization_urls.dwt_subband_url)
    : null

  const chartGridColor = isDarkMode ? "#1E293B" : "#E2E8F0"
  const chartAxisColor = isDarkMode ? "#94A3B8" : "#64748B"
  const chartLegendColor = isDarkMode ? "#CBD5E1" : "#475569"
  const tooltipContentStyle = {
    backgroundColor: isDarkMode ? "#0D1826" : "#FFFFFF",
    borderColor: isDarkMode ? "#334155" : "#CBD5E1",
    borderRadius: "8px",
    fontSize: 12,
    color: isDarkMode ? "#F1F5F9" : "#0F172A",
    boxShadow: "none",
  }

  return (
    <div className="space-y-5">
      {/* Control Card */}
      <Card className="clinical-card">
        <CardHeader className="p-5 pb-3 sm:p-6 sm:pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#0A1520] sm:text-base dark:text-slate-100">
              <Activity
                className="h-4 w-4 text-[#066E6E] dark:text-[#0BB8B8]"
                aria-hidden="true"
              />
              <span>Audit Forensik Cover vs Stego</span>
            </CardTitle>
            <Badge variant="outline" className="font-mono text-[10px]">
              POST /api/v1/forensics/compare
            </Badge>
          </div>
          <CardDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
            Bandingkan citra cover asli dengan stego PNG lossless untuk
            menghitung MSE, PSNR, SSIM, entropi, kurva Chi-Square (χ²),
            histogram 256-bin, peta selisih piksel, dan sub-band DWT aktual.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4 p-5 pt-0 text-xs sm:p-6 sm:pt-0">
          <input
            ref={coverInputRef}
            type="file"
            accept=".png,.tif,.tiff,.bmp,image/png,image/tiff,image/bmp"
            className="hidden"
            onChange={(e) => {
              handleCoverPick(e.target.files?.[0])
              e.target.value = ""
            }}
          />
          <input
            ref={stegoInputRef}
            type="file"
            accept=".png,image/png"
            className="hidden"
            onChange={(e) => {
              handleStegoPick(e.target.files?.[0])
              e.target.value = ""
            }}
          />

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <button
              type="button"
              onClick={() => coverInputRef.current?.click()}
              className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-[#EEF2F7]/65 p-3 text-left transition-colors hover:border-[#0BB8B8] hover:bg-[#EBF9F9]/70 dark:border-slate-700 dark:bg-[#0A1520] dark:hover:border-[#0BB8B8]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#020617]">
                  <img
                    src={coverUrl}
                    alt="Cover"
                    onError={(e) => {
                      e.currentTarget.style.visibility = "hidden"
                    }}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#5B6D82] dark:text-slate-400">
                    Cover Image (PNG/TIFF/BMP)
                  </span>
                  <span className="block truncate font-mono text-xs font-semibold text-[#0A1520] dark:text-slate-100">
                    {coverName}
                  </span>
                  <span className="text-[10px] text-[#5B6D82] dark:text-slate-400">
                    {coverFile ? formatBytes(coverFile.size) : "Sampel bawaan"}
                  </span>
                </div>
              </div>
              <Upload
                className="h-4 w-4 shrink-0 text-[#066E6E] dark:text-[#0BB8B8]"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => stegoInputRef.current?.click()}
              className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-[#EEF2F7]/65 p-3 text-left transition-colors hover:border-[#0BB8B8] hover:bg-[#EBF9F9]/70 dark:border-slate-700 dark:bg-[#0A1520] dark:hover:border-[#0BB8B8]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#020617]">
                  {stegoUrl ? (
                    <img
                      src={stegoUrl}
                      alt="Stego"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <FileImage
                      className="h-5 w-5 text-[#5B6D82]"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#5B6D82] dark:text-slate-400">
                    Stego Image (PNG Lossless)
                  </span>
                  <span className="block truncate font-mono text-xs font-semibold text-[#0A1520] dark:text-slate-100">
                    {stegoFile ? stegoFile.name : "Belum dipilih"}
                  </span>
                  <span className="text-[10px] text-[#5B6D82] dark:text-slate-400">
                    {stegoFile
                      ? formatBytes(stegoFile.size)
                      : "Encode di Tab 1 atau unggah PNG"}
                  </span>
                </div>
              </div>
              <Upload
                className="h-4 w-4 shrink-0 text-[#066E6E] dark:text-[#0BB8B8]"
                aria-hidden="true"
              />
            </button>
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-[#0A1520]">
            <div className="flex-1 space-y-1.5 sm:max-w-xs">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="amp-slider"
                  className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                >
                  <Sliders
                    className="h-3.5 w-3.5 text-[#066E6E] dark:text-[#0BB8B8]"
                    aria-hidden="true"
                  />
                  Amplifikasi Difference Map
                </Label>
                <span className="tabular-nums font-mono text-[11px] font-semibold text-[#066E6E] dark:text-[#0BB8B8]">
                  ×{amplification[0]}
                </span>
              </div>
              <Slider
                id="amp-slider"
                value={amplification}
                onValueChange={setAmplification}
                min={1}
                max={50}
                step={1}
                trackClassName="bg-slate-200 dark:bg-slate-800"
                rangeClassName="bg-[#0BB8B8] dark:bg-[#0BB8B8]"
                thumbClassName="border-[#066E6E] focus-visible:ring-[#0BB8B8]/25 dark:border-[#0BB8B8]"
                aria-label="Faktor amplifikasi peta selisih piksel"
              />
            </div>

            <Button
              type="button"
              onClick={() => {
                void handleRunCompare()
              }}
              disabled={isComparing || !stegoFile}
              className="h-10 rounded-full bg-[#088080] px-5 text-xs font-semibold text-white hover:bg-[#066B6B] disabled:bg-[#DDE4EE] disabled:text-[#5B6D82] dark:bg-[#0BB8B8] dark:text-[#060C14] dark:hover:bg-[#19CCCC] dark:hover:text-[#060C14] dark:disabled:bg-slate-800 dark:disabled:text-[#5B6D82]"
            >
              {isComparing ? (
                <>
                  <RefreshCw
                    className="mr-1.5 h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  Menganalisis Citra...
                </>
              ) : (
                <>
                  <Activity className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Jalankan Audit Forensik
                </>
              )}
            </Button>
          </div>

          {error && (
            <div
              role="alert"
              className="space-y-1.5 rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/35 dark:text-rose-200"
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
        </CardContent>
      </Card>

      {!result && !error && !isComparing && (
        <Card className="clinical-card">
          <CardContent className="p-8 text-center text-xs text-[#5B6D82] dark:text-slate-400">
            Belum ada hasil perbandingan forensik. Pilih citra cover dan stego
            PNG (atau jalankan Encode di Tab 1), lalu klik{" "}
            <strong className="text-[#0A1520] dark:text-slate-200">
              Jalankan Audit Forensik
            </strong>
            .
          </CardContent>
        </Card>
      )}

      {result && (
        <>
          {/* Restrained Clinical KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div
              className={cn(
                "rounded-lg border p-3 text-center",
                result.metrics.meets_psnr_target
                  ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/35 dark:bg-emerald-950/30"
                  : "border-rose-200 bg-rose-50/70 dark:border-rose-500/35 dark:bg-rose-950/30"
              )}
            >
              <span className="block text-[10px] font-semibold uppercase text-[#5B6D82] dark:text-slate-400">
                PSNR
              </span>
              <span
                className={cn(
                  "tabular-nums font-mono text-sm font-bold",
                  result.metrics.meets_psnr_target
                    ? "text-emerald-800 dark:text-emerald-200"
                    : "text-rose-800 dark:text-rose-200"
                )}
              >
                {formatPsnr(result.metrics.psnr_db)}
              </span>
              <span className="block text-[10px] text-[#5B6D82] dark:text-slate-400">
                {result.metrics.meets_psnr_target ? "≥ 40 dB (OK)" : "< 40 dB"}
              </span>
            </div>

            <div
              className={cn(
                "rounded-lg border p-3 text-center",
                result.metrics.meets_ssim_target
                  ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/35 dark:bg-emerald-950/30"
                  : "border-rose-200 bg-rose-50/70 dark:border-rose-500/35 dark:bg-rose-950/30"
              )}
            >
              <span className="block text-[10px] font-semibold uppercase text-[#5B6D82] dark:text-slate-400">
                SSIM
              </span>
              <span
                className={cn(
                  "tabular-nums font-mono text-sm font-bold",
                  result.metrics.meets_ssim_target
                    ? "text-emerald-800 dark:text-emerald-200"
                    : "text-rose-800 dark:text-rose-200"
                )}
              >
                {result.metrics.ssim.toFixed(6)}
              </span>
              <span className="block text-[10px] text-[#5B6D82] dark:text-slate-400">
                {result.metrics.meets_ssim_target ? "≥ 0.990 (OK)" : "< 0.990"}
              </span>
            </div>

            <div className="rounded-lg border border-[#DDE4EE] bg-white p-3 text-center dark:border-slate-800 dark:bg-[#0D1826]">
              <span className="block text-[10px] font-semibold uppercase text-[#5B6D82] dark:text-slate-400">
                MSE
              </span>
              <span className="tabular-nums font-mono text-sm font-bold text-[#0A1520] dark:text-slate-100">
                {result.metrics.mse.toFixed(6)}
              </span>
              <span className="block font-mono text-[10px] text-[#5B6D82] dark:text-slate-400">
                {result.metrics.image_dimensions[1]}×
                {result.metrics.image_dimensions[0]}
              </span>
            </div>

            <div className="rounded-lg border border-[#DDE4EE] bg-white p-3 text-center dark:border-slate-800 dark:bg-[#0D1826]">
              <span className="block text-[10px] font-semibold uppercase text-[#5B6D82] dark:text-slate-400">
                BER
              </span>
              <span className="tabular-nums font-mono text-sm font-bold text-[#0A1520] dark:text-slate-100">
                {formatBer(result.metrics.bit_error_rate_percent)}
              </span>
              <span className="block text-[10px] text-[#5B6D82] dark:text-slate-400">
                {result.metrics.bit_error_rate_percent === null
                  ? "Tidak diukur"
                  : "Terukur"}
              </span>
            </div>

            <div className="rounded-lg border border-[#DDE4EE] bg-white p-3 text-center dark:border-slate-800 dark:bg-[#0D1826]">
              <span className="block text-[10px] font-semibold uppercase text-[#5B6D82] dark:text-slate-400">
                Δ Entropi
              </span>
              <span className="tabular-nums font-mono text-sm font-bold text-[#0A1520] dark:text-slate-100">
                {result.metrics.entropy_difference.toFixed(4)}
              </span>
              <span className="tabular-nums block font-mono text-[10px] text-[#5B6D82] dark:text-slate-400">
                {result.metrics.entropy_cover.toFixed(3)} →{" "}
                {result.metrics.entropy_stego.toFixed(3)}
              </span>
            </div>

            <div className="rounded-lg border border-[#DDE4EE] bg-white p-3 text-center dark:border-slate-800 dark:bg-[#0D1826]">
              <span className="block text-[10px] font-semibold uppercase text-[#5B6D82] dark:text-slate-400">
                Piksel Berubah
              </span>
              <span className="tabular-nums font-mono text-sm font-bold text-[#0A1520] dark:text-slate-100">
                {result.difference_stats.changed_pixel_percent.toFixed(2)}%
              </span>
              <span className="tabular-nums block font-mono text-[10px] text-[#5B6D82] dark:text-slate-400">
                Max |Δ|: {result.difference_stats.max_abs_diff}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-[#0A1520]">
            <span className="font-semibold text-[#0A1520] dark:text-slate-100">
              Verdict Klinis: {result.metrics.clinical_verdict}
            </span>
            <span className="tabular-nums font-mono text-[11px] text-[#5B6D82] dark:text-slate-400">
              Waktu eksekusi: {result.execution_time_ms.toFixed(1)} ms
            </span>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* 1. Split-View Visualizer */}
            <Card className="clinical-card">
              <CardHeader className="p-5 pb-3 sm:p-6 sm:pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#0A1520] sm:text-base dark:text-slate-100">
                    <Eye
                      className="h-4 w-4 text-[#066E6E] dark:text-[#0BB8B8]"
                      aria-hidden="true"
                    />
                    <span>Perbandingan Split View</span>
                  </CardTitle>
                  <Button
                    type="button"
                    variant={showDiffAmplified ? "default" : "outline"}
                    size="sm"
                    onClick={() => setShowDiffAmplified((prev) => !prev)}
                    className={cn(
                      "h-8 rounded-lg px-3 text-xs font-semibold",
                      showDiffAmplified
                        ? "bg-[#088080] text-white hover:bg-[#066B6B] dark:bg-[#0BB8B8] dark:text-[#060C14]"
                        : "border-[#DDE4EE] bg-white text-slate-700 hover:border-[#0BB8B8] dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-200"
                    )}
                  >
                    {showDiffAmplified
                      ? `Diff Map ×${result.difference_stats.amplification_factor}`
                      : "Split Cover / Stego"}
                  </Button>
                </div>
                <CardDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
                  Geser pemisah untuk membandingkan Cover (kiri) vs{" "}
                  {showDiffAmplified
                    ? `Peta Selisih |I - I'| × ${result.difference_stats.amplification_factor}`
                    : "Citra Stego"}{" "}
                  (kanan).
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4 p-5 pt-0 sm:p-6 sm:pt-0">
                <div className="relative mx-auto aspect-square w-full max-w-[340px] select-none overflow-hidden rounded-lg border border-slate-800 bg-[#020617]">
                  {showDiffAmplified && diffMapUrl && !diffImgFailed ? (
                    <img
                      src={diffMapUrl}
                      alt="Peta selisih piksel teramplifikasi dari backend"
                      onError={() => setDiffImgFailed(true)}
                      className="absolute inset-0 h-full w-full object-contain"
                    />
                  ) : stegoUrl && !showDiffAmplified ? (
                    <img
                      src={stegoUrl}
                      alt="Citra Stego Radiologi"
                      className="absolute inset-0 h-full w-full object-contain"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center p-4 text-center text-[11px] text-slate-300">
                      Artefak peta selisih tidak dapat dimuat (mungkin telah
                      kedaluwarsa TTL). Jalankan ulang audit forensik.
                    </div>
                  )}

                  <div
                    className="absolute inset-0 overflow-hidden"
                    style={{
                      clipPath: `inset(0 ${100 - splitPercent[0]}% 0 0)`,
                    }}
                  >
                    <img
                      src={coverUrl}
                      alt="Citra Cover Asli"
                      className="h-full w-full object-contain"
                    />
                  </div>

                  <div
                    className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#0BB8B8]"
                    style={{ left: `${splitPercent[0]}%` }}
                  />

                  <span className="absolute left-2 top-2 rounded bg-slate-950/90 px-2 py-0.5 font-mono text-[10px] font-medium text-white">
                    Cover
                  </span>
                  <span className="absolute right-2 top-2 rounded border border-teal-500/40 bg-slate-950/90 px-2 py-0.5 font-mono text-[10px] font-medium text-[#0BB8B8]">
                    {showDiffAmplified
                      ? `|I - I'| × ${result.difference_stats.amplification_factor}`
                      : "Stego"}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#5B6D82] dark:text-slate-400">
                    <span>Posisi Split</span>
                    <span className="tabular-nums font-mono font-semibold text-[#066E6E] dark:text-[#0BB8B8]">
                      {splitPercent[0]}%
                    </span>
                  </div>
                  <Slider
                    value={splitPercent}
                    onValueChange={setSplitPercent}
                    min={0}
                    max={100}
                    step={1}
                    trackClassName="bg-slate-200 dark:bg-slate-800"
                    rangeClassName="bg-[#0BB8B8] dark:bg-[#0BB8B8]"
                    thumbClassName="border-[#066E6E] focus-visible:ring-[#0BB8B8]/25 dark:border-[#0BB8B8]"
                    aria-label="Posisi pemisah perbandingan citra cover dan stego"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-center text-[11px]">
                  <div className="rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 p-2 dark:border-slate-800 dark:bg-[#0A1520]">
                    <span className="block text-[#5B6D82] dark:text-slate-400">
                      Mean |Δ|
                    </span>
                    <span className="tabular-nums font-mono font-semibold text-[#0A1520] dark:text-slate-100">
                      {result.difference_stats.mean_abs_diff.toFixed(4)}
                    </span>
                  </div>
                  <div className="rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 p-2 dark:border-slate-800 dark:bg-[#0A1520]">
                    <span className="block text-[#5B6D82] dark:text-slate-400">
                      Diubah
                    </span>
                    <span className="tabular-nums font-mono font-semibold text-[#0A1520] dark:text-slate-100">
                      {result.difference_stats.changed_pixel_count.toLocaleString(
                        "id-ID"
                      )}
                    </span>
                  </div>
                  <div className="rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 p-2 dark:border-slate-800 dark:bg-[#0A1520]">
                    <span className="block text-[#5B6D82] dark:text-slate-400">
                      Total Piksel
                    </span>
                    <span className="tabular-nums font-mono font-semibold text-[#0A1520] dark:text-slate-100">
                      {result.difference_stats.total_pixels.toLocaleString(
                        "id-ID"
                      )}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* 2. 2D-DWT Subband Grid */}
            <Card className="clinical-card">
              <CardHeader className="p-5 pb-3 sm:p-6 sm:pb-3">
                <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#0A1520] sm:text-base dark:text-slate-100">
                  <Layers
                    className="h-4 w-4 text-[#066E6E] dark:text-[#0BB8B8]"
                    aria-hidden="true"
                  />
                  <span>Dekomposisi 4 Kuadran 2D-DWT Haar</span>
                </CardTitle>
                <CardDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
                  Visualisasi grid 2×2 aktual (LL, HL, LH, HH) dari backend.
                  Pilih kuadran untuk membaca perannya.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4 p-5 pt-0 sm:p-6 sm:pt-0">
                <div className="mx-auto flex aspect-square max-w-[300px] items-center justify-center overflow-hidden rounded-lg border border-slate-800 bg-[#020617] p-1">
                  {dwtSubbandUrl && !dwtImgFailed ? (
                    <img
                      src={dwtSubbandUrl}
                      alt="Visualisasi 4 sub-band 2D Haar DWT dari backend"
                      onError={() => setDwtImgFailed(true)}
                      className="h-full w-full rounded object-contain"
                    />
                  ) : (
                    <span className="p-4 text-center text-[11px] text-slate-300">
                      Artefak visualisasi DWT tidak dapat dimuat (mungkin telah
                      kedaluwarsa TTL). Jalankan ulang audit forensik.
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {(["LL", "HL", "LH", "HH"] as const).map((key) => {
                    const isActive = activeSubband === key
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => setActiveSubband(key)}
                        className={cn(
                          "rounded-lg border px-2 py-1.5 font-mono text-xs font-semibold transition-colors",
                          isActive
                            ? "border-[#0BB8B8] bg-[#EBF9F9] text-[#066E6E] dark:border-[#0BB8B8] dark:bg-[#EBF9F9]0/15 dark:text-[#0BB8B8]"
                            : "border-[#DDE4EE] bg-white text-[#5B6D82] hover:border-slate-300 dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-300"
                        )}
                      >
                        {key}
                      </button>
                    )
                  })}
                </div>

                <div className="rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 p-3 text-xs leading-relaxed dark:border-slate-800 dark:bg-[#0A1520]">
                  {activeSubband === "LL" && (
                    <p className="text-emerald-800 dark:text-emerald-200">
                      <strong className="inline-flex items-center gap-1">
                        <ShieldCheck
                          className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        Kuadran LL (Low-Low):
                      </strong>{" "}
                      Menyimpan energi utama citra (anatomi vital). Tidak
                      disisipi bit demi menjaga keutuhan diagnosa.
                    </p>
                  )}
                  {activeSubband === "LH" && (
                    <p className="text-slate-700 dark:text-slate-200">
                      <strong>Kuadran LH (Low-High):</strong> Detail tepi
                      horizontal. Sub-band primer penyisipan bit via QIM (Δ ={" "}
                      {delta}).
                    </p>
                  )}
                  {activeSubband === "HL" && (
                    <p className="text-slate-700 dark:text-slate-200">
                      <strong>Kuadran HL (High-Low):</strong> Detail tepi
                      vertikal. Sub-band sekunder penyisipan bit tanpa
                      mengganggu LL.
                    </p>
                  )}
                  {activeSubband === "HH" && (
                    <p className="text-slate-700 dark:text-slate-200">
                      <strong>Kuadran HH (High-High):</strong> Detail diagonal
                      halus untuk menjaga paritas mod-4 tanpa distorsi visual
                      berarti.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* 3. Chi-Square Steganalysis Curve */}
            <Card className="clinical-card">
              <CardHeader className="p-5 pb-2 sm:p-6 sm:pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#0A1520] sm:text-base dark:text-slate-100">
                    <Activity
                      className="h-4 w-4 text-[#066E6E] dark:text-[#0BB8B8]"
                      aria-hidden="true"
                    />
                    <span>Uji Forensik Chi-Square (χ²)</span>
                  </CardTitle>
                  <Badge
                    variant={
                      result.chi_square_analysis.passed
                        ? "success"
                        : "destructive"
                    }
                    className="text-[10px]"
                  >
                    {result.chi_square_analysis.passed ? "LOLOS" : "TERDETEKSI"}
                  </Badge>
                </div>
                <CardDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
                  {result.chi_square_analysis.verdict} · χ² stego ={" "}
                  <span className="tabular-nums font-mono font-semibold">
                    {result.chi_square_analysis.stego_chi_square.toFixed(2)}
                  </span>{" "}
                  (df = {result.chi_square_analysis.degrees_of_freedom}, skor ={" "}
                  {result.chi_square_analysis.stego_p_value.toFixed(4)})
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 p-5 pt-2 sm:p-6 sm:pt-2">
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={chiSquareData}
                      margin={{ top: 10, right: 16, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={chartGridColor}
                      />
                      <XAxis
                        dataKey="block"
                        stroke={chartAxisColor}
                        fontSize={11}
                      />
                      <YAxis
                        stroke={chartAxisColor}
                        domain={[0, 1]}
                        fontSize={11}
                      />
                      <RechartsTooltip contentStyle={tooltipContentStyle} />
                      <Legend
                        wrapperStyle={{ fontSize: 11, color: chartLegendColor }}
                      />
                      <ReferenceLine
                        y={result.chi_square_analysis.detection_threshold}
                        label={{
                          value: `α=${result.chi_square_analysis.detection_threshold}`,
                          fill: "#E11D48",
                          fontSize: 10,
                          position: "insideTopRight",
                        }}
                        stroke="#E11D48"
                        strokeDasharray="4 4"
                      />
                      <Line
                        type="monotone"
                        dataKey="pValue"
                        stroke={isDarkMode ? "#0BB8B8" : "#066E6E"}
                        strokeWidth={2}
                        name="Skor Non-LSB (chi2.cdf)"
                        dot={{ fill: isDarkMode ? "#0BB8B8" : "#066E6E", r: 3 }}
                        activeDot={{ r: 5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-[10px] leading-relaxed text-[#5B6D82] dark:text-slate-400">
                  Catatan statistik: nilai{" "}
                  <code className="font-mono">p_value</code> dari backend adalah
                  skor kealamian non-LSB (
                  <code className="font-mono">chi2.cdf</code>), bukan p-value
                  upper-tail Pearson konvensional atau validasi klinis.
                </p>
              </CardContent>
            </Card>

            {/* 4. Comparative Histogram */}
            <Card className="clinical-card">
              <CardHeader className="p-5 pb-2 sm:p-6 sm:pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm font-bold text-[#0A1520] sm:text-base dark:text-slate-100">
                    <BarChartIcon
                      className="h-4 w-4 text-[#066E6E] dark:text-[#0BB8B8]"
                      aria-hidden="true"
                    />
                    <span>Histogram Intensitas Piksel</span>
                  </CardTitle>
                  <div className="flex items-center gap-1 rounded-lg border border-[#DDE4EE] bg-[#EEF2F7] p-0.5 text-[10px] dark:border-slate-800 dark:bg-[#0A1520]">
                    <button
                      type="button"
                      onClick={() => setHistogramMode("grouped")}
                      className={cn(
                        "rounded-md px-2.5 py-1 font-semibold transition-colors",
                        histogramMode === "grouped"
                          ? "bg-[#088080] text-white dark:bg-[#0BB8B8] dark:text-[#060C14]"
                          : "text-[#5B6D82] hover:text-[#0A1520] dark:text-slate-300"
                      )}
                    >
                      8 Grup
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistogramMode("full")}
                      className={cn(
                        "rounded-md px-2.5 py-1 font-semibold transition-colors",
                        histogramMode === "full"
                          ? "bg-[#088080] text-white dark:bg-[#0BB8B8] dark:text-[#060C14]"
                          : "text-[#5B6D82] hover:text-[#0A1520] dark:text-slate-300"
                      )}
                    >
                      256-Bin
                    </button>
                  </div>
                </div>
                <CardDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
                  Distribusi aktual 256-bin intensitas luminansi citra cover vs
                  stego dari{" "}
                  <code className="font-mono">/forensics/compare</code>.
                </CardDescription>
              </CardHeader>
              <CardContent className="h-64 p-5 pt-2 sm:p-6 sm:pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={histogramData}
                    margin={{ top: 10, right: 16, left: -10, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={chartGridColor}
                    />
                    <XAxis
                      dataKey="bin"
                      stroke={chartAxisColor}
                      fontSize={10}
                      interval={histogramMode === "full" ? 31 : 0}
                    />
                    <YAxis stroke={chartAxisColor} fontSize={11} />
                    <RechartsTooltip contentStyle={tooltipContentStyle} />
                    <Legend
                      wrapperStyle={{ fontSize: 11, color: chartLegendColor }}
                    />
                    <Bar
                      dataKey="original"
                      fill={isDarkMode ? "#64748B" : "#94A3B8"}
                      name="Citra Asli (Cover)"
                      radius={[3, 3, 0, 0]}
                    />
                    <Bar
                      dataKey="stego"
                      fill={isDarkMode ? "#0BB8B8" : "#066E6E"}
                      name="Citra Stego"
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}

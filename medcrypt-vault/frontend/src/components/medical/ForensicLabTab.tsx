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
    backgroundColor: isDarkMode ? "#0F172A" : "#FFFFFF",
    borderColor: isDarkMode ? "#334155" : "#E2E8F0",
    borderRadius: "10px",
    fontSize: 12,
    color: isDarkMode ? "#F1F5F9" : "#1E293B",
    boxShadow: isDarkMode
      ? "0 8px 24px rgba(0, 0, 0, 0.45)"
      : "0 8px 20px rgba(18, 168, 157, 0.12)",
  }

  return (
    <div className="space-y-5">
      {/* Control Card: Real Cover + Stego Inputs & Run Button */}
      <Card className="clinical-card border-t-[3px] border-t-[#12A89D]">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#1E293B]">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#12A89D]">
                <Activity className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>
                Audit Forensik <span className="text-[#12A89D]">Cover vs Stego</span>
              </span>
            </CardTitle>
            <Badge
              variant="secondary"
              className="text-[10px] font-semibold"
            >
              Live API • POST /forensics/compare
            </Badge>
          </div>
          <CardDescription className="text-xs text-[#64748B]">
            Bandingkan citra cover asli dengan citra stego PNG lossless untuk
            menghitung MSE, PSNR, SSIM, entropi, kurva Chi-Square (χ²),
            histogram 256-bin, peta selisih piksel, dan sub-band DWT aktual.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4 text-xs">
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
            {/* Cover picker */}
            <button
              type="button"
              onClick={() => coverInputRef.current?.click()}
              className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3 text-left transition-colors hover:border-[#12A89D] hover:bg-[#F6FBFB]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#020617]">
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
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    Cover Image (PNG/TIFF/BMP)
                  </span>
                  <span className="block truncate font-mono text-xs font-bold text-[#1E293B]">
                    {coverName}
                  </span>
                  <span className="text-[10px] text-[#64748B]">
                    {coverFile ? formatBytes(coverFile.size) : "Sampel bawaan"}
                  </span>
                </div>
              </div>
              <Upload
                className="h-4 w-4 shrink-0 text-[#12A89D]"
                aria-hidden="true"
              />
            </button>

            {/* Stego picker */}
            <button
              type="button"
              onClick={() => stegoInputRef.current?.click()}
              className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3 text-left transition-colors hover:border-[#12A89D] hover:bg-[#F6FBFB]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#020617]">
                  {stegoUrl ? (
                    <img
                      src={stegoUrl}
                      alt="Stego"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <FileImage
                      className="h-5 w-5 text-slate-500"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    Stego Image (PNG Lossless)
                  </span>
                  <span className="block truncate font-mono text-xs font-bold text-[#1E293B]">
                    {stegoFile ? stegoFile.name : "Belum dipilih"}
                  </span>
                  <span className="text-[10px] text-[#64748B]">
                    {stegoFile
                      ? formatBytes(stegoFile.size)
                      : "Encode di Tab 1 atau unggah PNG"}
                  </span>
                </div>
              </div>
              <Upload
                className="h-4 w-4 shrink-0 text-[#12A89D]"
                aria-hidden="true"
              />
            </button>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex-1 space-y-1.5 sm:max-w-xs">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="amp-slider"
                  className="flex items-center gap-1.5 text-[11px] font-semibold text-[#334155]"
                >
                  <Sliders
                    className="h-3.5 w-3.5 text-[#12A89D]"
                    aria-hidden="true"
                  />
                  Faktor Amplifikasi Difference Map
                </Label>
                <span className="tabular-nums font-mono text-[11px] font-bold text-[#0E7A72]">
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
                aria-label="Faktor amplifikasi peta selisih piksel"
              />
            </div>

            <Button
              type="button"
              onClick={() => {
                void handleRunCompare()
              }}
              disabled={isComparing || !stegoFile}
              className="rounded-xl bg-[#12A89D] px-5 text-xs font-bold text-white shadow-[0_6px_16px_rgba(18,168,157,0.28)] hover:bg-[#0F8F86] disabled:bg-[#CBD5E1] disabled:text-[#64748B]"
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
              className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200"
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
        </CardContent>
      </Card>

      {!result && !error && !isComparing && (
        <Card className="clinical-card">
          <CardContent className="p-8 text-center text-xs text-[#64748B]">
            Belum ada hasil perbandingan forensik. Pilih citra cover dan stego
            PNG (atau jalankan Encode di Tab 1 terlebih dahulu), lalu klik{" "}
            <strong className="text-[#1E293B]">Jalankan Audit Forensik</strong>.
          </CardContent>
        </Card>
      )}

      {result && (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-center dark:border-emerald-500/35 dark:bg-emerald-950/40">
              <span className="block text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">
                PSNR
              </span>
              <span className="tabular-nums font-mono text-sm font-bold text-emerald-900 dark:text-emerald-100">
                {formatPsnr(result.metrics.psnr_db)}
              </span>
              <span className="block text-[10px] text-emerald-700/80 dark:text-emerald-300/80">
                {result.metrics.meets_psnr_target ? "✓ ≥ 40 dB" : "Di bawah 40 dB"}
              </span>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-center dark:border-emerald-500/35 dark:bg-emerald-950/40">
              <span className="block text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">
                SSIM
              </span>
              <span className="tabular-nums font-mono text-sm font-bold text-emerald-900 dark:text-emerald-100">
                {result.metrics.ssim.toFixed(6)}
              </span>
              <span className="block text-[10px] text-emerald-700/80 dark:text-emerald-300/80">
                {result.metrics.meets_ssim_target ? "✓ ≥ 0.990" : "Di bawah 0.990"}
              </span>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-center dark:border-sky-500/35 dark:bg-sky-950/40">
              <span className="block text-[10px] font-semibold uppercase text-sky-700 dark:text-sky-300">
                MSE
              </span>
              <span className="tabular-nums font-mono text-sm font-bold text-sky-900 dark:text-sky-100">
                {result.metrics.mse.toFixed(6)}
              </span>
              <span className="block text-[10px] text-sky-700/80 dark:text-sky-300/80">
                {result.metrics.image_dimensions[1]}×
                {result.metrics.image_dimensions[0]}
              </span>
            </div>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-center dark:border-indigo-500/35 dark:bg-indigo-950/40">
              <span className="block text-[10px] font-semibold uppercase text-indigo-700 dark:text-indigo-300">
                BER
              </span>
              <span className="tabular-nums font-mono text-sm font-bold text-indigo-900 dark:text-indigo-100">
                {formatBer(result.metrics.bit_error_rate_percent)}
              </span>
              <span className="block text-[10px] text-indigo-700/80 dark:text-indigo-300/80">
                {result.metrics.bit_error_rate_percent === null
                  ? "Tidak diukur"
                  : "Terukur"}
              </span>
            </div>
            <div className="rounded-xl border border-[#CBEBE9] bg-[#F6FBFB] p-3 text-center dark:border-teal-500/35 dark:bg-teal-950/40">
              <span className="block text-[10px] font-semibold uppercase text-[#0E7A72] dark:text-teal-300">
                Δ Entropi
              </span>
              <span className="tabular-nums font-mono text-sm font-bold text-[#0E7A72] dark:text-teal-100">
                {result.metrics.entropy_difference.toFixed(4)}
              </span>
              <span className="tabular-nums block text-[10px] text-[#64748B] dark:text-slate-400">
                {result.metrics.entropy_cover.toFixed(3)} →{" "}
                {result.metrics.entropy_stego.toFixed(3)}
              </span>
            </div>
            <div className="rounded-xl border border-[#CBD5E1] bg-white p-3 text-center dark:border-slate-700 dark:bg-slate-900/70">
              <span className="block text-[10px] font-semibold uppercase text-[#64748B] dark:text-slate-400">
                Piksel Berubah
              </span>
              <span className="tabular-nums font-mono text-sm font-bold text-[#1E293B] dark:text-slate-100">
                {result.difference_stats.changed_pixel_percent.toFixed(2)}%
              </span>
              <span className="tabular-nums block text-[10px] text-[#64748B] dark:text-slate-400">
                Max |Δ|: {result.difference_stats.max_abs_diff}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#CBEBE9] bg-[#F6FBFB] px-4 py-2.5 text-xs dark:border-teal-500/35 dark:bg-teal-950/35">
            <span className="font-semibold text-[#0E7A72] dark:text-teal-200">
              Verdict Klinis: {result.metrics.clinical_verdict}
            </span>
            <span className="tabular-nums font-mono text-[11px] text-[#64748B] dark:text-slate-300">
              Waktu eksekusi: {result.execution_time_ms.toFixed(1)} ms
            </span>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* 1. Interactive Split-Slider Diff Visualizer */}
            <Card className="clinical-card">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#1E293B]">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#12A89D]">
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>
                      Visualizer Perbandingan{" "}
                      <span className="text-[#12A89D]">(Split View)</span>
                    </span>
                  </CardTitle>
                  <Button
                    type="button"
                    variant={showDiffAmplified ? "default" : "outline"}
                    size="sm"
                    onClick={() => setShowDiffAmplified((prev) => !prev)}
                    className={cn(
                      "h-8 rounded-full px-3 text-xs font-semibold",
                      showDiffAmplified
                        ? "bg-[#12A89D] text-white hover:bg-[#0F8F86]"
                        : "border-[#CBD5E1] bg-white text-[#334155] hover:border-[#12A89D] hover:text-[#0E7A72]"
                    )}
                  >
                    {showDiffAmplified
                      ? `Diff Map ×${result.difference_stats.amplification_factor}`
                      : "Normal Split Compare"}
                  </Button>
                </div>
                <CardDescription className="text-xs text-[#64748B]">
                  Geser slider untuk membandingkan Citra Cover (kiri) vs{" "}
                  {showDiffAmplified
                    ? `Peta Selisih Backend |I - I'| × ${result.difference_stats.amplification_factor}`
                    : "Citra Stego"}{" "}
                  (kanan).
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="relative mx-auto aspect-square w-full max-w-[340px] select-none overflow-hidden rounded-xl border-2 border-[#0F172A] bg-[#0F172A] shadow-inner">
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
                    className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#12A89D] shadow-[0_0_10px_rgba(18,168,157,0.9)]"
                    style={{ left: `${splitPercent[0]}%` }}
                  />

                  <span className="absolute left-2 top-2 rounded-md bg-[#0F172A]/85 px-2 py-0.5 text-[10px] font-semibold text-white">
                    Original Cover
                  </span>
                  <span className="absolute right-2 top-2 rounded-md border border-[#12A89D]/60 bg-[#0F172A]/85 px-2 py-0.5 text-[10px] font-semibold text-[#5EEAD4]">
                    {showDiffAmplified
                      ? `|I - I'| × ${result.difference_stats.amplification_factor}`
                      : "Stego Image"}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#64748B]">
                    <span>Posisi Split Cover / Stego</span>
                    <span className="tabular-nums font-mono font-bold text-[#12A89D]">
                      {splitPercent[0]}%
                    </span>
                  </div>
                  <Slider
                    value={splitPercent}
                    onValueChange={setSplitPercent}
                    min={0}
                    max={100}
                    step={1}
                    aria-label="Posisi pemisah perbandingan citra cover dan stego"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-center text-[11px]">
                  <div className="rounded-xl border border-[#CBEBE9] bg-[#F6FBFB] p-2 dark:border-teal-500/30 dark:bg-teal-950/35">
                    <span className="block text-[#64748B] dark:text-slate-400">Mean |Δ|</span>
                    <span className="tabular-nums font-mono font-bold text-[#0E7A72] dark:text-teal-200">
                      {result.difference_stats.mean_abs_diff.toFixed(4)}
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#CBEBE9] bg-[#F6FBFB] p-2 dark:border-teal-500/30 dark:bg-teal-950/35">
                    <span className="block text-[#64748B] dark:text-slate-400">Piksel Diubah</span>
                    <span className="tabular-nums font-mono font-bold text-[#0E7A72] dark:text-teal-200">
                      {result.difference_stats.changed_pixel_count.toLocaleString(
                        "id-ID"
                      )}
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#CBEBE9] bg-[#F6FBFB] p-2 dark:border-teal-500/30 dark:bg-teal-950/35">
                    <span className="block text-[#64748B] dark:text-slate-400">Total Piksel</span>
                    <span className="tabular-nums font-mono font-bold text-[#0E7A72] dark:text-teal-200">
                      {result.difference_stats.total_pixels.toLocaleString(
                        "id-ID"
                      )}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* 2. 2D-DWT Subband Decomposition Visualization (Real PNG from backend) */}
            <Card className="clinical-card">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#1E293B]">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#12A89D]">
                    <Layers className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>
                    Dekomposisi 4 Kuadran{" "}
                    <span className="text-[#12A89D]">2D-DWT Haar</span>
                  </span>
                </CardTitle>
                <CardDescription className="text-xs text-[#64748B]">
                  Visualisasi grid 2×2 aktual (LL, HL, LH, HH) dari backend.
                  Pilih kuadran untuk membaca perannya.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="mx-auto flex aspect-square max-w-[300px] items-center justify-center overflow-hidden rounded-2xl border-2 border-[#0F172A] bg-[#0F172A] p-1">
                  {dwtSubbandUrl && !dwtImgFailed ? (
                    <img
                      src={dwtSubbandUrl}
                      alt="Visualisasi 4 sub-band 2D Haar DWT dari backend"
                      onError={() => setDwtImgFailed(true)}
                      className="h-full w-full rounded-xl object-contain"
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
                          "rounded-lg border px-2 py-1.5 font-mono text-xs font-bold transition-colors",
                          isActive
                            ? "border-[#12A89D] bg-[#E0F5F4] text-[#0E7A72] dark:border-teal-400 dark:bg-teal-500/20 dark:text-teal-200"
                            : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#12A89D]/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        )}
                      >
                        {key}
                      </button>
                    )
                  })}
                </div>

                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs leading-relaxed dark:border-slate-800 dark:bg-slate-900/60">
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
                    <p className="text-[#0E7A72] dark:text-teal-200">
                      <strong>Kuadran LH (Low-High):</strong> Detail tepi
                      horizontal. Sub-band primer penyisipan bit via QIM (Δ ={" "}
                      {delta}).
                    </p>
                  )}
                  {activeSubband === "HL" && (
                    <p className="text-[#0E7A72] dark:text-teal-200">
                      <strong>Kuadran HL (High-Low):</strong> Detail tepi
                      vertikal. Sub-band sekunder penyisipan bit tanpa
                      mengganggu LL.
                    </p>
                  )}
                  {activeSubband === "HH" && (
                    <p className="text-purple-800 dark:text-purple-200">
                      <strong>Kuadran HH (High-High):</strong> Detail diagonal
                      halus untuk menjaga paritas mod-4 tanpa distorsi visual
                      berarti.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* 3. Real Chi-Square Steganalysis Curve */}
            <Card className="clinical-card">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#1E293B]">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#12A89D]">
                      <Activity className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>
                      Uji Forensik{" "}
                      <span className="text-[#12A89D]">Chi-Square</span> (χ²)
                    </span>
                  </CardTitle>
                  <Badge
                    variant={
                      result.chi_square_analysis.passed ? "success" : "destructive"
                    }
                    className="text-[10px]"
                  >
                    {result.chi_square_analysis.passed ? "LOLOS" : "TERDETEKSI"}
                  </Badge>
                </div>
                <CardDescription className="text-xs text-[#64748B]">
                  {result.chi_square_analysis.verdict} • χ² stego ={" "}
                  <span className="tabular-nums font-mono font-semibold">
                    {result.chi_square_analysis.stego_chi_square.toFixed(2)}
                  </span>{" "}
                  (df = {result.chi_square_analysis.degrees_of_freedom}, skor ={" "}
                  {result.chi_square_analysis.stego_p_value.toFixed(4)})
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={chiSquareData}
                      margin={{ top: 10, right: 16, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                      <XAxis dataKey="block" stroke={chartAxisColor} fontSize={11} />
                      <YAxis stroke={chartAxisColor} domain={[0, 1]} fontSize={11} />
                      <RechartsTooltip contentStyle={tooltipContentStyle} />
                      <Legend wrapperStyle={{ fontSize: 11, color: chartLegendColor }} />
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
                        stroke="#12A89D"
                        strokeWidth={2.5}
                        name="Skor Non-LSB (chi2.cdf)"
                        dot={{ fill: "#12A89D", r: 3 }}
                        activeDot={{ r: 5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-[10px] leading-relaxed text-[#64748B]">
                  Catatan statistik: nilai <code className="font-mono">p_value</code>{" "}
                  dari backend adalah skor kealamian non-LSB (
                  <code className="font-mono">chi2.cdf</code>), bukan p-value
                  upper-tail Pearson konvensional atau validasi klinis.
                </p>
              </CardContent>
            </Card>

            {/* 4. Real Comparative Histogram (256-bin or 8 grouped bins) */}
            <Card className="clinical-card">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#1E293B]">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#12A89D]">
                      <BarChartIcon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>
                      Histogram Intensitas{" "}
                      <span className="text-[#12A89D]">Piksel</span>
                    </span>
                  </CardTitle>
                  <div className="flex items-center gap-1 rounded-full border border-[#CBD5E1] bg-[#F8FAFC] p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setHistogramMode("grouped")}
                      className={cn(
                        "rounded-full px-2.5 py-1 font-semibold transition-colors",
                        histogramMode === "grouped"
                          ? "bg-[#12A89D] text-white"
                          : "text-[#475569] hover:text-[#0F172A]"
                      )}
                    >
                      8 Grup
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistogramMode("full")}
                      className={cn(
                        "rounded-full px-2.5 py-1 font-semibold transition-colors",
                        histogramMode === "full"
                          ? "bg-[#12A89D] text-white"
                          : "text-[#475569] hover:text-[#0F172A]"
                      )}
                    >
                      256-Bin
                    </button>
                  </div>
                </div>
                <CardDescription className="text-xs text-[#64748B]">
                  Distribusi aktual 256-bin intensitas luminansi citra cover vs
                  stego dari <code className="font-mono">/forensics/compare</code>.
                </CardDescription>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={histogramData}
                    margin={{ top: 10, right: 16, left: -10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                    <XAxis
                      dataKey="bin"
                      stroke={chartAxisColor}
                      fontSize={10}
                      interval={histogramMode === "full" ? 31 : 0}
                    />
                    <YAxis stroke={chartAxisColor} fontSize={11} />
                    <RechartsTooltip contentStyle={tooltipContentStyle} />
                    <Legend wrapperStyle={{ fontSize: 11, color: chartLegendColor }} />
                    <Bar
                      dataKey="original"
                      fill="#38BDF8"
                      name="Citra Asli (Cover)"
                      radius={[4, 4, 0, 0]}
                      opacity={0.85}
                    />
                    <Bar
                      dataKey="stego"
                      fill="#12A89D"
                      name="Citra Stego"
                      radius={[4, 4, 0, 0]}
                      opacity={0.9}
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

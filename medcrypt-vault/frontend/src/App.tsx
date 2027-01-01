import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  Lock,
  RefreshCw,
  ShieldAlert,
  Unlock,
  Zap,
} from "lucide-react"
import { toast } from "sonner"

import {
  CompressionMeter,
  type CompressionStats,
} from "@/components/medical/CompressionMeter"
import {
  CoverImageCard,
  type CoverImageMeta,
} from "@/components/medical/CoverImageCard"
import { ExtractRestoreTab } from "@/components/medical/ExtractRestoreTab"
import { HeaderBar } from "@/components/medical/HeaderBar"
import { HeroSection } from "@/components/medical/HeroSection"
import { McvtHeaderInspector } from "@/components/medical/McvtHeaderInspector"
import {
  PatientFormCard,
  type PatientEhrForm,
} from "@/components/medical/PatientFormCard"
import { SecurityConfigCard } from "@/components/medical/SecurityConfigCard"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  checkSystemHealth,
  downloadArtifactBlob,
  encodePipeline,
  parseApiError,
  parseApiErrorAsync,
  type EncodeData,
  type ParsedApiError,
  type SystemHealth,
} from "@/lib/api"
import {
  calculateDwtCapacityBytes,
  downloadBlobFile,
  formatBytes,
  formatPsnr,
} from "@/lib/securityUtils"

const ForensicLabTab = lazy(() =>
  import("@/components/medical/ForensicLabTab").then((m) => ({
    default: m.ForensicLabTab,
  }))
)
const AuditLedgerTab = lazy(() =>
  import("@/components/medical/AuditLedgerTab").then((m) => ({
    default: m.AuditLedgerTab,
  }))
)
const PipelineFlowVisualizer = lazy(() =>
  import("@/components/medical/PipelineFlowVisualizer").then((m) => ({
    default: m.PipelineFlowVisualizer,
  }))
)

function LazySectionFallback({ label }: { label: string }) {
  return (
    <Card className="clinical-card">
      <CardContent className="flex items-center justify-center gap-2 p-8 text-xs text-[#64748B] dark:text-slate-400">
        <RefreshCw className="h-4 w-4 animate-spin text-[#0D9488]" aria-hidden="true" />
        Memuat {label}...
      </CardContent>
    </Card>
  )
}

const DEFAULT_COVER: CoverImageMeta = {
  name: "chest_xray_512.png",
  url: "/chest_xray_512.png",
  width: 512,
  height: 512,
  isDefault: true,
}

const DEFAULT_PATIENT: PatientEhrForm = {
  nik: "3175061904990003",
  name: "Ahmad Firdaus Pratama",
  doctor: "dr. Dimas Febriawan, Sp.Rad(K)",
  diagnosis: "J18.9 - Pneumonia, unspecified organism with bilateral infiltrates",
  prescriptions:
    "Azithromycin 500mg (1x1), N-Acetylcysteine 600mg effervescent (1x1)",
}

export default function App() {
  const [health, setHealth] = useState<SystemHealth | null>(null)
  const [loadingHealth, setLoadingHealth] = useState(true)
  const [activeTab, setActiveTab] = useState("embed")
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("medcrypt-theme") === "dark"
    } catch {
      return false
    }
  })

  // Real Cover & Stego files + preview blob URLs (revoked on change/unmount)
  const [cover, setCover] = useState<CoverImageMeta>(DEFAULT_COVER)
  const [coverFile, setCoverFile] = useState<File | null>(null)
  const [coverEntropy, setCoverEntropy] = useState<number | null>(null)

  const [stegoFile, setStegoFile] = useState<File | null>(null)
  const [stegoUrl, setStegoUrl] = useState<string | null>(null)
  const [isStegoFromEncode, setIsStegoFromEncode] = useState(false)

  // Patient EHR & security config
  const [patientForm, setPatientForm] = useState<PatientEhrForm>(DEFAULT_PATIENT)
  const [passphrase, setPassphrase] = useState("")
  const [deltaStep, setDeltaStep] = useState<number[]>([4])

  // Real Encode pipeline state
  const [isProcessing, setIsProcessing] = useState(false)
  const [isDownloadingStego, setIsDownloadingStego] = useState(false)
  const [progressVal, setProgressVal] = useState(0)
  const [progressStepName, setProgressStepName] = useState("")
  const [encodeResult, setEncodeResult] = useState<EncodeData | null>(null)
  const [encodeError, setEncodeError] = useState<ParsedApiError | null>(null)
  const [stats, setStats] = useState<CompressionStats | null>(null)
  const [auditRefreshKey, setAuditRefreshKey] = useState(0)

  const coverLoadSeqRef = useRef(0)
  const pendingCoverUrlRef = useRef<string | null>(null)

  useEffect(() => {
    return () => {
      coverLoadSeqRef.current += 1
      if (pendingCoverUrlRef.current) {
        URL.revokeObjectURL(pendingCoverUrlRef.current)
        pendingCoverUrlRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    return () => {
      if (cover.url.startsWith("blob:")) {
        URL.revokeObjectURL(cover.url)
      }
    }
  }, [cover.url])

  useEffect(() => {
    return () => {
      if (stegoUrl && stegoUrl.startsWith("blob:")) {
        URL.revokeObjectURL(stegoUrl)
      }
    }
  }, [stegoUrl])

  useEffect(() => {
    const root = document.documentElement
    if (isDarkMode) {
      root.classList.add("dark")
    } else {
      root.classList.remove("dark")
    }
    try {
      window.localStorage.setItem("medcrypt-theme", isDarkMode ? "dark" : "light")
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [isDarkMode])

  useEffect(() => {
    const controller = new AbortController()
    checkSystemHealth(controller.signal)
      .then((data) => {
        setHealth(data)
        setLoadingHealth(false)
      })
      .catch((err) => {
        if (parseApiError(err).isCanceled) return
        setLoadingHealth(false)
      })
    return () => controller.abort()
  }, [])

  const rawPayloadJson = useMemo(
    () =>
      JSON.stringify({
        ...patientForm,
        timestamp: "2026-12-30T00:00:00.000Z",
        disclaimer:
          "UU PDP No. 27/2022 & Permenkes No. 24/2022 Protected Medical Record",
      }),
    [patientForm]
  )

  const rawByteSize = useMemo(
    () => new TextEncoder().encode(rawPayloadJson).length,
    [rawPayloadJson]
  )

  const capacityBytes = calculateDwtCapacityBytes(cover.width, cover.height)
  const headerBytes = encodeResult?.security_metadata.header_size_bytes ?? 90
  const frameBytesForDisplay = stats
    ? stats.compressedBytes + headerBytes
    : rawByteSize + headerBytes
  const capacityUsagePct =
    encodeResult?.capacity_utilization_percent !== null &&
    encodeResult?.capacity_utilization_percent !== undefined
      ? encodeResult.capacity_utilization_percent
      : capacityBytes > 0
        ? (frameBytesForDisplay / capacityBytes) * 100
        : 0
  const capacityExceeded =
    capacityBytes > 0 && frameBytesForDisplay > capacityBytes
  const capacityBarColor =
    capacityUsagePct > 100
      ? "bg-rose-500"
      : capacityUsagePct > 80
        ? "bg-amber-500"
        : "bg-gradient-to-r from-[#0D9488] to-[#14B8A6]"

  const resolveCoverFile = useCallback(async (): Promise<File> => {
    if (coverFile) return coverFile
    const response = await fetch(DEFAULT_COVER.url)
    if (!response.ok) {
      throw new Error("Gagal memuat sampel bawaan chest_xray_512.png.")
    }
    const blob = await response.blob()
    return new File([blob], DEFAULT_COVER.name, { type: "image/png" })
  }, [coverFile])

  const handleSelectCoverFile = useCallback((file: File) => {
    const seq = ++coverLoadSeqRef.current
    if (pendingCoverUrlRef.current) {
      URL.revokeObjectURL(pendingCoverUrlRef.current)
      pendingCoverUrlRef.current = null
    }
    const objectUrl = URL.createObjectURL(file)
    pendingCoverUrlRef.current = objectUrl

    setCoverFile(file)
    setCoverEntropy(null)
    setEncodeResult(null)
    setEncodeError(null)
    setStats(null)
    setProgressVal(0)
    setProgressStepName("")

    const img = new Image()
    img.onload = () => {
      if (seq !== coverLoadSeqRef.current) {
        URL.revokeObjectURL(objectUrl)
        return
      }
      pendingCoverUrlRef.current = null
      setCover({
        name: file.name,
        url: objectUrl,
        width: img.naturalWidth || 0,
        height: img.naturalHeight || 0,
        isDefault: false,
      })
      toast.success(
        `Citra pembawa dimuat: ${file.name} (${img.naturalWidth}×${img.naturalHeight} px)`
      )
    }
    img.onerror = () => {
      if (seq !== coverLoadSeqRef.current) {
        URL.revokeObjectURL(objectUrl)
        return
      }
      pendingCoverUrlRef.current = null
      // Valid TIFF files may not decode in browser <img>; still allow backend upload
      setCover({
        name: file.name,
        url: objectUrl,
        width: 0,
        height: 0,
        isDefault: false,
      })
      toast.info(
        `Citra ${file.name} dimuat (preview browser tidak tersedia; dimensi akan divalidasi backend).`
      )
    }
    img.src = objectUrl
  }, [])

  const handleResetCover = useCallback(() => {
    coverLoadSeqRef.current += 1
    if (pendingCoverUrlRef.current) {
      URL.revokeObjectURL(pendingCoverUrlRef.current)
      pendingCoverUrlRef.current = null
    }
    setCover(DEFAULT_COVER)
    setCoverFile(null)
    setCoverEntropy(null)
    setEncodeResult(null)
    setEncodeError(null)
    setStats(null)
    setProgressVal(0)
    setProgressStepName("")
    toast.info("Kembali ke sampel bawaan chest_xray_512.png.")
  }, [])

  const handleSelectStegoFile = useCallback((file: File) => {
    const objectUrl = URL.createObjectURL(file)
    setStegoFile(file)
    setStegoUrl(objectUrl)
    setIsStegoFromEncode(false)
  }, [])

  const handleExecutePipeline = async () => {
    if (passphrase.length < 8) {
      toast.error("Passphrase minimal 8 karakter.")
      return
    }

    setIsProcessing(true)
    setEncodeError(null)
    setEncodeResult(null)
    setStats(null)
    setProgressVal(25)
    setProgressStepName(
      `Mengirim citra & EHR ke /api/v1/pipeline/encode (Δ=${deltaStep[0]})...`
    )

    const payloadToSend = JSON.stringify({
      ...patientForm,
      timestamp: new Date().toISOString(),
      disclaimer:
        "UU PDP No. 27/2022 & Permenkes No. 24/2022 Protected Medical Record",
    })

    try {
      const fileToSend = await resolveCoverFile()
      const res = await encodePipeline({
        coverImage: fileToSend,
        ehrPayload: payloadToSend,
        passphrase,
        quantizationStep: deltaStep[0],
      })

      const data = res.data
      setEncodeResult(data)
      setStats({
        rawBytes: data.compression_metrics.raw_size_bytes,
        compressedBytes: data.compression_metrics.compressed_size_bytes,
        compressionRatio: data.compression_metrics.compression_ratio,
        spaceSavingPercent: data.compression_metrics.reduction_percentage,
        rawEntropy: data.compression_metrics.original_shannon_entropy,
        compressedEntropy: data.compression_metrics.payload_shannon_entropy,
        algorithm: "Pure LZ77 (32KB Window) + Canonical Huffman",
      })

      // Update cover metadata with exact backend-validated dimensions
      const [h, w] = data.image_quality_metrics.image_dimensions
      if (w > 0 && h > 0 && (cover.width !== w || cover.height !== h)) {
        setCover((prev) => ({ ...prev, width: w, height: h }))
      }

      // Fetch real lossless PNG stego artifact so Tab 2 & Tab 3 can reuse it seamlessly
      try {
        const { blob, filename } = await downloadArtifactBlob(
          data.stego_image_url
        )
        const generatedFile = new File([blob], filename, { type: "image/png" })
        const previewUrl = URL.createObjectURL(blob)
        setStegoFile(generatedFile)
        setStegoUrl(previewUrl)
        setIsStegoFromEncode(true)
      } catch {
        // Non-fatal: Download button will retry fetching the artifact directly
      }

      setProgressVal(100)
      setProgressStepName(
        `Selesai! Stego PNG siap diunduh (${data.execution_time_ms.toFixed(1)} ms).`
      )
      setAuditRefreshKey((k) => k + 1)
      toast.success(
        `Encode berhasil! PSNR: ${formatPsnr(data.image_quality_metrics.psnr_db)} • SSIM: ${data.image_quality_metrics.ssim.toFixed(4)}`
      )
    } catch (err) {
      const parsed = parseApiError(err)
      setEncodeError(parsed)
      setProgressVal(0)
      setProgressStepName("")
      toast.error(`${parsed.title}: ${parsed.detail}`)
    } finally {
      setIsProcessing(false)
    }
  }

  const handleDownloadStego = async () => {
    if (!encodeResult) return
    setIsDownloadingStego(true)
    try {
      const { blob, filename } = await downloadArtifactBlob(
        encodeResult.stego_image_url
      )
      downloadBlobFile(filename, blob)
      // Cache stego file for Tab 2 & Tab 3 only if not already loaded
      if (!stegoFile || stegoFile.name !== filename) {
        const downloadedFile = new File([blob], filename, { type: "image/png" })
        const previewUrl = URL.createObjectURL(blob)
        setStegoFile(downloadedFile)
        setStegoUrl(previewUrl)
        setIsStegoFromEncode(true)
      }
      toast.success(`Mengunduh ${filename}`)
    } catch (err) {
      const parsed = await parseApiErrorAsync(err)
      toast.error(`${parsed.title}: ${parsed.detail}`)
    } finally {
      setIsDownloadingStego(false)
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col font-sans text-[#1E293B] selection:bg-[#12A89D] selection:text-white">
      <HeaderBar
        health={health}
        loadingHealth={loadingHealth}
        isDarkMode={isDarkMode}
        onToggleTheme={() => setIsDarkMode((prev) => !prev)}
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab)
          document
            .getElementById("workspace")
            ?.scrollIntoView({ behavior: "smooth" })
        }}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-10 px-4 py-8 sm:px-6">
        <HeroSection
          onStartEmbed={() => {
            setActiveTab("embed")
            document
              .getElementById("workspace")
              ?.scrollIntoView({ behavior: "smooth" })
          }}
          onOpenForensics={() => {
            setActiveTab("forensics")
            document
              .getElementById("workspace")
              ?.scrollIntoView({ behavior: "smooth" })
          }}
          capacityText={
            capacityBytes > 0 ? formatBytes(capacityBytes) : "Auto"
          }
          delta={deltaStep[0]}
        />

        <Suspense
          fallback={<LazySectionFallback label="diagram pipeline @xyflow/react" />}
        >
          <PipelineFlowVisualizer
            rawByteSize={rawByteSize}
            stats={stats}
            delta={deltaStep[0]}
            capacityBytes={capacityBytes}
            encodeResult={encodeResult}
            isProcessing={isProcessing}
            passphraseReady={passphrase.length >= 8}
            isDarkMode={isDarkMode}
          />
        </Suspense>

        <Tabs
          id="workspace"
          value={activeTab}
          onValueChange={setActiveTab}
          className="w-full scroll-mt-24 space-y-6"
        >
          {/* Rounded White Mode Switcher Bar */}
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#CBD5E1] bg-white p-2 shadow-sm sm:flex-row sm:items-center">
            <TabsList className="h-auto w-full flex-wrap justify-start gap-1 rounded-xl bg-transparent p-0 sm:w-auto">
              <TabsTrigger
                value="embed"
                className="rounded-full px-4 py-2 text-xs font-bold text-[#334155] transition-all hover:bg-slate-100 hover:text-[#0F172A] data-[state=active]:bg-[#0F766E] data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-teal-700/25"
              >
                <Lock className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                1. Secure &amp; Embed
              </TabsTrigger>
              <TabsTrigger
                value="extract"
                className="rounded-full px-4 py-2 text-xs font-bold text-[#334155] transition-all hover:bg-slate-100 hover:text-[#0F172A] data-[state=active]:bg-[#0F766E] data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-teal-700/25"
              >
                <Unlock className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                2. Extract &amp; Restore
              </TabsTrigger>
              <TabsTrigger
                value="forensics"
                className="rounded-full px-4 py-2 text-xs font-bold text-[#334155] transition-all hover:bg-slate-100 hover:text-[#0F172A] data-[state=active]:bg-[#0F766E] data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-teal-700/25 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Activity className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                3. Forensic &amp; Quality Lab
              </TabsTrigger>
              <TabsTrigger
                value="audit"
                className="rounded-full px-4 py-2 text-xs font-bold text-[#334155] transition-all hover:bg-slate-100 hover:text-[#0F172A] data-[state=active]:bg-[#0F766E] data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-teal-700/25 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Database className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                4. Audit Ledger
              </TabsTrigger>
            </TabsList>

            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-100 px-3.5 py-1.5 text-[11px] font-semibold text-[#334155]">
              <Zap
                className="h-3.5 w-3.5 shrink-0 text-[#0F766E]"
                aria-hidden="true"
              />
              <span className="tabular-nums">
                LZ77 + Huffman • AES 256 GCM (MCVT 90 B) • 2D-DWT (Δ=
                {deltaStep[0]})
              </span>
            </div>
          </div>

          {/* TAB 1: SECURE & EMBED — 12-Column Grid (7 Left / 5 Right) */}
          <TabsContent value="embed" className="mt-0 space-y-6">
            <div className="grid grid-cols-12 items-start gap-6">
              <div className="col-span-12 space-y-6 lg:col-span-7">
                <CoverImageCard
                  cover={cover}
                  onSelectFile={handleSelectCoverFile}
                  onResetDefault={handleResetCover}
                  coverEntropy={coverEntropy}
                />

                <PatientFormCard
                  form={patientForm}
                  onChange={setPatientForm}
                  onResetSample={() => {
                    setPatientForm(DEFAULT_PATIENT)
                    toast.info("Formulir direset ke data sampel pasien.")
                  }}
                  rawByteSize={rawByteSize}
                  capacityBytes={capacityBytes > 0 ? capacityBytes : Infinity}
                />

                <CompressionMeter stats={stats} isProcessing={isProcessing} />

                <McvtHeaderInspector
                  compressedBytes={stats?.compressedBytes ?? 0}
                  originalBytes={stats?.rawBytes ?? rawByteSize}
                  sha256Hash={encodeResult?.security_metadata.sha256_hash ?? null}
                />
              </div>

              {/* Right Column (5 cols): Sticky Security & Download Panel */}
              <div className="col-span-12 space-y-6 lg:col-span-5 lg:sticky lg:top-24">
                <SecurityConfigCard
                  passphrase={passphrase}
                  onPassphraseChange={(val) => {
                    setPassphrase(val)
                    if (encodeError) setEncodeError(null)
                  }}
                  deltaStep={deltaStep}
                  onDeltaStepChange={setDeltaStep}
                  isProcessing={isProcessing}
                  progressVal={progressVal}
                  progressStepName={progressStepName}
                  onExecute={() => {
                    void handleExecutePipeline()
                  }}
                  capacityExceeded={capacityExceeded && Boolean(stats)}
                  coverWidth={cover.width}
                  payloadBytes={rawByteSize}
                />

                {encodeError && (
                  <Card
                    role="alert"
                    className="border-rose-200 bg-rose-50 text-rose-800 shadow-sm dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200"
                  >
                    <CardContent className="space-y-1.5 p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-bold text-rose-700 dark:text-rose-300">
                          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                          {encodeError.title}
                        </span>
                        {encodeError.status !== null && (
                          <Badge
                            variant="destructive"
                            className="font-mono text-[10px]"
                          >
                            HTTP {encodeError.status}
                          </Badge>
                        )}
                      </div>
                      <p className="flex items-start gap-1.5 text-[11px] text-rose-700/95 dark:text-rose-200/90">
                        <AlertTriangle
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{encodeError.detail}</span>
                      </p>
                      {encodeError.errors && encodeError.errors.length > 0 && (
                        <ul className="list-inside list-disc space-y-0.5 rounded-lg border border-rose-200 bg-white/70 p-2 text-[11px] text-rose-700 dark:border-rose-500/30 dark:bg-slate-900/70 dark:text-rose-200">
                          {encodeError.errors.map((issue, idx) => (
                            <li key={`${issue.loc.join(".")}-${idx}`}>
                              <span className="font-mono font-semibold">
                                {issue.loc.join(".")}
                              </span>
                              : {issue.msg}
                            </li>
                          ))}
                        </ul>
                      )}
                    </CardContent>
                  </Card>
                )}

                <Card className="clinical-card border-t-[3px] border-t-[#059669]">
                  <CardHeader className="p-6 pb-4">
                    <CardTitle className="flex items-center gap-2.5 text-base font-bold tracking-[-0.02em] text-[#0F172A]">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#059669] text-white shadow-sm shadow-emerald-600/25">
                        <Download className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>4. Unduh Stego-Medical Image</span>
                    </CardTitle>
                    <CardDescription className="text-xs text-[#475569]">
                      Citra rontgen PNG lossless hasil penyisipan asli dari{" "}
                      <code className="font-mono">/api/v1/pipeline/encode</code>.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 p-6 pt-0 text-xs">
                    {encodeResult ? (
                      <div className="space-y-3 rounded-xl border border-[#6EE7B7] bg-[#ECFDF5] p-4 text-[#065F46] dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-bold text-[#065F46] dark:text-emerald-300">
                            <CheckCircle2
                              className="h-4 w-4 text-[#059669] dark:text-emerald-400"
                              aria-hidden="true"
                            />
                            Stego PNG Siap Diunduh
                          </span>
                          <Badge variant="success" className="font-mono text-[10px]">
                            {encodeResult.execution_time_ms.toFixed(1)} ms
                          </Badge>
                        </div>

                        {/* Real Capacity Usage Bar */}
                        <div className="space-y-1.5 pt-0.5">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="tabular-nums font-bold text-[#065F46] dark:text-slate-100">
                              Frame: {formatBytes(frameBytesForDisplay)} /{" "}
                              {capacityBytes > 0
                                ? formatBytes(capacityBytes)
                                : "-"}
                            </span>
                            <span className="tabular-nums font-mono font-bold text-[#059669] dark:text-emerald-300">
                              {capacityUsagePct.toFixed(2)}% used
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-white ring-1 ring-emerald-200 dark:bg-slate-800 dark:ring-slate-700">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ease-out ${capacityBarColor}`}
                              style={{
                                width: `${Math.min(100, Math.max(0, capacityUsagePct))}%`,
                              }}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div className="rounded-lg bg-white/80 p-2 dark:bg-slate-900/60">
                            <span className="block text-[10px] text-[#065F46]/80 dark:text-emerald-300/80">
                              PSNR / SSIM
                            </span>
                            <span className="tabular-nums font-mono font-bold">
                              {formatPsnr(
                                encodeResult.image_quality_metrics.psnr_db
                              )}{" "}
                              •{" "}
                              {encodeResult.image_quality_metrics.ssim.toFixed(
                                4
                              )}
                            </span>
                          </div>
                          <div className="rounded-lg bg-white/80 p-2 dark:bg-slate-900/60">
                            <span className="block text-[10px] text-[#065F46]/80 dark:text-emerald-300/80">
                              Sub-band LL / MSE
                            </span>
                            <span className="tabular-nums font-mono font-bold">
                              {encodeResult.ll_subband_unchanged === true
                                ? "Utuh"
                                : encodeResult.ll_subband_unchanged === false
                                  ? "Berubah"
                                  : "-"}{" "}
                              •{" "}
                              {encodeResult.image_quality_metrics.mse.toFixed(4)}
                            </span>
                          </div>
                        </div>

                        <div className="text-[10px]">
                          <span className="font-semibold">
                            Chi-Square ({encodeResult.forensic_metrics.passed ? "LOLOS" : "PERINGATAN"}):{" "}
                          </span>
                          <span className="tabular-nums font-mono">
                            χ²={encodeResult.forensic_metrics.chi_square_statistic.toFixed(2)}, skor={encodeResult.forensic_metrics.p_value.toFixed(4)}
                          </span>
                        </div>
                        <div className="text-[10px]">
                          <span className="font-semibold">SHA-256: </span>
                          <code className="break-all font-mono">
                            {encodeResult.security_metadata.sha256_hash}
                          </code>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 text-[11px] text-[#64748B]">
                        Belum ada citra stego yang dihasilkan. Isi passphrase
                        (min. 8 karakter) dan klik{" "}
                        <strong className="text-[#0F172A]">
                          Jalankan Pipeline MedCrypt-Vault
                        </strong>{" "}
                        untuk membuat PNG stego asli dari backend.
                      </div>
                    )}

                    <Button
                      type="button"
                      variant="outline"
                      disabled={!encodeResult || isDownloadingStego}
                      onClick={() => {
                        void handleDownloadStego()
                      }}
                      className="h-10 w-full rounded-xl border-[#059669] bg-white text-xs font-bold text-[#059669] transition-all duration-200 hover:bg-[#059669] hover:text-white disabled:border-slate-300 disabled:text-slate-400 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-[#059669] dark:hover:text-white"
                    >
                      {isDownloadingStego ? (
                        <RefreshCw
                          className="mr-2 h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Download
                          className="mr-2 h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                      )}
                      {isDownloadingStego
                        ? "Mengunduh PNG..."
                        : "Unduh Stego Image (.png)"}
                    </Button>
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>

          {/* TAB 2: EXTRACT & RESTORE */}
          <TabsContent value="extract" className="mt-0">
            <ExtractRestoreTab
              stegoFile={stegoFile}
              stegoPreviewUrl={stegoUrl}
              onSelectStegoFile={handleSelectStegoFile}
              initialDelta={deltaStep[0]}
              isStegoFromEncode={isStegoFromEncode}
              onExtractComplete={() => setAuditRefreshKey((k) => k + 1)}
            />
          </TabsContent>

          {/* TAB 3: FORENSIC & QUALITY LAB */}
          <TabsContent value="forensics" className="mt-0">
            <Suspense
              fallback={<LazySectionFallback label="Forensic & Quality Lab" />}
            >
              <ForensicLabTab
                coverFile={coverFile}
                coverName={cover.name}
                coverUrl={cover.url}
                stegoFile={stegoFile}
                stegoUrl={stegoUrl}
                delta={deltaStep[0]}
                onSelectCoverFile={handleSelectCoverFile}
                onSelectStegoFile={handleSelectStegoFile}
                onResolveCoverFile={resolveCoverFile}
                onCoverEntropyUpdate={setCoverEntropy}
                isDarkMode={isDarkMode}
                onForensicsComplete={() => setAuditRefreshKey((k) => k + 1)}
              />
            </Suspense>
          </TabsContent>

          {/* TAB 4: FORENSIC AUDIT LEDGER */}
          <TabsContent value="audit" className="mt-0">
            <Suspense fallback={<LazySectionFallback label="Audit Ledger" />}>
              <AuditLedgerTab refreshKey={auditRefreshKey} />
            </Suspense>
          </TabsContent>
        </Tabs>
      </main>

      <footer className="mt-8 border-t border-[#CBD5E1] bg-white/90">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-2 px-4 py-4 text-center text-xs text-[#475569] sm:flex-row sm:px-6 sm:text-left">
          <span className="font-semibold text-[#0F172A]">
            MedCrypt-Vault{" "}
            <span className="font-normal text-[#475569]">
              • Medical PACS Workstation
            </span>
          </span>
          <span className="text-[#475569]">
            LZ77 + Canonical Huffman • AES-256-GCM • 2D-DWT Haar
          </span>
        </div>
      </footer>
    </div>
  )
}

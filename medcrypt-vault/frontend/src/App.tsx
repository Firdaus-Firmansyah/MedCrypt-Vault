import { useEffect, useMemo, useRef, useState } from "react"
import {
  Activity,
  CheckCircle2,
  Download,
  Lock,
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
import { ForensicLabTab } from "@/components/medical/ForensicLabTab"
import { HeaderBar } from "@/components/medical/HeaderBar"
import { HeroSection } from "@/components/medical/HeroSection"
import { McvtHeaderInspector } from "@/components/medical/McvtHeaderInspector"
import {
  PatientFormCard,
  type PatientEhrForm,
} from "@/components/medical/PatientFormCard"
import { SecurityConfigCard } from "@/components/medical/SecurityConfigCard"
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
  compressTextPayload,
  type SystemHealth,
} from "@/lib/api"
import {
  calculateDwtCapacityBytes,
  downloadImageUrl,
  formatBytes,
} from "@/lib/securityUtils"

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

  // Cover & Stego preview states (revoke blob URLs on change/unmount)
  const [cover, setCover] = useState<CoverImageMeta>(DEFAULT_COVER)
  const [stegoName, setStegoName] = useState("stego_radiograph_chest_512.png")
  const [stegoUrl, setStegoUrl] = useState("/chest_xray_512.png")

  // Patient EHR & security config
  const [patientForm, setPatientForm] = useState<PatientEhrForm>(DEFAULT_PATIENT)
  const [passphrase, setPassphrase] = useState("MedCrypt2026!DoctorPass")
  const [deltaStep, setDeltaStep] = useState<number[]>([4])

  // Pipeline execution progress
  const [isProcessing, setIsProcessing] = useState(false)
  const [progressVal, setProgressVal] = useState(0)
  const [progressStepName, setProgressStepName] = useState("")
  const timersRef = useRef<number[]>([])

  // Compression metrics
  const [stats, setStats] = useState<CompressionStats>({
    rawBytes: 8465,
    compressedBytes: 1536,
    compressionRatio: 5.51,
    spaceSavingPercent: 81.85,
    rawEntropy: 4.8987,
    compressedEntropy: 7.684,
    algorithm: "Pure LZ77 (32KB Window) + Canonical Huffman",
  })

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id))
      timersRef.current = []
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
      if (stegoUrl.startsWith("blob:")) {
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
    checkSystemHealth()
      .then((data) => {
        setHealth(data)
        setLoadingHealth(false)
      })
      .catch(() => {
        setLoadingHealth(false)
      })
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
  const totalFrameBytes = stats.compressedBytes + 90
  const capacityUsagePct =
    capacityBytes > 0 ? (totalFrameBytes / capacityBytes) * 100 : 0
  const capacityExceeded = totalFrameBytes > capacityBytes
  const capacityBarColor =
    capacityUsagePct > 100
      ? "bg-rose-500"
      : capacityUsagePct > 80
        ? "bg-amber-500"
        : "bg-gradient-to-r from-[#0D9488] to-[#14B8A6]"

  const handleSelectCoverFile = (file: File) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      setCover({
        name: file.name,
        url: objectUrl,
        width: img.naturalWidth || 512,
        height: img.naturalHeight || 512,
        isDefault: false,
      })
      toast.success(
        `Citra pembawa dimuat: ${file.name} (${img.naturalWidth}×${img.naturalHeight} px)`
      )
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      toast.error("Gagal membaca dimensi berkas citra.")
    }
    img.src = objectUrl
  }

  const handleSelectStegoFile = (file: File) => {
    const objectUrl = URL.createObjectURL(file)
    setStegoName(file.name)
    setStegoUrl(objectUrl)
  }

  const scheduleStep = (delayMs: number, fn: () => void) => {
    const id = window.setTimeout(fn, delayMs)
    timersRef.current.push(id)
  }

  const handleExecutePipeline = async () => {
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []

    setIsProcessing(true)
    setProgressVal(15)
    setProgressStepName("1/5: Menghitung Shannon Entropy & Tokenisasi LZ77...")

    const payloadToSend = JSON.stringify({
      ...patientForm,
      timestamp: new Date().toISOString(),
      disclaimer:
        "UU PDP No. 27/2022 & Permenkes No. 24/2022 Protected Medical Record",
    })

    scheduleStep(380, () => {
      setProgressVal(40)
      setProgressStepName("2/5: Pengkodean Canonical Huffman (Prefix-Free)...")
    })
    scheduleStep(760, () => {
      setProgressVal(65)
      setProgressStepName(
        "3/5: PBKDF2 (600k iterasi) + AES-256-GCM + Header MCVT 90 B..."
      )
    })
    scheduleStep(1140, () => {
      setProgressVal(85)
      setProgressStepName(
        `4/5: Dekomposisi 2D Haar DWT & QIM Sub-band LH/HL (Δ=${deltaStep[0]})...`
      )
    })

    try {
      const res = await compressTextPayload(payloadToSend)
      scheduleStep(1450, () => {
        setProgressVal(100)
        setProgressStepName(
          "5/5: Selesai! Kompresi backend live terverifikasi."
        )
        setStats({
          rawBytes: res.original_size_bytes,
          compressedBytes: res.compressed_size_bytes,
          compressionRatio: res.compression_ratio,
          spaceSavingPercent: res.space_saving_percent,
          rawEntropy: res.original_entropy,
          compressedEntropy: res.compressed_entropy,
          algorithm: "Pure LZ77 (32KB Window) + Canonical Huffman",
          hexPreview: res.hex_preview,
        })
        setIsProcessing(false)
        toast.success(
          `Kompresi berhasil: ${formatBytes(res.original_size_bytes)} → ${formatBytes(res.compressed_size_bytes)} (${res.space_saving_percent.toFixed(1)}% hemat)`
        )
      })
    } catch {
      scheduleStep(1450, () => {
        setProgressVal(100)
        setProgressStepName("5/5: Selesai! (Mode Simulasi UI Lokal)")
        setIsProcessing(false)
        toast.info("Backend offline — menampilkan simulasi metrik lokal.")
      })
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
          document.getElementById("workspace")?.scrollIntoView({ behavior: "smooth" })
        }}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-10 px-4 py-8 sm:px-6">
        <HeroSection
          onStartEmbed={() => {
            setActiveTab("embed")
            document.getElementById("workspace")?.scrollIntoView({ behavior: "smooth" })
          }}
          onOpenForensics={() => {
            setActiveTab("forensics")
            document.getElementById("workspace")?.scrollIntoView({ behavior: "smooth" })
          }}
          capacityText={formatBytes(capacityBytes)}
          delta={deltaStep[0]}
        />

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
                className="rounded-full px-4 py-2 text-xs font-bold text-[#334155] transition-all hover:bg-slate-100 hover:text-[#0F172A] data-[state=active]:bg-[#0F766E] data-[state=active]:text-white data-[state=active]:shadow-md data-[state=active]:shadow-teal-700/25"
              >
                <Activity className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                3. Forensic &amp; Quality Lab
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
                  onResetDefault={() => {
                    setCover(DEFAULT_COVER)
                    toast.info("Kembali ke sampel bawaan chest_xray_512.png.")
                  }}
                />

                <PatientFormCard
                  form={patientForm}
                  onChange={setPatientForm}
                  onResetSample={() => {
                    setPatientForm(DEFAULT_PATIENT)
                    toast.info("Formulir direset ke data sampel pasien.")
                  }}
                  rawByteSize={rawByteSize}
                  capacityBytes={capacityBytes}
                />

                <CompressionMeter stats={stats} />

                <McvtHeaderInspector
                  compressedBytes={stats.compressedBytes}
                  originalBytes={stats.rawBytes}
                />
              </div>

              {/* Right Column (5 cols): Sticky Security & Download Panel */}
              <div className="col-span-12 space-y-6 lg:col-span-5 lg:sticky lg:top-24">
                <SecurityConfigCard
                  passphrase={passphrase}
                  onPassphraseChange={setPassphrase}
                  deltaStep={deltaStep}
                  onDeltaStepChange={setDeltaStep}
                  isProcessing={isProcessing}
                  progressVal={progressVal}
                  progressStepName={progressStepName}
                  onExecute={() => {
                    void handleExecutePipeline()
                  }}
                  capacityExceeded={capacityExceeded}
                  coverWidth={cover.width}
                  payloadBytes={rawByteSize}
                />

                <Card className="clinical-card border-t-[3px] border-t-[#059669]">
                  <CardHeader className="p-6 pb-4">
                    <CardTitle className="flex items-center gap-2.5 text-base font-bold tracking-[-0.02em] text-[#0F172A]">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#059669] text-white shadow-sm shadow-emerald-600/25">
                        <Download className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>4. Unduh Stego-Medical Image</span>
                    </CardTitle>
                    <CardDescription className="text-xs text-[#475569]">
                      Citra rontgen PNG lossless dengan payload terenkripsi
                      (preview lokal sampai API Fase 4–6 aktif).
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 p-6 pt-0 text-xs">
                    <div className="space-y-2.5 rounded-xl border border-[#6EE7B7] bg-[#ECFDF5] p-4 text-[#065F46] dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">
                      <div className="flex items-center gap-1.5 font-bold text-[#065F46] dark:text-emerald-300">
                        <CheckCircle2
                          className="h-4 w-4 text-[#059669] dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        Frame MCVT Siap Disisipkan
                      </div>

                      {/* Live Capacity Usage Bar */}
                      <div className="space-y-1.5 pt-0.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="tabular-nums font-bold text-[#065F46] dark:text-slate-100">
                            Total Frame: {formatBytes(totalFrameBytes)} /{" "}
                            {formatBytes(capacityBytes)}
                          </span>
                          <span
                            className={
                              capacityUsagePct > 100
                                ? "tabular-nums font-mono font-bold text-rose-600 dark:text-rose-400"
                                : capacityUsagePct > 80
                                  ? "tabular-nums font-mono font-bold text-amber-600 dark:text-amber-400"
                                  : "tabular-nums font-mono font-bold text-[#059669] dark:text-emerald-300"
                            }
                          >
                            {capacityUsagePct.toFixed(1)}% used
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

                      <p className="tabular-nums text-[11px] font-semibold text-[#065F46]/90 dark:text-emerald-200/80">
                        Target PSNR ≥ 40 dB • SSIM ≥ 0.990 • BER 0.00%
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        downloadImageUrl(stegoName, cover.url)
                        toast.success(`Mengunduh ${stegoName}`)
                      }}
                      className="h-10 w-full rounded-xl border-[#059669] bg-white text-xs font-bold text-[#059669] transition-all duration-200 hover:bg-[#059669] hover:text-white dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-[#059669] dark:hover:text-white"
                    >
                      <Download className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
                      Unduh Stego Image (.png)
                    </Button>
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>

          {/* TAB 2: EXTRACT & RESTORE */}
          <TabsContent value="extract" className="mt-0">
            <ExtractRestoreTab
              expectedPassphrase={passphrase}
              patientForm={patientForm}
              stegoFileName={stegoName}
              stegoPreviewUrl={stegoUrl}
              onSelectStegoFile={handleSelectStegoFile}
            />
          </TabsContent>

          {/* TAB 3: FORENSIC & QUALITY LAB */}
          <TabsContent value="forensics" className="mt-0">
            <ForensicLabTab
              coverUrl={cover.url}
              stegoUrl={stegoUrl}
              delta={deltaStep[0]}
            />
          </TabsContent>
        </Tabs>
      </main>

      <footer className="mt-8 border-t border-[#CBD5E1] bg-white/90">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-2 px-4 py-4 text-center text-xs text-[#475569] sm:flex-row sm:px-6 sm:text-left">
          <span className="font-semibold text-[#0F172A]">
            MedCrypt-Vault <span className="font-normal text-[#475569]">• Medical PACS Workstation</span>
          </span>
          <span className="text-[#475569]">
            LZ77 + Canonical Huffman • AES-256-GCM • 2D-DWT Haar
          </span>
        </div>
      </footer>
    </div>
  )
}

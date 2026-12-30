import { useState } from "react"
import {
  Activity,
  BarChart3 as BarChartIcon,
  Eye,
  Layers,
  ShieldCheck,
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

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Slider } from "@/components/ui/slider"
import { cn } from "@/lib/utils"

const CHI_SQUARE_DATA = [
  { block: "10%", pValue: 0.94 },
  { block: "20%", pValue: 0.91 },
  { block: "30%", pValue: 0.88 },
  { block: "40%", pValue: 0.85 },
  { block: "50%", pValue: 0.82 },
  { block: "60%", pValue: 0.79 },
  { block: "70%", pValue: 0.75 },
  { block: "80%", pValue: 0.71 },
  { block: "90%", pValue: 0.68 },
  { block: "100%", pValue: 0.65 },
]

const HISTOGRAM_DATA = [
  { bin: "0-31", original: 1840, stego: 1845 },
  { bin: "32-63", original: 3200, stego: 3192 },
  { bin: "64-95", original: 6850, stego: 6840 },
  { bin: "96-127", original: 9400, stego: 9410 },
  { bin: "128-159", original: 8200, stego: 8195 },
  { bin: "160-191", original: 4600, stego: 4610 },
  { bin: "192-223", original: 2100, stego: 2095 },
  { bin: "224-255", original: 750, stego: 752 },
]

type SubbandKey = "LL" | "LH" | "HL" | "HH"

interface ForensicLabTabProps {
  coverUrl: string
  stegoUrl: string
  delta: number
}

export function ForensicLabTab({
  coverUrl,
  stegoUrl,
  delta,
}: ForensicLabTabProps) {
  const [splitPercent, setSplitPercent] = useState<number[]>([50])
  const [showDiffAmplified, setShowDiffAmplified] = useState(false)
  const [activeSubband, setActiveSubband] = useState<SubbandKey>("LH")

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-800 shadow-sm">
        <span>
          <strong>Catatan Forensik:</strong> Grafik di bawah menampilkan data
          preview UI. Integrasi kalkulasi nyata MSE, PSNR, SSIM, Chi-Square (χ²),
          dan Difference Map akan aktif pada Fase 5–6.
        </span>
        <Badge
          variant="outline"
          className="border-amber-300 bg-white text-[10px] font-semibold text-amber-700"
        >
          Preview Mode
        </Badge>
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
                  ? "Diff Amplified ×20"
                  : "Normal Split Compare"}
              </Button>
            </div>
            <CardDescription className="text-xs text-[#64748B]">
              Geser slider untuk membandingkan Citra Asli (kiri) vs{" "}
              {showDiffAmplified ? "Amplified Diff |I - I'| × 20" : "Citra Stego"}{" "}
              (kanan).
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Keep dark #0F172A clinical frame for X-ray diagnostic accuracy */}
            <div className="relative mx-auto aspect-square w-full max-w-[340px] select-none overflow-hidden rounded-xl border-2 border-[#0F172A] bg-[#0F172A] shadow-inner">
              <img
                src={stegoUrl}
                alt="Citra Stego Radiologi"
                className={cn(
                  "absolute inset-0 h-full w-full object-cover",
                  showDiffAmplified &&
                    "brightness-150 contrast-200 hue-rotate-180 invert"
                )}
              />

              <div
                className="absolute inset-0 overflow-hidden"
                style={{
                  clipPath: `inset(0 ${100 - splitPercent[0]}% 0 0)`,
                }}
              >
                <img
                  src={coverUrl}
                  alt="Citra Cover Asli"
                  className="h-full w-full object-cover"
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
                {showDiffAmplified ? "|I - I'| × 20" : "Stego Image"}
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
              <div className="rounded-xl border border-[#CBEBE9] bg-[#F6FBFB] p-2.5">
                <span className="block text-[#64748B]">Target PSNR</span>
                <span className="tabular-nums font-mono font-bold text-emerald-700">
                  ≥ 40.0 dB
                </span>
              </div>
              <div className="rounded-xl border border-[#CBEBE9] bg-[#F6FBFB] p-2.5">
                <span className="block text-[#64748B]">Target SSIM</span>
                <span className="tabular-nums font-mono font-bold text-emerald-700">
                  ≥ 0.990
                </span>
              </div>
              <div className="rounded-xl border border-[#CBEBE9] bg-[#F6FBFB] p-2.5">
                <span className="block text-[#64748B]">Target BER</span>
                <span className="tabular-nums font-mono font-bold text-[#12A89D]">
                  0.00%
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 2. 2D-DWT Subband Decomposition Explorer */}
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
              Pilih kuadran untuk memahami peran frekuensi &amp; proteksi organ
              vital pasien.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="mx-auto grid aspect-square max-w-[300px] grid-cols-2 gap-2.5 rounded-2xl border border-[#E2E8F0] bg-[#F1F5F9] p-3">
              {(
                [
                  {
                    key: "LL" as const,
                    title: "Aproksimasi (Vital)",
                    badge: "Terkunci",
                    activeClass:
                      "border-emerald-500 bg-emerald-50 text-emerald-800 shadow-sm",
                  },
                  {
                    key: "HL" as const,
                    title: "Detail Vertikal",
                    badge: "QIM Aktif",
                    activeClass:
                      "border-[#12A89D] bg-[#E0F5F4] text-[#0E7A72] shadow-sm",
                  },
                  {
                    key: "LH" as const,
                    title: "Detail Horizontal",
                    badge: "QIM Aktif",
                    activeClass:
                      "border-[#12A89D] bg-[#E0F5F4] text-[#0E7A72] shadow-sm",
                  },
                  {
                    key: "HH" as const,
                    title: "Detail Diagonal",
                    badge: "Dicadangkan",
                    activeClass:
                      "border-purple-400 bg-purple-50 text-purple-800 shadow-sm",
                  },
                ] as const
              ).map((q) => {
                const isActive = activeSubband === q.key
                return (
                  <button
                    key={q.key}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setActiveSubband(q.key)}
                    className={cn(
                      "flex flex-col items-center justify-center gap-1 rounded-xl border-2 p-3 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12A89D]",
                      isActive
                        ? q.activeClass
                        : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#12A89D]/50 hover:bg-[#F6FBFB]"
                    )}
                  >
                    <span className="font-mono text-lg font-extrabold">
                      {q.key}
                    </span>
                    <span className="text-[10px] font-medium leading-tight">
                      {q.title}
                    </span>
                    <span className="rounded-full bg-white/90 px-2 py-0.5 text-[9px] font-semibold shadow-sm">
                      {q.badge}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs leading-relaxed">
              {activeSubband === "LL" && (
                <p className="text-emerald-800">
                  <strong className="inline-flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    Kuadran LL (Low-Low):
                  </strong>{" "}
                  Menyimpan lebih dari 95% energi citra (anatomi paru, tulang
                  rusuk, jantung). <em>Dilarang disisipi bit</em> demi menjaga
                  akurasi diagnosa radiologis.
                </p>
              )}
              {activeSubband === "LH" && (
                <p className="text-[#0E7A72]">
                  <strong>Kuadran LH (Low-High):</strong> Menangkap tepi
                  horizontal. Digunakan sebagai sub-band primer penyisipan bit
                  frame MCVT via modulasi QIM (Δ = {delta}).
                </p>
              )}
              {activeSubband === "HL" && (
                <p className="text-[#0E7A72]">
                  <strong>Kuadran HL (High-Low):</strong> Menangkap tepi
                  vertikal. Digunakan sebagai sub-band sekunder penyisipan bit
                  untuk kapasitas ganda tanpa mengganggu LL.
                </p>
              )}
              {activeSubband === "HH" && (
                <p className="text-purple-800">
                  <strong>Kuadran HH (High-High):</strong> Menangkap tekstur
                  diagonal halus (noise alami). Dicadangkan agar distribusi
                  statistik tidak mudah terdeteksi steganalisis.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* 3. Chi-Square Steganalysis Curve */}
        <Card className="clinical-card">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#1E293B]">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#12A89D]">
                  <Activity className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>
                  Uji Forensik <span className="text-[#12A89D]">Chi-Square</span>{" "}
                  (χ²)
                </span>
              </CardTitle>
              <Badge variant="success" className="text-[10px]">
                Target p &gt; 0.05
              </Badge>
            </div>
            <CardDescription className="text-xs text-[#64748B]">
              Kurva probabilitas pasangan nilai piksel (PoVs) terhadap ambang
              kritis signifikansi p = 0.05.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={CHI_SQUARE_DATA}
                margin={{ top: 10, right: 16, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="block" stroke="#64748B" fontSize={11} />
                <YAxis stroke="#64748B" domain={[0, 1]} fontSize={11} />
                <RechartsTooltip
                  contentStyle={{
                    backgroundColor: "#FFFFFF",
                    borderColor: "#E2E8F0",
                    borderRadius: "10px",
                    fontSize: 12,
                    color: "#1E293B",
                    boxShadow: "0 8px 20px rgba(18, 168, 157, 0.12)",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11, color: "#475569" }} />
                <ReferenceLine
                  y={0.05}
                  label={{
                    value: "Batas p=0.05",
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
                  name="p-value Citra Stego"
                  dot={{ fill: "#12A89D", r: 3.5 }}
                  activeDot={{ r: 5.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* 4. Comparative Histogram */}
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
              <Badge variant="secondary" className="text-[10px]">
                Grayscale 8-bit
              </Badge>
            </div>
            <CardDescription className="text-xs text-[#64748B]">
              Distribusi intensitas piksel citra asli vs stego saling berhimpit.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={HISTOGRAM_DATA}
                margin={{ top: 10, right: 16, left: -10, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="bin" stroke="#64748B" fontSize={10} />
                <YAxis stroke="#64748B" fontSize={11} />
                <RechartsTooltip
                  contentStyle={{
                    backgroundColor: "#FFFFFF",
                    borderColor: "#E2E8F0",
                    borderRadius: "10px",
                    fontSize: 12,
                    color: "#1E293B",
                    boxShadow: "0 8px 20px rgba(18, 168, 157, 0.12)",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11, color: "#475569" }} />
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
    </div>
  )
}

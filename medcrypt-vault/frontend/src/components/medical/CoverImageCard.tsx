import { useRef, useState } from "react"
import {
  Contrast,
  Grid2x2,
  Layers,
  Maximize2,
  RotateCcw,
  Shield,
  Upload,
} from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { calculateDwtCapacityBytes, formatBytes } from "@/lib/securityUtils"
import { cn } from "@/lib/utils"

export interface CoverImageMeta {
  name: string
  url: string
  width: number
  height: number
  isDefault: boolean
}

interface CoverImageCardProps {
  cover: CoverImageMeta
  onSelectFile: (file: File) => void
  onResetDefault: () => void
  coverEntropy?: number | null
}

const ACCEPTED_TYPES = ["image/png", "image/tiff", "image/bmp", "image/x-ms-bmp"]
const ACCEPTED_EXT_REGEX = /\.(png|tiff?|bmp)$/i
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024 // 15 MB per backend upload_validation.py

function DwtQuadrantOverlay() {
  return (
    <div
      className="pointer-events-none absolute inset-0 grid grid-cols-2 grid-rows-2 transition-opacity duration-200"
      aria-hidden="true"
    >
      <div className="flex items-start justify-start border-b border-r border-emerald-400/75 bg-emerald-500/10 p-1.5">
        <span className="rounded bg-emerald-950/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300 ring-1 ring-emerald-400/40">
          LL (Untouched)
        </span>
      </div>
      <div className="flex items-start justify-end border-b border-cyan-400/75 bg-cyan-500/10 p-1.5">
        <span className="rounded bg-cyan-950/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-cyan-300 ring-1 ring-cyan-400/40">
          HL
        </span>
      </div>
      <div className="flex items-end justify-start border-r border-cyan-400/75 bg-cyan-500/10 p-1.5">
        <span className="rounded bg-cyan-950/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-cyan-300 ring-1 ring-cyan-400/40">
          LH
        </span>
      </div>
      <div className="flex items-end justify-end bg-purple-500/10 p-1.5">
        <span className="rounded bg-purple-950/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-purple-200 ring-1 ring-purple-400/40">
          HH
        </span>
      </div>
    </div>
  )
}

export function CoverImageCard({
  cover,
  onSelectFile,
  onResetDefault,
  coverEntropy = null,
}: CoverImageCardProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [highContrast, setHighContrast] = useState(false)
  const [showDwtGrid, setShowDwtGrid] = useState(false)
  const [zoomOpen, setZoomOpen] = useState(false)

  const capacityBytes = calculateDwtCapacityBytes(cover.width, cover.height)
  const capacityBits = capacityBytes * 8

  const validateAndEmit = (file: File | undefined) => {
    if (!file) return
    const typeOk = file.type ? ACCEPTED_TYPES.includes(file.type) : false
    const extOk = ACCEPTED_EXT_REGEX.test(file.name)
    if (!typeOk && !extOk) {
      toast.error(
        "Format citra tidak didukung backend. Gunakan PNG lossless, TIFF, atau BMP."
      )
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error("Ukuran citra melebihi batas aman 15 MB.")
      return
    }
    onSelectFile(file)
  }

  return (
    <Card className="clinical-card border-t-[3px] border-t-[#0284C7]">
      <CardHeader className="p-6 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2.5 text-base font-bold tracking-[-0.02em] text-[#0F172A]">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0284C7] text-white shadow-sm shadow-sky-600/25">
              <Layers className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>1. Citra Radiologi Pembawa (Cover Image)</span>
          </CardTitle>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-[11px] font-semibold text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300">
              {cover.isDefault ? "Sampel Bawaan" : "Citra Kustom"}
            </span>
            {!cover.isDefault && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onResetDefault}
                className="h-7 rounded-full px-2.5 text-[11px] text-[#334155] hover:bg-slate-100 hover:text-[#0F172A]"
              >
                <RotateCcw className="mr-1 h-3 w-3" aria-hidden="true" />
                Reset
              </Button>
            )}
          </div>
        </div>
        <CardDescription className="text-xs text-[#475569]">
          Seret atau pilih citra rontgen dada / MRI (maks. 15 MB) sebagai media
          steganografi 2D-DWT.
        </CardDescription>
      </CardHeader>

      <CardContent className="p-6 pt-0">
        {/* Balanced 2-column inner layout where X-ray viewer matches exact height of right stack */}
        <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-12">
          {/* Dark Clinical X-Ray Viewer (#020617) */}
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setIsDragging(false)
              validateAndEmit(e.dataTransfer.files[0])
            }}
            className={cn(
              "group relative min-h-[240px] w-full overflow-hidden rounded-xl bg-[#020617] p-2 ring-1 ring-slate-900/10 transition-all duration-200 md:col-span-5 md:h-full",
              isDragging && "ring-4 ring-[#0D9488]/50"
            )}
          >
            <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-lg bg-[#020617]">
              <img
                src={cover.url}
                alt={`Pratinjau citra medis ${cover.name}`}
                onError={(e) => {
                  e.currentTarget.style.visibility = "hidden"
                }}
                onLoad={(e) => {
                  e.currentTarget.style.visibility = "visible"
                }}
                className={cn(
                  "h-full w-full object-contain transition-all duration-300 ease-out",
                  highContrast && "brightness-110 contrast-150"
                )}
              />

              {showDwtGrid && <DwtQuadrantOverlay />}

              {/* Mini Radiology Toolbar (top-right translucent pill) */}
              <div
                className="absolute right-2 top-2 z-10 flex items-center gap-0.5 rounded-full border border-white/15 bg-[#0F172A]/80 p-1 shadow-lg backdrop-blur-md"
                role="toolbar"
                aria-label="Alat inspeksi radiologi"
              >
                <button
                  type="button"
                  onClick={() => setHighContrast((prev) => !prev)}
                  aria-label="Toggle kontras tinggi"
                  aria-pressed={highContrast}
                  title="Kontras Tinggi"
                  className={cn(
                    "rounded-full p-1.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400",
                    highContrast
                      ? "bg-[#0D9488] text-white"
                      : "text-slate-200 hover:bg-white/15 hover:text-white"
                  )}
                >
                  <Contrast className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowDwtGrid((prev) => !prev)}
                  aria-label="Toggle overlay kuadran 2D-DWT"
                  aria-pressed={showDwtGrid}
                  title="Overlay 2D-DWT (LL/LH/HL/HH)"
                  className={cn(
                    "rounded-full p-1.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400",
                    showDwtGrid
                      ? "bg-[#0D9488] text-white"
                      : "text-slate-200 hover:bg-white/15 hover:text-white"
                  )}
                >
                  <Grid2x2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  aria-label="Perbesar pratinjau citra"
                  title="Perbesar Citra (Zoom)"
                  className="rounded-full p-1.5 text-slate-200 transition-colors duration-200 hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {/* Filename Pill Overlaid at Bottom */}
              <div className="pointer-events-none absolute inset-x-2 bottom-2 flex justify-center">
                <span className="max-w-full truncate rounded-full border border-white/15 bg-[#0F172A]/85 px-2.5 py-1 font-mono text-[10px] font-medium text-slate-100 backdrop-blur-md">
                  {cover.name}
                </span>
              </div>
            </div>
          </div>

          <input
            ref={inputRef}
            type="file"
            accept=".png,.tif,.tiff,.bmp,image/png,image/tiff,image/bmp"
            className="hidden"
            onChange={(e) => {
              validateAndEmit(e.target.files?.[0])
              e.target.value = ""
            }}
          />

          {/* Right Stack: 2x2 Colorful-Tinted Metric Tiles + Full-Width Dashed Dropzone */}
          <div className="flex flex-col justify-between gap-3 md:col-span-7">
            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col justify-center rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 dark:border-blue-500/30 dark:bg-blue-500/10">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">
                  Dimensi &amp; Resolusi
                </span>
                <span className="tabular-nums mt-1 text-lg font-bold tracking-tight text-[#0F172A]">
                  {cover.width > 0 && cover.height > 0
                    ? `${cover.width} × ${cover.height} px`
                    : "Dibaca backend"}
                </span>
              </div>
              <div className="flex flex-col justify-center rounded-xl border border-sky-200 bg-sky-50/80 p-3.5 dark:border-sky-500/30 dark:bg-sky-500/10">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  Entropi Citra (Cover)
                </span>
                <span className="tabular-nums mt-1 text-lg font-bold tracking-tight text-[#0284C7] dark:text-sky-300">
                  {coverEntropy !== null
                    ? `${coverEntropy.toFixed(4)} bit/px`
                    : "Belum diaudit"}
                </span>
              </div>
              <div className="flex flex-col justify-center rounded-xl border border-indigo-200 bg-indigo-50/80 p-3.5 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                  Kapasitas Sub-band LH+HL
                </span>
                <span className="tabular-nums mt-1 text-lg font-bold tracking-tight text-[#0F172A]">
                  {cover.width > 0 && cover.height > 0
                    ? formatBytes(capacityBytes)
                    : "Dihitung backend"}
                </span>
                <span className="tabular-nums mt-0.5 text-[10px] font-medium text-indigo-700/80 dark:text-indigo-300/80">
                  {cover.width > 0 && cover.height > 0
                    ? `${capacityBits.toLocaleString("id-ID")} bit (header 90 B)`
                    : "Preview browser tidak tersedia untuk TIFF"}
                </span>
              </div>
              <div className="flex flex-col justify-center rounded-xl border border-emerald-300 bg-[#ECFDF5] p-3.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#059669] dark:text-emerald-300">
                  Proteksi Sub-band LL
                </span>
                <span className="mt-1 flex items-center gap-1.5 text-lg font-bold tracking-tight text-[#059669] dark:text-emerald-300">
                  <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
                  100% Untouched
                </span>
                <span className="mt-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300/80">
                  Anatomi vital bebas distorsi
                </span>
              </div>
            </div>

            {/* Full-width Dashed Upload Dropzone below metric tiles */}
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
                validateAndEmit(e.dataTransfer.files[0])
              }}
              className={cn(
                "flex w-full items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0284C7]/20",
                isDragging
                  ? "border-[#0284C7] bg-sky-50"
                  : "border-slate-300 bg-[#F8FAFC] hover:border-[#0284C7] hover:bg-sky-50/70 dark:border-slate-700 dark:hover:border-sky-400"
              )}
            >
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0284C7] text-white shadow-sm">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-bold text-[#0F172A]">
                    Pilih File atau seret citra medis
                  </p>
                  <p className="text-[11px] text-[#475569]">
                    PNG lossless, TIFF, atau BMP (maks. 15 MB)
                  </p>
                </div>
              </div>
              <span className="hidden shrink-0 rounded-md border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300 sm:inline-flex">
                Browse
              </span>
            </button>
          </div>
        </div>
      </CardContent>

      {/* Zoom Preview Modal */}
      <Dialog open={zoomOpen} onOpenChange={setZoomOpen}>
        <DialogContent className="max-w-xl rounded-2xl border-slate-800 bg-[#020617] text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-white">
              <Maximize2 className="h-4 w-4 text-[#14B8A6]" aria-hidden="true" />
              Inspeksi Radiologi —{" "}
              <span className="font-mono text-[#5EEAD4]">{cover.name}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-300">
              Resolusi {cover.width} × {cover.height} px • Kapasitas LH+HL:{" "}
              {formatBytes(capacityBytes)}
            </DialogDescription>
          </DialogHeader>

          <div className="relative mx-auto aspect-square w-full max-w-[460px] overflow-hidden rounded-xl bg-[#020617] ring-1 ring-white/10">
            <img
              src={cover.url}
              alt={`Zoom citra medis ${cover.name}`}
              className={cn(
                "h-full w-full object-contain transition-all duration-300 ease-out",
                highContrast && "brightness-110 contrast-150"
              )}
            />
            {showDwtGrid && <DwtQuadrantOverlay />}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setHighContrast((prev) => !prev)}
              className={cn(
                "rounded-full border-white/15 text-xs",
                highContrast
                  ? "bg-[#0D9488] text-white hover:bg-[#0F766E]"
                  : "bg-slate-900 text-slate-200 hover:bg-slate-800"
              )}
            >
              <Contrast className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Kontras Tinggi
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowDwtGrid((prev) => !prev)}
              className={cn(
                "rounded-full border-white/15 text-xs",
                showDwtGrid
                  ? "bg-[#0D9488] text-white hover:bg-[#0F766E]"
                  : "bg-slate-900 text-slate-200 hover:bg-slate-800"
              )}
            >
              <Grid2x2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Overlay 2D-DWT
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

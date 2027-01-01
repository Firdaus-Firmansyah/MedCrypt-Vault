import { useRef, useState, type PointerEvent } from "react"
import { Layers, Lock, Move3d, Pause, Play, RotateCcw, ShieldCheck } from "lucide-react"
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "motion/react"

import { cn } from "@/lib/utils"

interface StegoLayerMeta {
  index: number
  id: string
  label: string
  subtitle: string
  metric: string
  description: string
  accentClass: string
}

const LAYERS: StegoLayerMeta[] = [
  {
    index: 0,
    id: "stego-png",
    label: "1. Stego-Image PNG",
    subtitle: "Citra rontgen lossless akhir",
    metric: "PSNR 62.2 dB · LL Untouched",
    description:
      "Tampak identik seperti foto rontgen asli bagi mata manusia maupun dokter radiologi; diekspor dalam PNG lossless agar bit aman.",
    accentClass: "border-emerald-400/55 bg-[#0A1922]/90",
  },
  {
    index: 1,
    id: "haar-dwt",
    label: "2. 2D Haar DWT (QIM)",
    subtitle: "Sub-band LH & HL · HH paritas",
    metric: "Δ = 4.0 · 10.328 / 131.072 bit",
    description:
      "Transformasi wavelet memisahkan energi utama (LL) dari tepi halus (LH/HL). Payload terenkripsi hanya dimodulasi di LH dan HL.",
    accentClass: "border-[#0BB8B8]/65 bg-[#081A24]/90",
  },
  {
    index: 2,
    id: "aes-mcvt",
    label: "3. AES-256-GCM + MCVT",
    subtitle: "Header 90 B & AAD 74 B",
    metric: "PBKDF2 600k× · Tag 16 B",
    description:
      "Ciphertext dibungkus frame biner MCVT dengan salt 16 B, nonce 12 B, tag autentikasi 128-bit, dan digest integritas SHA-256.",
    accentClass: "border-white/35 bg-[#0A1726]/90",
  },
  {
    index: 3,
    id: "ehr-lz77",
    label: "4. EHR Terkompresi",
    subtitle: "Pure LZ77 + Canonical Huffman",
    metric: "1.693 B → 1.201 B (−29.1%)",
    description:
      "Rekam medis pasien JSON diperkecil secara lossless sebelum dienkripsi agar hemat kapasitas sub-band dan pulih dengan BER 0.00%.",
    accentClass: "border-white/25 bg-[#0D1A2B]/90",
  },
]

const DEFAULT_ROT_X = 54
const DEFAULT_ROT_Z = -28

export function ExplodedStego3D() {
  const prefersReduced = Boolean(useReducedMotion())
  const dragOriginRef = useRef<{ x: number; y: number; rx: number; rz: number } | null>(null)

  const [spread, setSpread] = useState(40)
  const [selectedLayer, setSelectedLayer] = useState(1)
  const [autoWobble, setAutoWobble] = useState(true)
  const [isDragging, setIsDragging] = useState(false)

  const rawRotX = useMotionValue(DEFAULT_ROT_X)
  const rawRotZ = useMotionValue(DEFAULT_ROT_Z)
  const springRotX = useSpring(rawRotX, { stiffness: 180, damping: 24 })
  const springRotZ = useSpring(rawRotZ, { stiffness: 180, damping: 24 })

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (prefersReduced) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setAutoWobble(false)
    setIsDragging(true)
    dragOriginRef.current = {
      x: e.clientX,
      y: e.clientY,
      rx: rawRotX.get(),
      rz: rawRotZ.get(),
    }
  }

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current
    if (!origin) return
    const dx = e.clientX - origin.x
    const dy = e.clientY - origin.y
    const nextZ = Math.max(-52, Math.min(52, origin.rz + dx * 0.28))
    const nextX = Math.max(24, Math.min(68, origin.rx - dy * 0.22))
    rawRotZ.set(nextZ)
    rawRotX.set(nextX)
  }

  const handlePointerUp = () => {
    dragOriginRef.current = null
    setIsDragging(false)
  }

  const handleReset = () => {
    rawRotX.set(DEFAULT_ROT_X)
    rawRotZ.set(DEFAULT_ROT_Z)
    setSpread(40)
    setSelectedLayer(1)
    setAutoWobble(true)
  }

  const activeMeta = LAYERS[selectedLayer]

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#060C14] text-white">
      {/* Top 3D Stage Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0A1520] px-4 py-3 text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[#0BB8B8]">
          <Move3d className="h-3.5 w-3.5" aria-hidden="true" />
          Drag untuk putar 3D · Klik layer
        </span>
        <div className="flex items-center gap-1.5">
          {!prefersReduced && (
            <button
              type="button"
              onClick={() => setAutoWobble((p) => !p)}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 text-[10px] font-semibold text-white/85 transition-colors hover:border-[#0BB8B8]/60"
            >
              {autoWobble ? (
                <>
                  <Pause className="h-3 w-3 text-[#0BB8B8]" aria-hidden="true" />
                  Idle
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 text-[#0BB8B8]" aria-hidden="true" />
                  Auto
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 text-[10px] font-semibold text-white/85 transition-colors hover:border-[#0BB8B8]/60"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      {/* Interactive CSS 3D Exploded Viewport */}
      <div
        data-lenis-prevent
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ perspective: 1100, touchAction: "none" }}
        className={cn(
          "relative flex h-[340px] w-full items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_65%_55%_at_50%_50%,rgba(11,184,184,0.12),transparent_72%)] sm:h-[380px]",
          isDragging ? "cursor-grabbing" : "cursor-grab"
        )}
      >
        <motion.div
          style={{
            transformStyle: "preserve-3d",
            rotateX: springRotX,
            rotateZ: springRotZ,
          }}
          animate={
            autoWobble && !isDragging && !prefersReduced
              ? { y: [-6, 6, -6] }
              : { y: 0 }
          }
          transition={
            autoWobble && !isDragging && !prefersReduced
              ? { duration: 5.2, repeat: Infinity, ease: "easeInOut" }
              : { duration: 0.25 }
          }
          className="relative h-[155px] w-[225px] select-none sm:h-[175px] sm:w-[270px]"
        >
          {LAYERS.map((layer) => {
            const zBase = (1.5 - layer.index) * spread
            const isSelected = selectedLayer === layer.index
            const zOffset = zBase + (isSelected ? 10 : 0)

            return (
              <button
                key={layer.id}
                type="button"
                aria-pressed={isSelected}
                onClick={(e) => {
                  e.stopPropagation()
                  setSelectedLayer(layer.index)
                }}
                style={{
                  transform: `translateZ(${zOffset}px)`,
                  transformStyle: "preserve-3d",
                }}
                className={cn(
                  "absolute inset-0 flex flex-col justify-between rounded-xl border p-3 text-left transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8] sm:p-3.5",
                  layer.accentClass,
                  isSelected
                    ? "opacity-100 ring-2 ring-[#0BB8B8] shadow-[0_18px_40px_rgba(11,184,184,0.28)]"
                    : "opacity-80 hover:opacity-95 shadow-[0_12px_28px_rgba(0,0,0,0.45)]"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block truncate font-mono text-[10px] font-bold text-white">
                      {layer.label}
                    </span>
                    <span className="block truncate text-[9px] text-white/65">
                      {layer.subtitle}
                    </span>
                  </div>
                  {layer.index === 0 && (
                    <ShieldCheck
                      className="h-3.5 w-3.5 shrink-0 text-emerald-300"
                      aria-hidden="true"
                    />
                  )}
                  {layer.index === 1 && (
                    <Layers
                      className="h-3.5 w-3.5 shrink-0 text-[#0BB8B8]"
                      aria-hidden="true"
                    />
                  )}
                  {layer.index === 2 && (
                    <Lock
                      className="h-3.5 w-3.5 shrink-0 text-white/85"
                      aria-hidden="true"
                    />
                  )}
                </div>

                {/* Micro visual cue unique to each 3D layer */}
                {layer.index === 0 && (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-400/25 bg-[#060C14]/80 p-1.5">
                    <img
                      src="/images/card-xray-lab.webp"
                      alt=""
                      width={900}
                      height={600}
                      loading="lazy"
                      decoding="async"
                      className="h-9 w-12 rounded object-cover"
                    />
                    <span className="font-mono text-[9px] leading-tight text-emerald-200">
                      LL 100% Utuh
                      <br />
                      PSNR 62.2 dB
                    </span>
                  </div>
                )}

                {layer.index === 1 && (
                  <div className="grid grid-cols-2 gap-1 font-mono text-[9px] font-bold">
                    <span className="rounded bg-emerald-500/20 px-1.5 py-1 text-center text-emerald-300">
                      LL (Safe)
                    </span>
                    <span className="rounded bg-[#0BB8B8]/25 px-1.5 py-1 text-center text-[#0BB8B8]">
                      HL (QIM)
                    </span>
                    <span className="rounded bg-[#0BB8B8]/25 px-1.5 py-1 text-center text-[#0BB8B8]">
                      LH (QIM)
                    </span>
                    <span className="rounded bg-white/10 px-1.5 py-1 text-center text-white/75">
                      HH (mod-4)
                    </span>
                  </div>
                )}

                {layer.index === 2 && (
                  <div className="flex gap-1 font-mono text-[8px]">
                    <span className="rounded bg-[#0BB8B8]/25 px-1.5 py-1 text-[#0BB8B8]">
                      MCVT 4B
                    </span>
                    <span className="rounded bg-white/10 px-1.5 py-1 text-white/80">
                      AAD 74B
                    </span>
                    <span className="rounded bg-rose-500/25 px-1.5 py-1 text-rose-200">
                      Tag 16B
                    </span>
                  </div>
                )}

                {layer.index === 3 && (
                  <div className="space-y-1 font-mono text-[9px]">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div className="h-full w-[71%] rounded-full bg-[#0BB8B8]" />
                    </div>
                    <span className="block text-white/75">{layer.metric}</span>
                  </div>
                )}

                {layer.index < 3 && (
                  <span className="font-mono text-[9px] text-[#0BB8B8]/90">
                    {layer.metric}
                  </span>
                )}
              </button>
            )
          })}
        </motion.div>
      </div>

      {/* Bottom Spread Slider + Layer Selector + Active Technical Readout */}
      <div className="space-y-3 border-t border-white/10 bg-[#0A1520] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {LAYERS.map((layer) => {
              const active = selectedLayer === layer.index
              return (
                <button
                  key={layer.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedLayer(layer.index)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold transition-colors",
                    active
                      ? "border-[#0BB8B8] bg-[#0BB8B8] text-[#060C14]"
                      : "border-white/15 bg-white/[0.04] text-white/70 hover:border-white/30 hover:text-white"
                  )}
                >
                  L{layer.index + 1}
                </button>
              )
            })}
          </div>

          <label className="flex items-center gap-2.5 font-mono text-[10px] text-white/70">
            <span className="shrink-0">Jarak Layer</span>
            <input
              type="range"
              min={18}
              max={58}
              value={spread}
              onChange={(e) => setSpread(Number(e.target.value))}
              aria-label="Jarak pemisahan layer 3D"
              className="h-1.5 w-24 cursor-pointer accent-[#0BB8B8]"
            />
            <span className="w-8 tabular-nums text-right text-[#0BB8B8]">
              {spread}px
            </span>
          </label>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#060C14] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-white">{activeMeta.label}</span>
            <span className="font-mono text-[10px] text-[#0BB8B8]">
              {activeMeta.metric}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-white/65">
            {activeMeta.description}
          </p>
        </div>
      </div>
    </div>
  )
}

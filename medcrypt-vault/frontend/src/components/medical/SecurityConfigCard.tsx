import { useState } from "react"
import {
  Check,
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
  Sliders,
  Zap,
} from "lucide-react"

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
import { evaluatePassphraseStrength, formatBytes } from "@/lib/securityUtils"
import { cn } from "@/lib/utils"

interface SecurityConfigCardProps {
  passphrase: string
  onPassphraseChange: (val: string) => void
  deltaStep: number[]
  onDeltaStepChange: (val: number[]) => void
  isProcessing: boolean
  progressVal: number
  progressStepName: string
  onExecute: () => void
  capacityExceeded: boolean
  coverWidth: number
  payloadBytes: number
}

const PIPELINE_STEPS = [
  { id: 1, label: "LZ77+Huffman", activeAt: 1, doneAt: 35 },
  { id: 2, label: "AES-256-GCM", activeAt: 35, doneAt: 65 },
  { id: 3, label: "2D-DWT Embed", activeAt: 65, doneAt: 90 },
  { id: 4, label: "MCVT Verify", activeAt: 90, doneAt: 100 },
]

export function SecurityConfigCard({
  passphrase,
  onPassphraseChange,
  deltaStep,
  onDeltaStepChange,
  isProcessing,
  progressVal,
  progressStepName,
  onExecute,
  capacityExceeded,
  coverWidth,
  payloadBytes,
}: SecurityConfigCardProps) {
  const [showPass, setShowPass] = useState(false)
  const strength = evaluatePassphraseStrength(passphrase)

  const deltaLabel =
    deltaStep[0] <= 3
      ? "PSNR Tinggi (>45 dB)"
      : deltaStep[0] === 4
        ? "Optimal Klinis"
        : "Tangguh"

  return (
    <Card className="clinical-card border-t-[3px] border-t-[#4F46E5]">
      <CardHeader className="p-6 pb-4">
        <CardTitle className="flex items-center gap-2.5 text-base font-bold tracking-[-0.02em] text-[#0F172A]">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#4F46E5] text-white shadow-sm shadow-indigo-600/25">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>3. Kunci Otorisasi &amp; Kuantisasi</span>
        </CardTitle>
        <CardDescription className="text-xs text-[#475569]">
          Derivasi kunci PBKDF2-HMAC-SHA256 (600.000 iterasi) &amp; enkripsi
          AES-256-GCM.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4 p-6 pt-0 text-xs">
        {/* Passphrase + Emerald Entropy Strength Bar */}
        <div className="space-y-1.5">
          <Label htmlFor="pass" className="font-semibold text-[#334155]">
            Passphrase Rahasia Dokter
          </Label>
          <div className="relative">
            <Input
              id="pass"
              type={showPass ? "text" : "password"}
              value={passphrase}
              onChange={(e) => onPassphraseChange(e.target.value)}
              placeholder="Minimal 8 karakter (disarankan 12+ campuran)..."
              autoComplete="new-password"
              className="h-11 rounded-xl border-[#CBD5E1] bg-[#F8FAFC] pr-11 font-mono text-xs text-[#0F172A] placeholder:text-slate-400 transition-shadow duration-200 focus-visible:border-[#4F46E5] focus-visible:ring-4 focus-visible:ring-[#4F46E5]/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => setShowPass((prev) => !prev)}
              aria-label={showPass ? "Sembunyikan passphrase" : "Tampilkan passphrase"}
              aria-pressed={showPass}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#334155] transition-colors duration-200 hover:bg-indigo-50 hover:text-[#4F46E5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
            >
              {showPass ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="space-y-1 pt-0.5">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-300 ease-out",
                  strength.entropyBits >= 96 ? "bg-[#059669]" : strength.barClass
                )}
                style={{ width: `${strength.score}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-[#475569]">Estimasi Entropi:</span>
              <span
                className={cn(
                  "tabular-nums font-bold",
                  strength.entropyBits >= 96
                    ? "text-[#059669]"
                    : strength.colorClass
                )}
              >
                {strength.label} ({strength.entropyBits} bit)
              </span>
            </div>
          </div>
        </div>

        {/* Vivid Indigo DWT Quantization Step Slider */}
        <div className="space-y-2 border-t border-[#E2E8F0] pt-3.5 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <Label
              htmlFor="delta-slider"
              className="flex items-center gap-1.5 font-semibold text-[#334155]"
            >
              <Sliders className="h-3.5 w-3.5 text-[#4F46E5]" aria-hidden="true" />
              Langkah Kuantisasi DWT (Δ)
            </Label>
            <span className="tabular-nums rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 font-mono text-xs font-bold text-[#4F46E5] dark:border-indigo-500/30 dark:bg-indigo-500/20 dark:text-indigo-300">
              Δ = {deltaStep[0]}
            </span>
          </div>
          <Slider
            id="delta-slider"
            value={deltaStep}
            onValueChange={onDeltaStepChange}
            min={2}
            max={6}
            step={1}
            trackClassName="bg-indigo-100 dark:bg-slate-800"
            rangeClassName="bg-gradient-to-r from-[#4F46E5] to-[#6366F1]"
            thumbClassName="border-[#4F46E5] focus-visible:ring-[#4F46E5]/25"
            aria-label="Langkah kuantisasi DWT Delta"
          />
          <div className="flex items-center justify-between text-[11px] font-medium text-[#475569]">
            <span>Δ=2 Halus</span>
            <span className="font-bold text-[#4F46E5]">{deltaLabel}</span>
            <span>Δ=6 Tangguh</span>
          </div>
        </div>

        {/* Compact Pre-flight Checklist Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-[11px] font-medium text-[#334155]">
          <span className="tabular-nums">
            Cover: <strong className="text-[#0F172A]">{coverWidth}px</strong>
          </span>
          <span className="text-slate-300" aria-hidden="true">
            •
          </span>
          <span className="tabular-nums">
            Payload:{" "}
            <strong className="text-[#0F172A]">
              {formatBytes(payloadBytes)}
            </strong>
          </span>
          <span className="text-slate-300" aria-hidden="true">
            •
          </span>
          <span className="tabular-nums">
            Δ=<strong className="text-[#4F46E5]">{deltaStep[0]}</strong>
          </span>
        </div>

        {/* Vibrant Teal-to-Sky Gradient Primary CTA Button */}
        <div>
          <Button
            type="button"
            onClick={onExecute}
            disabled={isProcessing || passphrase.length < 8 || capacityExceeded}
            className="h-12 w-full rounded-xl bg-gradient-to-r from-[#0F766E] via-[#0D9488] to-[#0284C7] text-sm font-bold text-white shadow-lg shadow-teal-600/30 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:brightness-105 hover:shadow-xl hover:shadow-teal-600/35 active:translate-y-0 disabled:translate-y-0 disabled:bg-slate-200 disabled:bg-none disabled:text-slate-500 disabled:shadow-none"
          >
            {isProcessing ? (
              <span className="flex items-center gap-2">
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                Memproses Pipeline di Backend...
              </span>
            ) : (
              <span className="flex items-center gap-2">
                <Zap className="h-4 w-4" aria-hidden="true" />
                Jalankan Pipeline MedCrypt-Vault
              </span>
            )}
          </Button>
          {passphrase.length > 0 && passphrase.length < 8 && (
            <p className="mt-2 text-center text-[11px] font-medium text-amber-600">
              Passphrase minimal 8 karakter (validasi backend).
            </p>
          )}
          {capacityExceeded && (
            <p className="mt-2 text-center text-[11px] font-medium text-rose-600">
              Ukuran payload terbingkai melebihi kapasitas sub-band LH+HL.
            </p>
          )}
        </div>

        {/* Animated 4-Step Pipeline Stepper */}
        {(isProcessing || progressVal > 0) && (
          <div
            className="space-y-3 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 transition-all duration-200 ease-out"
            role="status"
            aria-live="polite"
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="truncate font-semibold text-[#0F172A]">
                {progressStepName}
              </span>
              <span className="tabular-nums shrink-0 font-mono font-bold text-[#0F766E]">
                {progressVal}%
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {PIPELINE_STEPS.map((step) => {
                const isDone = progressVal >= step.doneAt
                const isActive =
                  !isDone && isProcessing && progressVal >= step.activeAt
                return (
                  <div
                    key={step.id}
                    className="flex flex-col items-center gap-1.5 text-center"
                  >
                    <div
                      className={cn(
                        "flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold transition-all duration-300 ease-out",
                        isDone &&
                          "bg-[#059669] text-white shadow-sm shadow-emerald-600/30",
                        isActive &&
                          "bg-[#4F46E5] text-white ring-4 ring-indigo-500/20",
                        !isDone &&
                          !isActive &&
                          "bg-white text-slate-500 ring-1 ring-slate-300 dark:bg-slate-800 dark:ring-slate-700"
                      )}
                    >
                      {isDone ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        step.id
                      )}
                    </div>
                    <span
                      className={cn(
                        "text-[10px] font-semibold leading-tight transition-colors duration-200",
                        isDone && "text-[#059669] dark:text-emerald-300",
                        isActive && "text-[#4F46E5] dark:text-indigo-300",
                        !isDone && !isActive && "text-[#475569]"
                      )}
                    >
                      {step.label}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

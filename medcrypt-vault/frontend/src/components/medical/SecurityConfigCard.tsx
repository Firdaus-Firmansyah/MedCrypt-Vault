import { useState } from "react"
import {
  Check,
  Eye,
  EyeOff,
  Lock,
  Play,
  RefreshCw,
  Sliders,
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
    <Card className="clinical-card">
      <CardHeader className="p-5 pb-3 sm:p-6 sm:pb-4">
        <CardTitle className="flex items-center gap-2 text-sm font-bold tracking-[-0.01em] text-[#0A1520] sm:text-base dark:text-slate-100">
          <span className="font-mono text-xs font-semibold text-[#066E6E] dark:text-[#0BB8B8]">
            03
          </span>
          <Lock
            className="h-4 w-4 shrink-0 text-[#5B6D82] dark:text-slate-400"
            aria-hidden="true"
          />
          <span>Kunci Otorisasi &amp; Kuantisasi</span>
        </CardTitle>
        <CardDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
          Derivasi kunci PBKDF2-HMAC-SHA256 (600.000 iterasi) &amp; enkripsi
          AES-256-GCM.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4 p-5 pt-0 text-xs sm:p-6 sm:pt-0">
        {/* Passphrase + Entropy Strength Bar */}
        <div className="space-y-1.5">
          <Label
            htmlFor="pass"
            className="font-semibold text-slate-700 dark:text-slate-300"
          >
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
              className="h-11 rounded-lg border-[#DDE4EE] bg-[#EEF2F7]/65 pr-11 font-mono text-xs text-[#0A1520] placeholder:text-slate-400 focus-visible:border-[#0BB8B8] focus-visible:ring-2 focus-visible:ring-[#0BB8B8]/20 dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-100 dark:placeholder:text-[#5B6D82] dark:focus-visible:border-[#0BB8B8]"
            />
            <button
              type="button"
              onClick={() => setShowPass((prev) => !prev)}
              aria-label={
                showPass ? "Sembunyikan passphrase" : "Tampilkan passphrase"
              }
              aria-pressed={showPass}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[#5B6D82] transition-colors hover:bg-slate-200/70 hover:text-[#0A1520] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8] dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              {showPass ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="space-y-1 pt-0.5">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-300 ease-out",
                  strength.entropyBits >= 96
                    ? "bg-emerald-600 dark:bg-emerald-400"
                    : strength.barClass
                )}
                style={{ width: `${strength.score}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-[#5B6D82] dark:text-slate-400">
                Estimasi Entropi:
              </span>
              <span
                className={cn(
                  "tabular-nums font-mono font-semibold",
                  strength.entropyBits >= 96
                    ? "text-emerald-700 dark:text-emerald-400"
                    : strength.colorClass
                )}
              >
                {strength.label} ({strength.entropyBits} bit)
              </span>
            </div>
          </div>
        </div>

        {/* Clinical Teal DWT Quantization Slider */}
        <div className="space-y-2 border-t border-[#DDE4EE] pt-3.5 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <Label
              htmlFor="delta-slider"
              className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300"
            >
              <Sliders
                className="h-3.5 w-3.5 text-[#066E6E] dark:text-[#0BB8B8]"
                aria-hidden="true"
              />
              Langkah Kuantisasi DWT (Δ)
            </Label>
            <span className="tabular-nums rounded-md border border-[#DDE4EE] bg-[#EEF2F7]/65 px-2 py-0.5 font-mono text-xs font-semibold text-[#066E6E] dark:border-slate-700 dark:bg-[#0A1520] dark:text-[#0BB8B8]">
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
            trackClassName="bg-slate-200 dark:bg-slate-800"
            rangeClassName="bg-[#0BB8B8] dark:bg-[#0BB8B8]"
            thumbClassName="border-[#066E6E] focus-visible:ring-[#0BB8B8]/25 dark:border-[#0BB8B8]"
            aria-label="Langkah kuantisasi DWT Delta"
          />
          <div className="flex items-center justify-between text-[11px] text-[#5B6D82] dark:text-slate-400">
            <span>Δ=2 Halus</span>
            <span className="font-semibold text-[#066E6E] dark:text-[#0BB8B8]">
              {deltaLabel}
            </span>
            <span>Δ=6 Tangguh</span>
          </div>
        </div>

        {/* Pre-flight Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 px-3 py-2 font-mono text-[11px] text-[#5B6D82] dark:border-slate-800 dark:bg-[#0A1520] dark:text-slate-300">
          <span className="tabular-nums">
            Cover: <strong className="text-[#0A1520] dark:text-white">{coverWidth > 0 ? `${coverWidth}px` : "Auto"}</strong>
          </span>
          <span className="text-slate-300 dark:text-[#5B6D82]" aria-hidden="true">
            ·
          </span>
          <span className="tabular-nums">
            Payload:{" "}
            <strong className="text-[#0A1520] dark:text-white">
              {formatBytes(payloadBytes)}
            </strong>
          </span>
          <span className="text-slate-300 dark:text-[#5B6D82]" aria-hidden="true">
            ·
          </span>
          <span className="tabular-nums">
            Δ=
            <strong className="text-[#066E6E] dark:text-[#0BB8B8]">
              {deltaStep[0]}
            </strong>
          </span>
        </div>

        {/* Decisive Solid Clinical Teal Primary CTA */}
        <div>
          <Button
            type="button"
            onClick={onExecute}
            disabled={isProcessing || passphrase.length < 8 || capacityExceeded}
            className="h-11 w-full rounded-full bg-[#066E6E] text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#066B6B] disabled:bg-slate-200 disabled:text-[#5B6D82] disabled:shadow-none dark:bg-[#0BB8B8] dark:text-slate-950 dark:hover:bg-[#0BB8B8] dark:hover:text-white dark:disabled:bg-slate-800 dark:disabled:text-[#5B6D82]"
          >
            {isProcessing ? (
              <span className="flex items-center gap-2">
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                Memproses Pipeline...
              </span>
            ) : (
              <span className="flex items-center gap-2">
                <Play className="h-4 w-4" aria-hidden="true" />
                Jalankan Pipeline MedCrypt-Vault
              </span>
            )}
          </Button>
          {passphrase.length > 0 && passphrase.length < 8 && (
            <p className="mt-2 text-center text-[11px] font-medium text-amber-700 dark:text-amber-300">
              Passphrase minimal 8 karakter (validasi backend).
            </p>
          )}
          {capacityExceeded && (
            <p className="mt-2 text-center text-[11px] font-medium text-rose-700 dark:text-rose-300">
              Ukuran payload terbingkai melebihi kapasitas sub-band LH+HL.
            </p>
          )}
        </div>

        {/* 4-Step Execution Stepper */}
        {(isProcessing || progressVal > 0) && (
          <div
            className="space-y-3 rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 p-3.5 dark:border-slate-800 dark:bg-[#0A1520]"
            role="status"
            aria-live="polite"
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="truncate font-semibold text-[#0A1520] dark:text-slate-100">
                {progressStepName}
              </span>
              <span className="tabular-nums shrink-0 font-mono font-semibold text-[#066E6E] dark:text-[#0BB8B8]">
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
                        "flex h-7 w-7 items-center justify-center rounded-full font-mono text-[11px] font-semibold transition-colors",
                        isDone &&
                          "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950",
                        isActive &&
                          "bg-[#088080] text-white ring-2 ring-[#0BB8B8]/30 dark:bg-[#0BB8B8] dark:text-[#060C14]",
                        !isDone &&
                          !isActive &&
                          "border border-slate-300 bg-white text-[#5B6D82] dark:border-slate-700 dark:bg-[#0D1826] dark:text-slate-400"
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
                        "text-[10px] font-medium leading-tight",
                        isDone && "text-emerald-700 dark:text-emerald-300",
                        isActive && "text-[#066E6E] dark:text-[#0BB8B8]",
                        !isDone &&
                          !isActive &&
                          "text-[#5B6D82] dark:text-slate-400"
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

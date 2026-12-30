import { useRef, useState } from "react"
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileImage,
  RefreshCw,
  ShieldAlert,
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
import { downloadJsonFile } from "@/lib/securityUtils"
import { cn } from "@/lib/utils"
import type { PatientEhrForm } from "./PatientFormCard"

interface ExtractRestoreTabProps {
  expectedPassphrase: string
  patientForm: PatientEhrForm
  stegoFileName: string
  stegoPreviewUrl: string
  onSelectStegoFile: (file: File) => void
}

export function ExtractRestoreTab({
  expectedPassphrase,
  patientForm,
  stegoFileName,
  stegoPreviewUrl,
  onSelectStegoFile,
}: ExtractRestoreTabProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [extractPassphrase, setExtractPassphrase] = useState(expectedPassphrase)
  const [showPass, setShowPass] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [isExtracting, setIsExtracting] = useState(false)
  const [extractStatus, setExtractStatus] = useState<
    "idle" | "success" | "failed"
  >("idle")

  const handleFilePick = (file: File | undefined) => {
    if (!file) return
    if (file.type !== "image/png") {
      toast.error("Citra stego harus berformat PNG lossless.")
      return
    }
    onSelectStegoFile(file)
    setExtractStatus("idle")
    toast.info(`Citra stego dimuat: ${file.name}`)
  }

  const handleExtract = () => {
    if (!extractPassphrase.trim()) {
      toast.error("Masukkan passphrase rahasia dokter terlebih dahulu.")
      return
    }
    setIsExtracting(true)
    setExtractStatus("idle")

    window.setTimeout(() => {
      setIsExtracting(false)
      if (extractPassphrase === expectedPassphrase) {
        setExtractStatus("success")
        toast.success("Autentikasi sukses • Tag AES-GCM & SHA-256 terverifikasi.")
      } else {
        setExtractStatus("failed")
        toast.error("Autentikasi gagal • Passphrase salah atau data termodifikasi.")
      }
    }, 650)
  }

  const handleDownloadJson = () => {
    downloadJsonFile("resume_medis_terpulihkan.json", {
      verified_by: "MedCrypt-Vault (Mode Preview UI)",
      integrity: {
        cipher: "AES-256-GCM",
        kdf: "PBKDF2-HMAC-SHA256 (600,000 iterations)",
        header: "MCVT 90-byte",
        ber_target: "0.00%",
      },
      patient: patientForm,
      exported_at: new Date().toISOString(),
    })
    toast.success("Resume medis JSON berhasil diunduh.")
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Card className="clinical-card">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2.5 text-base font-bold text-[#1E293B]">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#12A89D]">
                <Unlock className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>
                Ekstraksi &amp; Pemulihan{" "}
                <span className="text-[#12A89D]">Rekam Medis</span>
              </span>
            </CardTitle>
            <Badge
              variant="outline"
              className="border-amber-200 bg-amber-50 px-3 py-0.5 text-[10px] font-semibold text-amber-700"
            >
              Simulasi UI • Menunggu API Fase 4–6
            </Badge>
          </div>
          <CardDescription className="text-xs text-[#64748B]">
            Alur ekstraksi: Baca bit sub-band LH/HL → Validasi header 90-byte{" "}
            <code className="font-mono font-semibold text-[#0E7A72]">MCVT</code>{" "}
            → Verifikasi tag AES-256-GCM → Dekompresi Huffman + LZ77 → Cocokkan
            SHA-256.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5 text-xs">
          {/* Drag-and-drop Stego Image Zone */}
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
              "flex w-full flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed p-5 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12A89D] sm:flex-row sm:text-left",
              isDragging
                ? "border-[#12A89D] bg-[#E0F5F4]/60"
                : "border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#12A89D] hover:bg-[#F6FBFB]"
            )}
          >
            {/* Dark clinical viewer box for X-Ray diagnostic contrast */}
            <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-[#0F172A] bg-[#0F172A] p-1">
              <img
                src={stegoPreviewUrl}
                alt={`Pratinjau citra stego ${stegoFileName}`}
                className="h-full w-full rounded-lg object-cover"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <FileImage className="h-4 w-4 text-[#12A89D]" aria-hidden="true" />
                <span className="truncate font-mono text-sm font-bold text-[#1E293B]">
                  {stegoFileName}
                </span>
              </div>
              <p className="text-[#64748B]">
                Seret berkas stego PNG ke sini atau klik untuk mengganti berkas.
              </p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E0F5F4] px-3 py-1 text-[11px] font-semibold text-[#0E7A72]">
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

          {/* Passphrase input */}
          <div className="space-y-2">
            <Label htmlFor="ext-pass" className="font-semibold text-[#334155]">
              Passphrase Rahasia Dokter
            </Label>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Input
                  id="ext-pass"
                  type={showPass ? "text" : "password"}
                  value={extractPassphrase}
                  onChange={(e) => setExtractPassphrase(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleExtract()
                  }}
                  placeholder="Ketik passphrase dokter..."
                  className="border-[#E2E8F0] bg-[#F8FAFC] pr-10 font-mono text-xs text-[#1E293B] placeholder:text-[#94A3B8] focus-visible:border-[#12A89D] focus-visible:ring-2 focus-visible:ring-[#12A89D]/25"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((prev) => !prev)}
                  aria-label={
                    showPass ? "Sembunyikan passphrase" : "Tampilkan passphrase"
                  }
                  aria-pressed={showPass}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#64748B] hover:bg-[#E0F5F4] hover:text-[#0E7A72] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12A89D]"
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
                onClick={handleExtract}
                disabled={isExtracting || !extractPassphrase.trim()}
                className="shrink-0 rounded-xl bg-[#12A89D] px-4 text-xs font-bold text-white shadow-[0_6px_16px_rgba(18,168,157,0.28)] hover:bg-[#0F8F86] disabled:bg-[#CBD5E1] disabled:text-[#64748B]"
              >
                {isExtracting ? (
                  <RefreshCw
                    className="mr-1.5 h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Unlock className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                )}
                Bongkar &amp; Verifikasi
              </Button>
            </div>
            <p className="text-[11px] text-[#64748B]">
              Tips uji negatif: ubah 1 karakter pada passphrase untuk melihat
              penolakan fail-closed ala AES-GCM.
            </p>
          </div>

          {/* Empty state guidance */}
          {extractStatus === "idle" && !isExtracting && (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-[11px] text-[#64748B]">
              Belum ada proses ekstraksi aktif. Klik{" "}
              <strong className="text-[#1E293B]">Bongkar &amp; Verifikasi</strong>{" "}
              untuk memvalidasi autentikasi frame.
            </div>
          )}

          {/* Success State */}
          {extractStatus === "success" && (
            <div
              role="status"
              aria-live="polite"
              className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 pb-2">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  Autentikasi Sukses • Integritas Terverifikasi
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge variant="success" className="text-[10px]">
                    GCM Tag Valid
                  </Badge>
                  <Badge variant="success" className="text-[10px]">
                    SHA-256 Match
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 text-[11px] sm:grid-cols-2">
                <div>
                  <span className="block text-emerald-700/80">NIK Pasien:</span>
                  <span className="tabular-nums font-mono font-semibold text-[#1E293B]">
                    {patientForm.nik}
                  </span>
                </div>
                <div>
                  <span className="block text-emerald-700/80">Nama Pasien:</span>
                  <span className="font-bold text-[#1E293B]">
                    {patientForm.name}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="block text-emerald-700/80">
                    Dokter Pemeriksa:
                  </span>
                  <span className="font-medium text-[#1E293B]">
                    {patientForm.doctor}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="block text-emerald-700/80">Diagnosa ICD-10:</span>
                  <span className="font-semibold text-[#0E7A72]">
                    {patientForm.diagnosis}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="block text-emerald-700/80">
                    Resep Obat &amp; Terapi:
                  </span>
                  <span className="text-[#1E293B]">
                    {patientForm.prescriptions}
                  </span>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadJson}
                  className="rounded-lg border-emerald-300 bg-white text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Unduh Resume Medis (JSON)
                </Button>
              </div>
            </div>
          )}

          {/* Failure State */}
          {extractStatus === "failed" && (
            <div
              role="alert"
              className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-rose-700">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                Autentikasi Gagal — Data Tetap Terkunci
              </div>
              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-rose-700/90">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600"
                  aria-hidden="true"
                />
                <span>
                  Passphrase tidak cocok atau frame biner mengalami modifikasi.
                  Sesuai kebijakan fail-closed Fase 3, sistem tidak menampilkan
                  potongan plaintext maupun detail kegagalan internal.
                </span>
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

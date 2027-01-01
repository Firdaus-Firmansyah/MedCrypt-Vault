import { useRef } from "react"
import { Database, FileJson, RotateCcw } from "lucide-react"
import { toast } from "sonner"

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
import { formatBytes } from "@/lib/securityUtils"

export interface PatientEhrForm {
  nik: string
  name: string
  doctor: string
  diagnosis: string
  prescriptions: string
}

interface PatientFormCardProps {
  form: PatientEhrForm
  onChange: (next: PatientEhrForm) => void
  onResetSample: () => void
  rawByteSize: number
  capacityBytes: number
}

export function PatientFormCard({
  form,
  onChange,
  onResetSample,
  rawByteSize,
  capacityBytes,
}: PatientFormCardProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const isOverRawNote = rawByteSize + 90 > capacityBytes

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as Record<string, unknown>

      const identity = (parsed.patient_identity ?? {}) as Record<string, unknown>
      const clinical = (parsed.clinical_records ?? {}) as Record<string, unknown>
      const primaryDiag = (clinical.primary_diagnosis ?? {}) as Record<string, unknown>

      const next: PatientEhrForm = {
        nik: String(identity.nik ?? parsed.nik ?? form.nik),
        name: String(identity.full_name ?? parsed.name ?? form.name),
        doctor: String(
          clinical.attending_physician ?? parsed.doctor ?? form.doctor
        ),
        diagnosis: String(
          primaryDiag.icd10_code
            ? `${primaryDiag.icd10_code} - ${primaryDiag.description ?? ""}`
            : parsed.diagnosis ?? form.diagnosis
        ),
        prescriptions: Array.isArray(clinical.medications)
          ? (clinical.medications as Array<Record<string, unknown>>)
              .map((m) => `${m.name ?? ""} ${m.dosage ?? ""}`.trim())
              .join(", ")
          : String(parsed.prescriptions ?? form.prescriptions),
      }
      onChange(next)
      toast.success(`Berhasil memuat data EHR dari ${file.name}`)
    } catch {
      toast.error("Berkas JSON tidak valid. Pastikan format sesuai skema EHR.")
    }
  }

  const inputClasses =
    "rounded-lg border-[#DDE4EE] bg-[#EEF2F7]/65 text-xs text-[#0A1520] placeholder:text-slate-400 focus-visible:border-[#0BB8B8] focus-visible:ring-2 focus-visible:ring-[#0BB8B8]/20 dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-100 dark:placeholder:text-[#5B6D82] dark:focus-visible:border-[#0BB8B8]"

  return (
    <Card className="clinical-card">
      <CardHeader className="p-5 pb-3 sm:p-6 sm:pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm font-bold tracking-[-0.01em] text-[#0A1520] sm:text-base dark:text-slate-100">
            <span className="font-mono text-xs font-semibold text-[#066E6E] dark:text-[#0BB8B8]">
              02
            </span>
            <Database
              className="h-4 w-4 shrink-0 text-[#5B6D82] dark:text-slate-400"
              aria-hidden="true"
            />
            <span>Formulir Rekam Medis (EHR Payload)</span>
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={
                isOverRawNote
                  ? "inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2.5 py-0.5 tabular-nums font-mono text-[10px] font-semibold text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-300"
                  : "inline-flex items-center rounded-md border border-[#DDE4EE] bg-[#EEF2F7]/65 px-2.5 py-0.5 tabular-nums font-mono text-[10px] font-medium text-slate-700 dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-300"
              }
            >
              Payload: {formatBytes(rawByteSize)}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileRef.current?.click()}
              className="h-8 rounded-lg border-[#DDE4EE] bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-[#0BB8B8] hover:text-[#066E6E] dark:border-slate-700 dark:bg-[#0D1826] dark:text-slate-200 dark:hover:border-[#0BB8B8] dark:hover:text-[#0BB8B8]"
            >
              <FileJson
                className="mr-1.5 h-3.5 w-3.5 text-[#066E6E] dark:text-[#0BB8B8]"
                aria-hidden="true"
              />
              Impor JSON
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onResetSample}
              className="h-8 w-8 rounded-lg p-0 text-[#5B6D82] hover:bg-[#EEF2F7] hover:text-[#0A1520] dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Muat ulang data sampel pasien"
              title="Reset data sampel"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <CardDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
          Edit manual atau impor JSON rekam medis yang akan dikompresi (LZ77 +
          Huffman) dan dibingkai ke header MCVT 90-byte.
        </CardDescription>
      </CardHeader>

      <CardContent className="p-5 pt-0 sm:p-6 sm:pt-0">
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            void handleImportJson(e.target.files?.[0])
            e.target.value = ""
          }}
        />
        <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-2">
          <div className="space-y-1.5">
            <Label
              htmlFor="nik"
              className="font-semibold text-slate-700 dark:text-slate-300"
            >
              NIK Pasien (16 Digit)
            </Label>
            <Input
              id="nik"
              value={form.nik}
              maxLength={16}
              inputMode="numeric"
              onChange={(e) => onChange({ ...form, nik: e.target.value })}
              placeholder="3175061904990003"
              className={`${inputClasses} tabular-nums font-mono`}
            />
          </div>
          <div className="space-y-1.5">
            <Label
              htmlFor="name"
              className="font-semibold text-slate-700 dark:text-slate-300"
            >
              Nama Lengkap Pasien
            </Label>
            <Input
              id="name"
              value={form.name}
              onChange={(e) => onChange({ ...form, name: e.target.value })}
              placeholder="Nama lengkap pasien"
              className={inputClasses}
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label
              htmlFor="doctor"
              className="font-semibold text-slate-700 dark:text-slate-300"
            >
              Dokter Radiologis Penanggung Jawab
            </Label>
            <Input
              id="doctor"
              value={form.doctor}
              onChange={(e) => onChange({ ...form, doctor: e.target.value })}
              placeholder="dr. Nama Dokter, Sp.Rad(K)"
              className={inputClasses}
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label
              htmlFor="diag"
              className="font-semibold text-slate-700 dark:text-slate-300"
            >
              Diagnosa Klinis (ICD-10)
            </Label>
            <Input
              id="diag"
              value={form.diagnosis}
              onChange={(e) => onChange({ ...form, diagnosis: e.target.value })}
              placeholder="Contoh: J18.9 - Pneumonia"
              className={inputClasses}
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label
              htmlFor="presc"
              className="font-semibold text-slate-700 dark:text-slate-300"
            >
              Tindakan Medis &amp; Resep Terapi
            </Label>
            <textarea
              id="presc"
              rows={3}
              value={form.prescriptions}
              onChange={(e) =>
                onChange({ ...form, prescriptions: e.target.value })
              }
              placeholder="Daftar obat, dosis, dan instruksi klinis..."
              className="w-full resize-y rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 px-3 py-2 text-xs text-[#0A1520] placeholder:text-slate-400 focus-visible:border-[#0BB8B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8]/20 dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-100 dark:placeholder:text-[#5B6D82] dark:focus-visible:border-[#0BB8B8]"
            />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

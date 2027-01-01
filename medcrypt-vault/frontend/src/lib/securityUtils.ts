/**
 * Pure client-side security and formatting helpers for the MedCrypt-Vault UI.
 * Note: Actual cryptographic operations (PBKDF2 600k + AES-256-GCM) execute
 * strictly on the Python backend (backend/core/security/).
 */

export interface PassphraseStrength {
  entropyBits: number
  score: number // 0 - 100
  label: "Kosong" | "Lemah" | "Sedang" | "Kuat" | "Sangat Kuat"
  colorClass: string
  barClass: string
  feedback: string
}

/**
 * Estimates passphrase entropy based on character pool diversity and length.
 */
export function evaluatePassphraseStrength(passphrase: string): PassphraseStrength {
  if (!passphrase) {
    return {
      entropyBits: 0,
      score: 0,
      label: "Kosong",
      colorClass: "text-rose-600",
      barClass: "bg-rose-500",
      feedback: "Passphrase wajib diisi sebelum enkripsi AES-256-GCM.",
    }
  }

  let poolSize = 0
  if (/[a-z]/.test(passphrase)) poolSize += 26
  if (/[A-Z]/.test(passphrase)) poolSize += 26
  if (/[0-9]/.test(passphrase)) poolSize += 10
  if (/[^a-zA-Z0-9]/.test(passphrase)) poolSize += 32

  const entropyBits = Math.round(passphrase.length * Math.log2(Math.max(poolSize, 1)))
  const score = Math.min(100, Math.round((entropyBits / 128) * 100))

  if (entropyBits < 40 || passphrase.length < 8) {
    return {
      entropyBits,
      score: Math.max(score, 15),
      label: "Lemah",
      colorClass: "text-rose-600",
      barClass: "bg-rose-500",
      feedback: "Gunakan minimal 12 karakter dengan huruf besar, angka, dan simbol.",
    }
  }
  if (entropyBits < 64) {
    return {
      entropyBits,
      score,
      label: "Sedang",
      colorClass: "text-amber-600",
      barClass: "bg-amber-500",
      feedback: "Tambahkan simbol atau panjang karakter untuk ketahanan brute-force lebih tinggi.",
    }
  }
  if (entropyBits < 96) {
    return {
      entropyBits,
      score,
      label: "Kuat",
      colorClass: "text-[#0E7A72]",
      barClass: "bg-[#12A89D]",
      feedback: "Memadai untuk derivasi kunci PBKDF2-HMAC-SHA256 (600.000 iterasi).",
    }
  }

  return {
    entropyBits,
    score: 100,
    label: "Sangat Kuat",
    colorClass: "text-[#12A89D]",
    barClass: "bg-[#12A89D]",
    feedback: "Standar optimal perlindungan data medis (UU PDP & HIPAA).",
  }
}

/**
 * Formats byte counts into compact human-readable strings.
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes.toLocaleString("id-ID")} B`
  return `${(bytes / 1024).toFixed(2)} KB`
}

/**
 * Calculates theoretical LH+HL 2D-DWT QIM embedding capacity (1 bit per coeff).
 * Sub-bands LH and HL each contain (W/2)*(H/2) coefficients -> total W*H/2 bits = W*H/16 bytes.
 */
export function calculateDwtCapacityBytes(width: number, height: number): number {
  return Math.floor((width * height) / 16)
}

/**
 * Triggers a browser download for a JSON object without relying on alert().
 */
export function downloadJsonFile(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * Triggers a browser download for a Blob without relying on alert().
 */
export function downloadBlobFile(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * Formats PSNR (dB) per backend contract where null means identical images (MSE = 0).
 */
export function formatPsnr(psnrDb: number | null | undefined): string {
  if (psnrDb === null) return "∞ (Identik)"
  if (psnrDb === undefined) return "-"
  return `${psnrDb.toFixed(2)} dB`
}

/**
 * Formats BER (%) per backend contract where null means BER was not measured.
 */
export function formatBer(berPercent: number | null | undefined): string {
  if (berPercent === null || berPercent === undefined) return "-"
  return `${berPercent.toFixed(2)}%`
}

/**
 * Triggers a browser download for an image URL (e.g. default sample or blob URL).
 */
export function downloadImageUrl(filename: string, imageUrl: string): void {
  const link = document.createElement("a")
  link.href = imageUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

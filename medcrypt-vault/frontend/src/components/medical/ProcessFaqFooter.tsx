import { useState } from "react"
import { ArrowRight, Check, ChevronDown, FlaskConical } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"

import { InteractiveProcessSection } from "@/components/medical/InteractiveProcessSection"
import { SplitWordHeading } from "@/components/motion/SplitWordHeading"
import { Button } from "@/components/ui/button"

const FAQ_ITEMS = [
  {
    q: "Mengapa rekam medis tidak dikirim sebagai PDF atau WhatsApp biasa?",
    a: "File teks atau PDF biasa mudah bocor jika tersadap atau salah kirim, sedangkan file terenkripsi mentah langsung menarik perhatian penyerang. Steganografi menyembunyikan payload terenkripsi di dalam citra medis yang wajar sehingga lebih aman dan tetap patuh pada prinsip UU PDP No. 27/2022.",
  },
  {
    q: "Apakah proses penyisipan merusak hasil diagnosis foto rontgen?",
    a: "Tidak. MedCrypt-Vault hanya menyisipkan bit ke sub-band frekuensi menengah (LH dan HL) pada transformasi 2D Haar DWT. Sub-band LL yang menyimpan energi dan struktur anatomi utama dijaga 100% tidak berubah (PSNR terukur ~62.2 dB dan SSIM ~0.999).",
  },
  {
    q: "Apa yang terjadi jika passphrase salah atau file gambar dimodifikasi?",
    a: "Sistem menerapkan kebijakan fail-closed. Tag autentikasi AES-256-GCM 128-bit dan digest SHA-256 akan gagal memverifikasi frame MCVT sehingga backend langsung menolak ekstraksi (HTTP 401/422) tanpa menampilkan potongan data pasien.",
  },
  {
    q: "Apakah database menyimpan data pasien atau kata sandi dokter?",
    a: "Tidak pernah. Audit Ledger SQLite WAL menerapkan prinsip Zero-Plaintext: hanya menyimpan waktu UTC, tipe operasi, dimensi citra, rasio kompresi, PSNR/SSIM, nilai Chi-Square, dan hash SHA-256.",
  },
  {
    q: "Format gambar apa saja yang didukung?",
    a: "Citra pembawa (Cover) mendukung PNG lossless, TIFF, dan BMP hingga 15 MB. Keluaran Stego selalu disimpan sebagai PNG lossless agar bit terenkripsi tidak rusak akibat kompresi lossy seperti JPEG.",
  },
]

interface ProcessFaqFooterProps {
  onStartEmbed: () => void
  onOpenForensics: () => void
  onSelectTab: (tab: string) => void
}

export function ProcessFaqFooter({
  onStartEmbed,
  onOpenForensics,
  onSelectTab,
}: ProcessFaqFooterProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  return (
    <>
      {/* Interactive 01 > 02 > 03 > 04 Process Showcase */}
      <InteractiveProcessSection onSelectTab={onSelectTab} />

      {/* Dentora Section 09 — Full-Width Consultation Photo CTA Banner */}
      <section className="relative flex min-h-[290px] items-center overflow-hidden bg-[#060C14] py-16 text-white sm:min-h-[320px]">
        <img
          src="/images/consult-doctor.webp"
          alt="Dokter menjelaskan hasil pemeriksaan radiologi kepada pasien di klinik modern"
          width={1440}
          height={960}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 z-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] bg-[linear-gradient(to_right,rgba(6,12,20,0.94)_0%,rgba(6,12,20,0.72)_52%,rgba(6,12,20,0.22)_100%)]"
        />

        <div className="dentora-container relative z-10 flex flex-wrap items-center justify-between gap-8">
          <div className="max-w-xl">
            <p className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-[#0BB8B8]">
              Rujukan Klinis Aman
            </p>
            <h2 className="font-display mt-2.5 text-[clamp(1.75rem,3.4vw,2.75rem)] font-bold leading-[1.15] tracking-[-0.02em] text-white">
              Kirim rujukan medis tanpa{" "}
              <span className="italic text-[#0BB8B8]">khawatir kebocoran.</span>
            </h2>
            <p className="mt-3 text-[0.9rem] leading-relaxed text-white/75">
              Satu berkas PNG lossless menjaga privasi pasien sekaligus keutuhan
              gambar diagnosis untuk dokter penerima.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              onClick={onStartEmbed}
              className="h-12 rounded-full bg-[#0BB8B8] px-8 text-sm font-bold text-[#060C14] transition-colors hover:bg-[#19CCCC]"
            >
              Mulai Enkripsi
              <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onOpenForensics}
              className="h-12 rounded-full border-white/35 bg-transparent px-7 text-sm font-medium text-white transition-colors hover:bg-white/10 hover:text-white"
            >
              <FlaskConical className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Lab Forensik
            </Button>
          </div>
        </div>
      </section>

      {/* Dentora Section 10 — FAQ Accordion on Surface Light (#EEF2F7) */}
      <section
        id="faq"
        className="scroll-mt-20 bg-[#EEF2F7] py-20 dark:bg-[#0D1826]"
      >
        <div className="mx-auto max-w-3xl px-6">
          <div className="mb-12 text-center">
            <p className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-[#066E6E] dark:text-[#0BB8B8]">
              FAQ
            </p>
            <SplitWordHeading
              as="h2"
              className="font-display mt-3 text-[clamp(1.8rem,3.1vw,2.65rem)] font-bold tracking-[-0.015em] text-[#0A1520] dark:text-white"
              segments={[
                { text: "Pertanyaan umum," },
                {
                  text: "jawaban ringkas.",
                  className: "italic text-[#088080] dark:text-[#0BB8B8]",
                },
              ]}
            />
          </div>

          <div className="divide-y divide-[#DDE4EE] border-b border-t border-[#DDE4EE] dark:divide-slate-800 dark:border-slate-800">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx
              return (
                <div key={item.q} className="py-5">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8]"
                  >
                    <span className="text-[0.95rem] font-semibold text-[#0A1520] dark:text-white">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[#066E6E] transition-transform duration-200 dark:text-[#0BB8B8] ${
                        isOpen ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        key="answer"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.24, ease: "easeOut" }}
                        className="overflow-hidden"
                      >
                        <p className="mt-3 pb-1 text-[0.88rem] leading-relaxed text-[#5B6D82] dark:text-slate-300">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Dentora Section 11 — Solid Accessible Teal Final CTA */}
      <section className="bg-[#088080] py-20 text-white">
        <div className="mx-auto max-w-2xl px-6 text-center">
          <SplitWordHeading
            as="h2"
            className="font-display text-[clamp(2rem,4vw,3.15rem)] font-bold leading-tight tracking-[-0.02em] text-white"
            segments={[
              { text: "Siap mengamankan" },
              { text: "rekam medis Anda?", className: "italic" },
            ]}
          />
          <p className="mt-5 text-[0.96rem] leading-relaxed text-white/85">
            Uji kompresi lossless, enkripsi AES-256-GCM, dan steganografi 2D
            Haar DWT langsung melalui workstation lokal sekarang.
          </p>

          <div className="mt-10 flex flex-wrap justify-center gap-4">
            <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}>
              <Button
                type="button"
                onClick={onStartEmbed}
                className="h-12 rounded-full bg-white px-9 text-sm font-bold text-[#066E6E] transition-colors hover:bg-white/90"
              >
                Mulai Enkripsi &amp; Sisipkan
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Button>
            </motion.div>

            <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}>
              <Button
                type="button"
                variant="outline"
                onClick={onOpenForensics}
                className="h-12 rounded-full border-white/45 bg-transparent px-8 text-sm font-medium text-white transition-colors hover:bg-white/10 hover:text-white"
              >
                <FlaskConical className="mr-2 h-4 w-4" aria-hidden="true" />
                Buka Lab Forensik
              </Button>
            </motion.div>
          </div>

          <div className="mt-8 flex flex-wrap justify-center gap-x-7 gap-y-2 text-[0.82rem] text-white/85">
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Sub-band LL 100% utuh
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Zero-Plaintext SQLite WAL
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              BER 0.00% lossless
            </span>
          </div>
        </div>
      </section>

      {/* Dentora Section 12 — 4-Column Dark Navy Footer */}
      <footer className="bg-[#0A1520] py-16 text-white">
        <div className="dentora-container">
          <div className="mb-14 grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-12">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/95 p-1 ring-1 ring-white/30">
                  <img
                    src="/images/logo-uhamka.png"
                    alt="Logo UHAMKA"
                    width={36}
                    height={36}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="leading-tight">
                  <span className="block text-[1.05rem] font-bold tracking-[-0.01em] text-white">
                    Besok <span className="text-[#0BB8B8]">Wisuda</span>
                  </span>
                  <span className="block text-[11px] font-medium text-white/60">
                    MedCrypt-Vault · UHAMKA
                  </span>
                </div>
              </div>
              <p className="mt-2 text-[0.76rem] tracking-[0.04em] text-white/55">
                Medical PACS Security Workstation
              </p>
              <p className="mt-5 text-sm font-semibold text-white">
                FTII UHAMKA · Kelas 7A
              </p>
              <p className="mt-1 text-sm text-white/60">
                Teknik Kompresi &amp; Penyamaran Data
              </p>
            </div>

            <div>
              <p className="mb-5 text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-white/40">
                Workstation
              </p>
              <ul className="space-y-3 text-sm font-normal text-white/65">
                <li>
                  <button
                    type="button"
                    onClick={() => onSelectTab("embed")}
                    className="transition-colors hover:text-[#0BB8B8]"
                  >
                    1. Enkripsi &amp; Sisipkan
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onSelectTab("extract")}
                    className="transition-colors hover:text-[#0BB8B8]"
                  >
                    2. Ekstrak &amp; Pulihkan
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onSelectTab("forensics")}
                    className="transition-colors hover:text-[#0BB8B8]"
                  >
                    3. Lab Forensik
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onSelectTab("audit")}
                    className="transition-colors hover:text-[#0BB8B8]"
                  >
                    4. Audit Ledger
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <p className="mb-5 text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-white/40">
                Pipeline Teknis
              </p>
              <ul className="space-y-3 text-sm text-white/65">
                <li>LZ77 (32 KB) + Huffman</li>
                <li>AES-256-GCM AEAD</li>
                <li>PBKDF2 600.000 Iterasi</li>
                <li>Header Biner MCVT 90 B</li>
                <li>2D Haar DWT QIM (LH/HL)</li>
              </ul>
            </div>

            <div>
              <p className="mb-5 text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-white/40">
                Target Verifikasi
              </p>
              <ul className="space-y-3 font-mono text-xs text-white/70">
                <li>PSNR ≥ 40.0 dB</li>
                <li>SSIM ≥ 0.990</li>
                <li>BER = 0.00%</li>
                <li>Chi-Square χ² (p &gt; 0.05)</li>
                <li className="text-[#0BB8B8]">136/136 pytest PASS</li>
              </ul>
            </div>
          </div>

          <div className="flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-8 text-xs text-white/45 sm:flex-row">
            <p>© 2027 MedCrypt-Vault · Proyek Tugas Akhir TK-PD 7A UHAMKA.</p>
            <p className="font-mono text-[11px] text-white/45">
              FastAPI · React 19 · GSAP · Motion · Lenis · @xyflow/react
            </p>
          </div>
        </div>
      </footer>
    </>
  )
}

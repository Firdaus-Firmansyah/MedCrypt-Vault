import { ArrowRight } from "lucide-react"

import { MotionCard } from "@/components/motion/MotionCard"
import { SplitWordHeading } from "@/components/motion/SplitWordHeading"
import { Tilt3DCard } from "@/components/motion/Tilt3DCard"
import { Button } from "@/components/ui/button"

interface UseCaseItem {
  chip: string
  title: string
  desc: string
  image: string
  alt: string
  targetTab: string
  actionLabel: string
}

const USE_CASES: UseCaseItem[] = [
  {
    chip: "SUB-BAND LH + HL",
    title: "Rontgen Dada PACS",
    desc: "Menyisipkan payload terenkripsi pada detail tepi horizontal dan vertikal sambil menjaga anatomi utama sub-band LL 100% utuh.",
    image: "/images/card-xray-lab.webp",
    alt: "Monitor radiologi PACS menampilkan citra rontgen dada dalam ruang baca gelap",
    targetTab: "embed",
    actionLabel: "Coba Enkripsi & Sisipkan",
  },
  {
    chip: "LZ77 + HUFFMAN",
    title: "Kompresi Rekam Medis",
    desc: "Memangkas ukuran JSON pasien secara lossless memakai sliding window 32 KB dan kode prefix-free Canonical Huffman.",
    image: "/images/card-ehr-tablet.webp",
    alt: "Tangan dokter memegang tablet rekam medis di ruang konsultasi klinik modern",
    targetTab: "embed",
    actionLabel: "Lihat Metrik Kompresi",
  },
  {
    chip: "AES-256-GCM AEAD",
    title: "Kunci Otorisasi Dokter",
    desc: "Derivasi kunci PBKDF2 600.000 iterasi, salt 16 B, nonce 12 B, dan tag autentikasi 128-bit terikat ke header MCVT 90-byte.",
    image: "/images/card-security-vault.webp",
    alt: "Render 3D perisai kaca dan lapisan data keamanan klinis beraksen teal",
    targetTab: "embed",
    actionLabel: "Atur Kunci & Kuantisasi",
  },
  {
    chip: "FAIL-CLOSED EXTRACT",
    title: "Konsultasi & Pemulihan",
    desc: "Dokter penerima memulihkan data pasien utuh (BER 0.00%) hanya bila passphrase cocok dan citra bebas modifikasi 1 bit.",
    image: "/images/consult-doctor.webp",
    alt: "Dokter menjelaskan hasil pemeriksaan kepada pasien menggunakan tablet",
    targetTab: "extract",
    actionLabel: "Buka Ekstrak & Pulihkan",
  },
  {
    chip: "PSNR · SSIM · χ²",
    title: "Validasi Lab Forensik",
    desc: "Audit kuantitatif cover vs stego: PSNR ≥ 40 dB, SSIM ≥ 0.990, peta selisih piksel, histogram 256-bin, dan kurva Chi-Square.",
    image: "/images/card-forensic-audit.webp",
    alt: "Meja laboratorium forensik medis dengan dua monitor kurva statistik teal",
    targetTab: "forensics",
    actionLabel: "Masuk Lab Forensik",
  },
  {
    chip: "SQLITE WAL",
    title: "Audit Rujukan Antar-RS",
    desc: "Log metadata transaksi Zero-Plaintext tanpa menyimpan data pasien maupun passphrase — hanya metrik numerik & SHA-256.",
    image: "/images/medical-team.webp",
    alt: "Dua dokter berkolaborasi di ruang radiologi rumah sakit modern",
    targetTab: "audit",
    actionLabel: "Periksa Audit Ledger",
  },
]

interface MedicalUseCasesSectionProps {
  onSelectTab: (tab: string) => void
}

export function MedicalUseCasesSection({
  onSelectTab,
}: MedicalUseCasesSectionProps) {
  return (
    <section
      id="kapabilitas"
      className="scroll-mt-20 bg-white py-20 dark:bg-[#060C14]"
    >
      <div className="dentora-container">
        <div className="mb-12 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-[0.65rem] font-semibold uppercase tracking-[0.2em] text-[#066E6E] dark:text-[#0BB8B8]">
              Skenario &amp; Kapabilitas Klinis
            </p>
            <SplitWordHeading
              as="h2"
              className="font-display mt-3 max-w-[640px] text-[clamp(1.75rem,3vw,2.6rem)] font-bold leading-[1.18] tracking-[-0.015em] text-[#0A1520] dark:text-white"
              segments={[
                { text: "Perlindungan radiologi untuk" },
                {
                  text: "skenario nyata rumah sakit.",
                  className: "italic text-[#088080] dark:text-[#0BB8B8]",
                },
              ]}
            />
          </div>

          <Button
            type="button"
            onClick={() => onSelectTab("embed")}
            className="h-10 shrink-0 whitespace-nowrap rounded-full bg-[#0A1520] px-6 text-xs font-semibold text-white transition-colors hover:bg-[#162738] dark:bg-white dark:text-[#060C14] dark:hover:bg-slate-200"
          >
            Buka Workstation
            <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {USE_CASES.map((item, idx) => (
            <MotionCard
              key={item.title}
              delay={(idx % 3) * 0.08}
              hoverLift={false}
              className="h-full"
            >
              <Tilt3DCard maxTilt={6} className="rounded-2xl">
                <button
                  type="button"
                  onClick={() => onSelectTab(item.targetTab)}
                  className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-[#DDE4EE] bg-white text-left transition-shadow duration-200 hover:shadow-[0_20px_52px_rgba(6,12,20,0.09)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0BB8B8] dark:border-slate-800 dark:bg-[#0D1826] dark:hover:shadow-[0_20px_48px_rgba(0,0,0,0.4)]"
                >
                  <div className="h-[176px] w-full overflow-hidden bg-[#0A1520]">
                    <img
                      src={item.image}
                      alt={item.alt}
                      width={900}
                      height={600}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105"
                    />
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <span className="mb-3 inline-flex w-fit rounded-full bg-[#EBF9F9] px-3 py-1 font-mono text-[0.62rem] font-semibold tracking-[0.08em] text-[#066E6E] dark:bg-[#0BB8B8]/15 dark:text-[#0BB8B8]">
                      {item.chip}
                    </span>

                    <h3 className="text-[0.98rem] font-bold text-[#0A1520] dark:text-white">
                      {item.title}
                    </h3>

                    <p className="mt-2 flex-1 text-[0.82rem] leading-relaxed text-[#5B6D82] dark:text-slate-400">
                      {item.desc}
                    </p>

                    <span className="mt-4 inline-flex items-center gap-1 text-[0.8rem] font-semibold text-[#066E6E] transition-all group-hover:gap-2 dark:text-[#0BB8B8]">
                      {item.actionLabel}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              </Tilt3DCard>
            </MotionCard>
          ))}
        </div>
      </div>
    </section>
  )
}

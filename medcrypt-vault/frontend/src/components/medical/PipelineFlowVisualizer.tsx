import { useMemo, useState } from "react"
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react"
import "@xyflow/react/dist/style.css"
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileJson,
  GitBranch,
  Layers,
  Lock,
  ShieldCheck,
} from "lucide-react"

import type { CompressionStats } from "@/components/medical/CompressionMeter"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { EncodeData } from "@/lib/api"
import { formatBytes, formatPsnr } from "@/lib/securityUtils"
import { cn } from "@/lib/utils"

type StageTone = "amber" | "sky" | "indigo" | "teal" | "emerald"
type StageStatus = "idle" | "active" | "done"

interface PipelineNodeData extends Record<string, unknown> {
  step: string
  title: string
  subtitle: string
  metric: string
  detail: string
  badge: string
  tone: StageTone
  status: StageStatus
  iconKey: "ehr" | "compress" | "crypto" | "dwt" | "forensic"
}

type PipelineNode = Node<PipelineNodeData, "pipelineStage">

const TONE_STYLES: Record<
  StageTone,
  { border: string; iconBg: string; badge: string; accent: string }
> = {
  amber: {
    border: "border-amber-300 dark:border-amber-500/50",
    iconBg: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
    badge:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200",
    accent: "#D97706",
  },
  sky: {
    border: "border-sky-300 dark:border-sky-500/50",
    iconBg: "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
    badge:
      "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-950/60 dark:text-sky-200",
    accent: "#0284C7",
  },
  indigo: {
    border: "border-indigo-300 dark:border-indigo-500/50",
    iconBg:
      "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300",
    badge:
      "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-200",
    accent: "#4F46E5",
  },
  teal: {
    border: "border-teal-300 dark:border-teal-500/50",
    iconBg: "bg-teal-100 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300",
    badge:
      "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-500/40 dark:bg-teal-950/60 dark:text-teal-200",
    accent: "#0D9488",
  },
  emerald: {
    border: "border-emerald-300 dark:border-emerald-500/50",
    iconBg:
      "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
    badge:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200",
    accent: "#059669",
  },
}

function StageIcon({
  iconKey,
}: {
  iconKey: PipelineNodeData["iconKey"]
}) {
  switch (iconKey) {
    case "ehr":
      return <FileJson className="h-4 w-4" aria-hidden="true" />
    case "compress":
      return <Cpu className="h-4 w-4" aria-hidden="true" />
    case "crypto":
      return <Lock className="h-4 w-4" aria-hidden="true" />
    case "dwt":
      return <Layers className="h-4 w-4" aria-hidden="true" />
    case "forensic":
      return <ShieldCheck className="h-4 w-4" aria-hidden="true" />
  }
}

function PipelineStageNode({ data, selected }: NodeProps<PipelineNode>) {
  const style = TONE_STYLES[data.tone]
  return (
    <div
      className={cn(
        "w-[210px] rounded-2xl border-2 bg-white p-3.5 text-left shadow-md transition-all dark:bg-[#0D1526]",
        style.border,
        selected && "ring-2 ring-[#0D9488] ring-offset-2 dark:ring-offset-[#060B14]",
        data.status === "active" && "animate-pulse"
      )}
    >
      {data.step !== "01" && (
        <Handle
          type="target"
          position={Position.Left}
          className="!h-2.5 !w-2.5 !border-2 !border-white !bg-[#0D9488] dark:!border-[#0D1526]"
        />
      )}

      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl",
            style.iconBg
          )}
        >
          <StageIcon iconKey={data.iconKey} />
        </span>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold",
            style.badge
          )}
        >
          {data.badge}
        </span>
      </div>

      <div className="mt-2.5 space-y-0.5">
        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Tahap {data.step}
        </p>
        <h4 className="text-xs font-extrabold leading-snug text-slate-900 dark:text-slate-100">
          {data.title}
        </h4>
        <p className="text-[10px] leading-tight text-slate-600 dark:text-slate-300">
          {data.subtitle}
        </p>
      </div>

      <div className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700/80 dark:bg-slate-900/70">
        <p className="tabular-nums font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100">
          {data.metric}
        </p>
        <p className="truncate font-mono text-[10px] text-slate-600 dark:text-slate-400">
          {data.detail}
        </p>
      </div>

      {data.step !== "05" && (
        <Handle
          type="source"
          position={Position.Right}
          className="!h-2.5 !w-2.5 !border-2 !border-white !bg-[#0D9488] dark:!border-[#0D1526]"
        />
      )}
    </div>
  )
}

const nodeTypes = {
  pipelineStage: PipelineStageNode,
}

export interface PipelineFlowVisualizerProps {
  rawByteSize: number
  stats: CompressionStats | null
  delta: number
  capacityBytes: number
  encodeResult: EncodeData | null
  isProcessing: boolean
  passphraseReady: boolean
  isDarkMode: boolean
}

export function PipelineFlowVisualizer({
  rawByteSize,
  stats,
  delta,
  capacityBytes,
  encodeResult,
  isProcessing,
  passphraseReady,
  isDarkMode,
}: PipelineFlowVisualizerProps) {
  const [isOpen, setIsOpen] = useState(true)

  const stageStatus: StageStatus = isProcessing
    ? "active"
    : encodeResult
      ? "done"
      : "idle"

  const nodes = useMemo<PipelineNode[]>(() => {
    const effectiveRaw = stats?.rawBytes ?? rawByteSize
    const rawEntropyText =
      stats?.rawEntropy !== null && stats?.rawEntropy !== undefined
        ? `Entropi: ${stats.rawEntropy.toFixed(3)} b/B`
        : "UTF-8 JSON mentah"

    const compressMetric = stats
      ? `${formatBytes(stats.compressedBytes)} (-${stats.spaceSavingPercent.toFixed(1)}%)`
      : "Menunggu Encode"
    const compressDetail = stats
      ? `Rasio ${stats.compressionRatio.toFixed(2)}:1 • H=${stats.compressedEntropy.toFixed(2)}`
      : "Window 32 KB • Prefix-Free"

    const shaPrefix = encodeResult
      ? `SHA: ${encodeResult.security_metadata.sha256_hash.slice(0, 12)}…`
      : "PBKDF2 600k iterasi"

    const llStatus =
      encodeResult?.ll_subband_unchanged === true
        ? "LL 100% Utuh"
        : encodeResult?.ll_subband_unchanged === false
          ? "LL Berubah"
          : "LL Terproteksi"

    const forensicMetric = encodeResult
      ? `${formatPsnr(encodeResult.image_quality_metrics.psnr_db)} • ${encodeResult.image_quality_metrics.ssim.toFixed(4)}`
      : "Target ≥ 40 dB / 0.990"
    const forensicDetail = encodeResult
      ? `χ² ${encodeResult.forensic_metrics.passed ? "LOLOS" : "CEK"} • ${encodeResult.execution_time_ms.toFixed(0)} ms`
      : "Lossless PNG & Audit WAL"

    return [
      {
        id: "stage-1",
        type: "pipelineStage",
        position: { x: 0, y: 80 },
        data: {
          step: "01",
          title: "Input EHR JSON",
          subtitle: "Data rekam medis & identitas pasien",
          metric: `${formatBytes(effectiveRaw)}`,
          detail: rawEntropyText,
          badge: "RAW",
          tone: "amber",
          status: encodeResult ? "done" : "idle",
          iconKey: "ehr",
        },
      },
      {
        id: "stage-2",
        type: "pipelineStage",
        position: { x: 255, y: 80 },
        data: {
          step: "02",
          title: "LZ77 + Huffman",
          subtitle: "Adaptive hybrid lossless codec",
          metric: compressMetric,
          detail: compressDetail,
          badge: stats ? "DONE" : "FASE 2",
          tone: "sky",
          status: stageStatus,
          iconKey: "compress",
        },
      },
      {
        id: "stage-3",
        type: "pipelineStage",
        position: { x: 510, y: 80 },
        data: {
          step: "03",
          title: "AES-256-GCM + MCVT",
          subtitle: "Header biner 90 B & AAD 74 B",
          metric: encodeResult
            ? "Terenkripsi & Terbingkai"
            : passphraseReady
              ? "Kunci Siap (≥ 8 char)"
              : "Min. 8 char kunci",
          detail: shaPrefix,
          badge: encodeResult ? "AEAD" : passphraseReady ? "SIAP" : "KUNCI",
          tone: "indigo",
          status: stageStatus,
          iconKey: "crypto",
        },
      },
      {
        id: "stage-4",
        type: "pipelineStage",
        position: { x: 765, y: 80 },
        data: {
          step: "04",
          title: "2D Haar DWT QIM",
          subtitle: "Penyisipan sub-band LH & HL",
          metric: `Δ = ${delta} • ${llStatus}`,
          detail:
            capacityBytes > 0
              ? `Kapasitas: ${formatBytes(capacityBytes)}`
              : "Validasi dimensi backend",
          badge: "FASE 4",
          tone: "teal",
          status: stageStatus,
          iconKey: "dwt",
        },
      },
      {
        id: "stage-5",
        type: "pipelineStage",
        position: { x: 1020, y: 80 },
        data: {
          step: "05",
          title: "Stego PNG & Forensik",
          subtitle: "PSNR, SSIM, χ² & SQLite WAL",
          metric: forensicMetric,
          detail: forensicDetail,
          badge: encodeResult ? "VERIFIED" : "FASE 5–6",
          tone: "emerald",
          status: stageStatus,
          iconKey: "forensic",
        },
      },
    ]
  }, [
    rawByteSize,
    stats,
    delta,
    capacityBytes,
    encodeResult,
    passphraseReady,
    stageStatus,
  ])

  const edges = useMemo<Edge[]>(() => {
    const active = isProcessing || Boolean(encodeResult)
    const strokeColor = encodeResult
      ? "#059669"
      : isProcessing
        ? "#0D9488"
        : isDarkMode
          ? "#64748B"
          : "#475569"

    return [
      { id: "e1-2", source: "stage-1", target: "stage-2" },
      { id: "e2-3", source: "stage-2", target: "stage-3" },
      { id: "e3-4", source: "stage-3", target: "stage-4" },
      { id: "e4-5", source: "stage-4", target: "stage-5" },
    ].map((edge) => ({
      ...edge,
      type: "smoothstep",
      animated: active,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: strokeColor,
      },
      style: {
        stroke: strokeColor,
        strokeWidth: active ? 2.5 : 2,
      },
    }))
  }, [isProcessing, encodeResult, isDarkMode])

  return (
    <Card className="clinical-card overflow-hidden">
      <CardHeader className="p-4 pb-3 sm:p-5 sm:pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex flex-wrap items-center gap-2 text-base font-bold text-[#0F172A] dark:text-slate-100">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E0F5F4] text-[#0F766E] dark:bg-teal-500/20 dark:text-teal-300">
                <GitBranch className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>
                Interactive Pipeline{" "}
                <span className="text-[#0F766E] dark:text-teal-300">
                  Architecture
                </span>
              </span>
              <Badge
                variant={encodeResult ? "success" : "secondary"}
                className="text-[10px] font-semibold"
              >
                {isProcessing
                  ? "Memproses…"
                  : encodeResult
                    ? "Live Result"
                    : "Standby"}
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs text-[#475569] dark:text-slate-400">
              Diagram alur interaktif berbasis{" "}
              <code className="font-mono font-semibold text-[#0F766E] dark:text-teal-300">
                @xyflow/react
              </code>{" "}
              yang terhubung langsung ke parameter dan hasil aktual Tab 1.
            </CardDescription>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={isOpen}
            onClick={() => setIsOpen((prev) => !prev)}
            className="h-8 rounded-lg border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {isOpen ? (
              <>
                <ChevronUp className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Sembunyikan
              </>
            ) : (
              <>
                <ChevronDown className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Tampilkan Diagram
              </>
            )}
          </Button>
        </div>
      </CardHeader>

      {isOpen && (
        <CardContent className="p-4 pt-0 sm:p-5 sm:pt-0">
          <div className="h-[340px] w-full overflow-hidden rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] sm:h-[360px] dark:border-slate-800 dark:bg-[#090F1C]">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              forceColorMode={isDarkMode ? "dark" : "light"}
              fitView
              fitViewOptions={{ padding: 0.16 }}
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable={true}
              minZoom={0.45}
              maxZoom={1.6}
            >
              <Background
                variant={BackgroundVariant.Dots}
                gap={18}
                size={1.2}
                color={isDarkMode ? "#1E293B" : "#CBD5E1"}
              />
              <Controls showInteractive={false} />
              <MiniMap
                pannable
                zoomable
                nodeColor={(node) => {
                  const tone = (node.data as PipelineNodeData)?.tone ?? "teal"
                  return TONE_STYLES[tone].accent
                }}
                maskColor={
                  isDarkMode
                    ? "rgba(6, 11, 20, 0.72)"
                    : "rgba(241, 245, 249, 0.72)"
                }
              />
              <Panel
                position="top-left"
                className="flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white/95 px-2.5 py-1 text-[10px] font-semibold text-[#334155] shadow-sm dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200"
              >
                <Activity
                  className="h-3 w-3 text-[#0D9488]"
                  aria-hidden="true"
                />
                Scroll untuk zoom • Drag kanvas untuk geser • Klik node untuk
                inspeksi
              </Panel>
            </ReactFlow>
          </div>
        </CardContent>
      )}
    </Card>
  )
}

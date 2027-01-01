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

type StageStatus = "idle" | "active" | "done"

interface PipelineNodeData extends Record<string, unknown> {
  step: string
  title: string
  subtitle: string
  metric: string
  detail: string
  badge: string
  status: StageStatus
  iconKey: "ehr" | "compress" | "crypto" | "dwt" | "forensic"
}

type PipelineNode = Node<PipelineNodeData, "pipelineStage">

function StageIcon({
  iconKey,
  status,
}: {
  iconKey: PipelineNodeData["iconKey"]
  status: StageStatus
}) {
  const cls = cn(
    "h-4 w-4",
    status === "done"
      ? "text-emerald-600 dark:text-emerald-400"
      : status === "active"
        ? "text-[#066E6E] dark:text-[#0BB8B8]"
        : "text-[#5B6D82] dark:text-slate-400"
  )
  switch (iconKey) {
    case "ehr":
      return <FileJson className={cls} aria-hidden="true" />
    case "compress":
      return <Cpu className={cls} aria-hidden="true" />
    case "crypto":
      return <Lock className={cls} aria-hidden="true" />
    case "dwt":
      return <Layers className={cls} aria-hidden="true" />
    case "forensic":
      return <ShieldCheck className={cls} aria-hidden="true" />
  }
}

function PipelineStageNode({ data, selected }: NodeProps<PipelineNode>) {
  const isDone = data.status === "done"
  const isActive = data.status === "active"

  return (
    <div
      className={cn(
        "w-[214px] rounded-xl border bg-white p-3.5 text-left transition-colors dark:bg-[#0D1826]",
        isDone
          ? "border-emerald-500/60 dark:border-emerald-500/50"
          : isActive
            ? "border-[#0BB8B8] dark:border-[#0BB8B8]"
            : "border-[#DDE4EE] dark:border-slate-800",
        selected &&
          "shadow-md ring-2 ring-[#0BB8B8] ring-offset-2 dark:ring-[#0BB8B8] dark:ring-offset-[#060C14]"
      )}
    >
      {data.step !== "01" && (
        <Handle
          type="target"
          position={Position.Left}
          className="!h-2.5 !w-2.5 !border-2 !border-white !bg-[#0BB8B8] dark:!border-[#0D1826] dark:!bg-[#0BB8B8]"
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <StageIcon iconKey={data.iconKey} status={data.status} />
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#5B6D82] dark:text-slate-400">
            {data.step}
          </span>
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold",
            isDone
              ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-300"
              : isActive
                ? "border-[#B8EAEA] bg-[#EBF9F9] text-[#066E6E] dark:border-teal-500/35 dark:bg-[#EBF9F9]0/10 dark:text-[#0BB8B8]"
                : "border-[#DDE4EE] bg-[#EEF2F7]/65 text-[#5B6D82] dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-300"
          )}
        >
          {(isActive || isDone) && (
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                isDone ? "bg-emerald-500" : "bg-[#0BB8B8] dark:bg-[#0BB8B8]"
              )}
              aria-hidden="true"
            />
          )}
          {data.badge}
        </span>
      </div>

      <div className="mt-2.5 space-y-0.5">
        <h4 className="text-xs font-bold leading-snug text-[#0A1520] dark:text-slate-100">
          {data.title}
        </h4>
        <p className="text-[10px] leading-tight text-[#5B6D82] dark:text-slate-400">
          {data.subtitle}
        </p>
      </div>

      <div className="mt-2.5 rounded-lg border border-[#DDE4EE]/80 bg-[#EEF2F7]/65 px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0A1520]">
        <p className="tabular-nums font-mono text-[11px] font-semibold text-[#0A1520] dark:text-slate-100">
          {data.metric}
        </p>
        <p className="truncate font-mono text-[10px] text-[#5B6D82] dark:text-slate-400">
          {data.detail}
        </p>
      </div>

      {data.step !== "05" && (
        <Handle
          type="source"
          position={Position.Right}
          className="!h-2.5 !w-2.5 !border-2 !border-white !bg-[#0BB8B8] dark:!border-[#0D1826] dark:!bg-[#0BB8B8]"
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
      ? `Rasio ${stats.compressionRatio.toFixed(2)}:1 · H=${stats.compressedEntropy.toFixed(2)}`
      : "Window 32 KB · Prefix-Free"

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
      ? `${formatPsnr(encodeResult.image_quality_metrics.psnr_db)} · ${encodeResult.image_quality_metrics.ssim.toFixed(4)}`
      : "Target ≥ 40 dB / 0.990"
    const forensicDetail = encodeResult
      ? `χ² ${encodeResult.forensic_metrics.passed ? "LOLOS" : "CEK"} · ${encodeResult.execution_time_ms.toFixed(0)} ms`
      : "Lossless PNG & Audit WAL"

    return [
      {
        id: "stage-1",
        type: "pipelineStage",
        position: { x: 0, y: 80 },
        data: {
          step: "01",
          title: "Input EHR JSON",
          subtitle: "Data rekam medis pasien",
          metric: `${formatBytes(effectiveRaw)}`,
          detail: rawEntropyText,
          badge: "RAW",
          status: encodeResult ? "done" : "idle",
          iconKey: "ehr",
        },
      },
      {
        id: "stage-2",
        type: "pipelineStage",
        position: { x: 256, y: 80 },
        data: {
          step: "02",
          title: "LZ77 + Huffman",
          subtitle: "Adaptive hybrid lossless codec",
          metric: compressMetric,
          detail: compressDetail,
          badge: stats ? "DONE" : "FASE 2",
          status: stageStatus,
          iconKey: "compress",
        },
      },
      {
        id: "stage-3",
        type: "pipelineStage",
        position: { x: 512, y: 80 },
        data: {
          step: "03",
          title: "AES-256-GCM + MCVT",
          subtitle: "Header 90 B & AAD 74 B",
          metric: encodeResult
            ? "Terenkripsi & Terbingkai"
            : passphraseReady
              ? "Kunci Siap (≥ 8 char)"
              : "Min. 8 char kunci",
          detail: shaPrefix,
          badge: encodeResult ? "AEAD" : passphraseReady ? "SIAP" : "KUNCI",
          status: stageStatus,
          iconKey: "crypto",
        },
      },
      {
        id: "stage-4",
        type: "pipelineStage",
        position: { x: 768, y: 80 },
        data: {
          step: "04",
          title: "2D Haar DWT QIM",
          subtitle: "Penyisipan sub-band LH & HL",
          metric: `Δ = ${delta} · ${llStatus}`,
          detail:
            capacityBytes > 0
              ? `Kapasitas: ${formatBytes(capacityBytes)}`
              : "Validasi dimensi backend",
          badge: "FASE 4",
          status: stageStatus,
          iconKey: "dwt",
        },
      },
      {
        id: "stage-5",
        type: "pipelineStage",
        position: { x: 1024, y: 80 },
        data: {
          step: "05",
          title: "Stego PNG & Forensik",
          subtitle: "PSNR, SSIM, χ² & SQLite WAL",
          metric: forensicMetric,
          detail: forensicDetail,
          badge: encodeResult ? "VERIFIED" : "FASE 5–6",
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
        ? isDarkMode
          ? "#0BB8B8"
          : "#0BB8B8"
        : isDarkMode
          ? "#475569"
          : "#94A3B8"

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
        strokeWidth: active ? 2 : 1.5,
      },
    }))
  }, [isProcessing, encodeResult, isDarkMode])

  return (
    <Card className="clinical-card overflow-hidden">
      <CardHeader className="p-4 pb-3 sm:p-5 sm:pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#0A1520] sm:text-base dark:text-slate-100">
              <GitBranch
                className="h-4 w-4 text-[#066E6E] dark:text-[#0BB8B8]"
                aria-hidden="true"
              />
              <span>Diagram Alur Pipeline</span>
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
            <CardDescription className="text-xs text-[#5B6D82] dark:text-slate-400">
              Peta interaktif{" "}
              <code className="font-mono text-[11px] font-semibold text-[#066E6E] dark:text-[#0BB8B8]">
                @xyflow/react
              </code>{" "}
              yang terhubung ke ukuran byte, parameter Δ, dan hasil eksekusi Tab
              1.
            </CardDescription>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={isOpen}
            onClick={() => setIsOpen((prev) => !prev)}
            className="h-8 rounded-lg border-[#DDE4EE] bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-[#EEF2F7]/65 dark:border-slate-700 dark:bg-[#0A1520] dark:text-slate-200 dark:hover:bg-slate-800"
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
          <div className="h-[340px] w-full overflow-hidden rounded-lg border border-[#DDE4EE] bg-[#EEF2F7]/65 sm:h-[360px] dark:border-slate-800 dark:bg-[#060C14]">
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
                gap={20}
                size={1}
                color={isDarkMode ? "#1E293B" : "#CBD5E1"}
              />
              <Controls showInteractive={false} />
              <MiniMap
                pannable
                zoomable
                nodeColor={(node) => {
                  const status =
                    (node.data as PipelineNodeData)?.status ?? "idle"
                  if (status === "done") return "#059669"
                  if (status === "active") return "#0BB8B8"
                  return isDarkMode ? "#475569" : "#94A3B8"
                }}
                maskColor={
                  isDarkMode
                    ? "rgba(7, 12, 22, 0.72)"
                    : "rgba(241, 245, 249, 0.72)"
                }
              />
              <Panel
                position="top-left"
                className="flex items-center gap-1.5 rounded-lg border border-[#DDE4EE] bg-white px-2.5 py-1 text-[10px] font-medium text-[#5B6D82] dark:border-slate-800 dark:bg-[#0D1826] dark:text-slate-300"
              >
                <Activity
                  className="h-3 w-3 text-[#066E6E] dark:text-[#0BB8B8]"
                  aria-hidden="true"
                />
                Scroll untuk zoom · Drag untuk geser · Klik node untuk inspeksi
              </Panel>
            </ReactFlow>
          </div>
        </CardContent>
      )}
    </Card>
  )
}

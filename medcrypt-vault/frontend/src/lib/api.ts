import axios, { AxiosError } from "axios"

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000"
).replace(/\/+$/, "")

// Note: Do not set a global Content-Type header so FormData uploads let
// Axios/the browser automatically attach multipart/form-data with boundary.
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
})

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  const normalized = path.startsWith("/") ? path : `/${path}`
  return `${API_BASE_URL}${normalized}`
}

// ---------------------------------------------------------------------------
// System & Legacy Preview Compression
// ---------------------------------------------------------------------------

export interface SystemHealth {
  status: string
  service: string
  version: string
  api_version?: string
  supported_codecs: string[]
}

export interface CompressResponse {
  original_size_bytes: number
  compressed_size_bytes: number
  compression_ratio: number
  space_saving_percent: number
  original_entropy: number
  compressed_entropy: number
  hex_preview: string
}

// ---------------------------------------------------------------------------
// RFC 7807 Problem Details
// ---------------------------------------------------------------------------

export interface ValidationIssue {
  loc: string[]
  msg: string
  type: string
}

export interface ProblemDetail {
  type: string
  title: string
  status: number
  detail: string
  instance: string
  errors?: ValidationIssue[] | null
}

export interface ParsedApiError {
  status: number | null
  title: string
  detail: string
  type?: string
  errors?: ValidationIssue[] | null
  isNetworkError: boolean
  isCanceled?: boolean
}

function isProblemDetail(value: unknown): value is ProblemDetail {
  if (typeof value !== "object" || value === null) return false
  const obj = value as Record<string, unknown>
  return (
    typeof obj.title === "string" &&
    typeof obj.detail === "string" &&
    typeof obj.status === "number"
  )
}

export function parseApiError(error: unknown): ParsedApiError {
  if (axios.isCancel(error)) {
    return {
      status: null,
      title: "Permintaan Dibatalkan",
      detail: "Permintaan ke backend dibatalkan.",
      isNetworkError: false,
      isCanceled: true,
    }
  }
  if (axios.isAxiosError(error)) {
    const axiosErr = error as AxiosError<unknown>
    if (!axiosErr.response) {
      return {
        status: null,
        title: "Koneksi Backend Gagal",
        detail:
          axiosErr.code === "ECONNABORTED"
            ? "Permintaan melebihi batas waktu (30 detik). Pastikan backend FastAPI responsif."
            : `Tidak dapat terhubung ke server backend (${API_BASE_URL}). Pastikan FastAPI sedang berjalan.`,
        isNetworkError: true,
      }
    }

    const data = axiosErr.response.data
    if (isProblemDetail(data)) {
      return {
        status: data.status,
        title: data.title,
        detail: data.detail,
        type: data.type,
        errors: data.errors ?? null,
        isNetworkError: false,
      }
    }

    return {
      status: axiosErr.response.status,
      title: `Kesalahan HTTP ${axiosErr.response.status}`,
      detail: axiosErr.message || "Terjadi kesalahan saat memproses permintaan.",
      isNetworkError: false,
    }
  }

  if (error instanceof Error) {
    return {
      status: null,
      title: "Kesalahan Aplikasi",
      detail: error.message,
      isNetworkError: false,
    }
  }

  return {
    status: null,
    title: "Kesalahan Tidak Diketahui",
    detail: "Terjadi kesalahan yang tidak terduga.",
    isNetworkError: false,
  }
}

export async function parseApiErrorAsync(
  error: unknown
): Promise<ParsedApiError> {
  if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
    try {
      const text = await error.response.data.text()
      const parsed: unknown = JSON.parse(text)
      if (isProblemDetail(parsed)) {
        return {
          status: parsed.status,
          title: parsed.title,
          detail: parsed.detail,
          type: parsed.type,
          errors: parsed.errors ?? null,
          isNetworkError: false,
        }
      }
    } catch {
      // Fall through to synchronous parser
    }
  }
  return parseApiError(error)
}

// ---------------------------------------------------------------------------
// Pipeline Encode & Extract Contracts (docs/PHASE6_API_HANDOVER.md)
// ---------------------------------------------------------------------------

export interface CompressionMetrics {
  raw_size_bytes: number
  compressed_size_bytes: number
  reduction_percentage: number
  compression_ratio: number
  payload_shannon_entropy: number
  original_shannon_entropy: number | null
}

export interface ImageQualityMetrics {
  image_dimensions: [number, number]
  mse: number
  psnr_db: number | null
  ssim: number
  clinical_verdict: string
  meets_psnr_target: boolean | null
  meets_ssim_target: boolean | null
}

export interface ForensicMetricsSummary {
  chi_square_statistic: number
  p_value: number
  steganalysis_status: string
  degrees_of_freedom: number | null
  passed: boolean | null
}

export interface SecurityMetadata {
  cipher: string
  kdf: string
  sha256_hash: string
  header_size_bytes: number
}

export interface EncodeData {
  stego_image_url: string
  execution_time_ms: number
  quantization_step: number
  capacity_utilization_percent: number | null
  ll_subband_unchanged: boolean | null
  compression_metrics: CompressionMetrics
  image_quality_metrics: ImageQualityMetrics
  forensic_metrics: ForensicMetricsSummary
  security_metadata: SecurityMetadata
}

export interface EncodeResponse {
  status: "success"
  message: string
  data: EncodeData
}

export interface ExtractIntegrity {
  sha256_verified: boolean
  auth_tag_verified: boolean
  bit_error_rate_percent: number | null
  payload_sha256: string
}

export interface ExtractResponse {
  status: "success"
  message: string
  execution_time_ms: number
  integrity: ExtractIntegrity
  patient_record: Record<string, unknown>
}

// ---------------------------------------------------------------------------
// Forensics Compare Contracts
// ---------------------------------------------------------------------------

export interface ForensicsMetrics {
  image_dimensions: [number, number]
  mse: number
  psnr_db: number | null
  ssim: number
  entropy_cover: number
  entropy_stego: number
  entropy_difference: number
  meets_psnr_target: boolean
  meets_ssim_target: boolean
  clinical_verdict: string
  bit_error_rate_percent: number | null
}

export interface ChiSquareCurvePoint {
  sample_percent: number
  pixel_count: number
  chi_square_statistic: number
  degrees_of_freedom: number
  p_value: number
  lsb_embedding_probability: number
}

export interface ChiSquareAnalysis {
  cover_chi_square: number
  stego_chi_square: number
  degrees_of_freedom: number
  cover_p_value: number
  stego_p_value: number
  detection_threshold: number
  passed: boolean
  verdict: string
}

export interface DifferenceMapStats {
  amplification_factor: number
  max_abs_diff: number
  mean_abs_diff: number
  changed_pixel_count: number
  total_pixels: number
  changed_pixel_percent: number
}

export interface HistogramComparison {
  cover: number[]
  stego: number[]
}

export interface ForensicsVisualizationUrls {
  difference_map_url: string
  dwt_subband_url: string
}

export interface ForensicsCompareResponse {
  status: "success"
  execution_time_ms: number
  metrics: ForensicsMetrics
  chi_square_analysis: ChiSquareAnalysis
  chi_square_curve: ChiSquareCurvePoint[]
  histogram: HistogramComparison
  difference_stats: DifferenceMapStats
  visualization_urls: ForensicsVisualizationUrls
}

// ---------------------------------------------------------------------------
// Audit Ledger Contracts (backend/api/schemas/audit.py)
// ---------------------------------------------------------------------------

export type AuditOperationType = "ENCODE" | "DECODE" | "FORENSICS"
export type AuditStatusType =
  | "SUCCESS"
  | "CAPACITY_EXCEEDED"
  | "AUTH_FAILED"
  | "CORRUPT_DATA"

export interface AuditLogItem {
  id: number
  timestamp: string
  operation_type: AuditOperationType
  image_filename: string
  image_width: number
  image_height: number
  raw_payload_bytes: number | null
  compressed_payload_bytes: number | null
  compression_ratio: number | null
  psnr_db: number | null
  ssim_score: number | null
  mse_score: number | null
  chi_square_p_val: number | null
  payload_sha256: string
  status: AuditStatusType
  execution_time_ms: number
}

export interface AuditLogsResponse {
  status: "success"
  total: number
  limit: number
  offset: number
  items: AuditLogItem[]
}

export interface AuditLogsQueryParams {
  limit?: number
  offset?: number
  operationType?: AuditOperationType | "ALL"
  status?: AuditStatusType | "ALL"
}

// ---------------------------------------------------------------------------
// API Methods
// ---------------------------------------------------------------------------

/**
 * Checks whether the FastAPI backend engine is reachable and healthy.
 */
export async function checkSystemHealth(
  signal?: AbortSignal
): Promise<SystemHealth> {
  const { data } = await apiClient.get<SystemHealth>("/health", { signal })
  return data
}

/**
 * Fetches paginated Zero-Plaintext forensic audit logs from GET /api/v1/audit/logs.
 */
export async function fetchAuditLogs(
  params: AuditLogsQueryParams = {},
  signal?: AbortSignal
): Promise<AuditLogsResponse> {
  const query: Record<string, string | number> = {
    limit: params.limit ?? 10,
    offset: params.offset ?? 0,
  }
  if (params.operationType && params.operationType !== "ALL") {
    query.operation_type = params.operationType
  }
  if (params.status && params.status !== "ALL") {
    query.status = params.status
  }

  const { data } = await apiClient.get<AuditLogsResponse>("/api/v1/audit/logs", {
    params: query,
    signal,
  })
  return data
}

/**
 * Sends raw text/JSON payload to the Phase 2 LZ77 + Canonical Huffman endpoint.
 */
export async function compressTextPayload(
  payload: string
): Promise<CompressResponse> {
  const { data } = await apiClient.post<CompressResponse>(
    "/api/v1/compress",
    { data: payload },
    { headers: { "Content-Type": "application/json" } }
  )
  return data
}

export interface EncodePipelineParams {
  coverImage: File
  ehrPayload: string | File
  passphrase: string
  quantizationStep: number
}

/**
 * Calls POST /api/v1/pipeline/encode to compress, encrypt (AES-256-GCM),
 * and embed the EHR JSON into the cover medical image via 2D Haar DWT QIM.
 */
export async function encodePipeline(
  params: EncodePipelineParams
): Promise<EncodeResponse> {
  const formData = new FormData()
  formData.append("cover_image", params.coverImage)
  formData.append("ehr_payload", params.ehrPayload)
  formData.append("passphrase", params.passphrase)
  formData.append("quantization_step", String(params.quantizationStep))

  const { data } = await apiClient.post<EncodeResponse>(
    "/api/v1/pipeline/encode",
    formData
  )
  return data
}

export interface ExtractPipelineParams {
  stegoImage: File
  passphrase: string
  quantizationStep: number
}

/**
 * Calls POST /api/v1/pipeline/extract to extract the MCVT frame, authenticate
 * AES-256-GCM, decompress, and verify SHA-256 integrity.
 */
export async function extractPipeline(
  params: ExtractPipelineParams
): Promise<ExtractResponse> {
  const formData = new FormData()
  formData.append("stego_image", params.stegoImage)
  formData.append("passphrase", params.passphrase)
  formData.append("quantization_step", String(params.quantizationStep))

  const { data } = await apiClient.post<ExtractResponse>(
    "/api/v1/pipeline/extract",
    formData
  )
  return data
}

function parseFilenameFromDisposition(
  headerValue: string | undefined,
  fallbackUrl: string
): string {
  if (headerValue) {
    const match = /filename="?([^";\r\n]+)"?/i.exec(headerValue)
    if (match?.[1]) return match[1].trim()
  }
  const cleanPath = fallbackUrl.split("?")[0]
  const segment = cleanPath.split("/").filter(Boolean).pop()
  return segment || "stego_radiograph.png"
}

/**
 * Downloads a generated PNG artifact from GET /api/v1/download/{file_id}
 * (or any relative backend artifact URL) as a Blob + safe filename.
 */
export async function downloadArtifactBlob(
  artifactPath: string
): Promise<{ blob: Blob; filename: string }> {
  const response = await apiClient.get<Blob>(artifactPath, {
    responseType: "blob",
  })
  const disposition = response.headers["content-disposition"] as
    | string
    | undefined
  return {
    blob: response.data,
    filename: parseFilenameFromDisposition(disposition, artifactPath),
  }
}

export interface ForensicsCompareParams {
  coverImage: File
  stegoImage: File
  amplification?: number
  curvePoints?: number
  significanceLevel?: number
}

/**
 * Calls POST /api/v1/forensics/compare to compute MSE, PSNR, SSIM, entropy,
 * Chi-Square curve, 256-bin histograms, and amplified difference / DWT PNG maps.
 */
export async function compareForensics(
  params: ForensicsCompareParams
): Promise<ForensicsCompareResponse> {
  const formData = new FormData()
  formData.append("cover_image", params.coverImage)
  formData.append("stego_image", params.stegoImage)
  if (params.amplification !== undefined) {
    formData.append("amplification", String(params.amplification))
  }
  if (params.curvePoints !== undefined) {
    formData.append("curve_points", String(params.curvePoints))
  }
  if (params.significanceLevel !== undefined) {
    formData.append("significance_level", String(params.significanceLevel))
  }

  const { data } = await apiClient.post<ForensicsCompareResponse>(
    "/api/v1/forensics/compare",
    formData
  )
  return data
}

import axios from "axios"

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000"

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
})

export interface SystemHealth {
  status: string
  service: string
  version: string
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

/**
 * Checks whether the FastAPI backend engine is reachable and healthy.
 */
export async function checkSystemHealth(): Promise<SystemHealth> {
  const { data } = await apiClient.get<SystemHealth>("/health")
  return data
}

/**
 * Sends raw text/JSON payload to the Phase 2 LZ77 + Canonical Huffman endpoint.
 */
export async function compressTextPayload(
  payload: string
): Promise<CompressResponse> {
  const { data } = await apiClient.post<CompressResponse>("/api/v1/compress", {
    data: payload,
  })
  return data
}

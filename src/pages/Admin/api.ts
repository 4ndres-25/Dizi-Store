import type { PricingConfig } from '../../types/Precios'
import type { Vestido } from '../../types/Vestidos'

const API_BASE = '/api/admin'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    // Respuesta sin JSON (por ejemplo, error de red/proxy)
  }

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Error del servidor (HTTP ${response.status}).`
    throw new ApiError(response.status, message)
  }

  return data as T
}

export async function getSession(): Promise<{ authenticated: boolean; configured: boolean }> {
  const response = await fetch(`${API_BASE}/session`, {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
  })
  if (response.headers.get('content-type')?.includes('application/json') !== true) {
    throw new ApiError(
      503,
      'El panel admin solo funciona en local con `npm run dev`. En la web pública desplegada es estático y no incluye servidor de administración.',
    )
  }
  const data = await parseJsonResponse<{ authenticated?: unknown; configured?: unknown }>(response)
  if (typeof data?.authenticated !== 'boolean') {
    throw new ApiError(503, 'Respuesta inesperada del servidor local del panel admin.')
  }
  return { authenticated: data.authenticated, configured: Boolean(data.configured) }
}

export async function login(username: string, password: string): Promise<void> {
  const response = await fetch(`${API_BASE}/login`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  await parseJsonResponse(response)
}

export async function logout(): Promise<void> {
  const response = await fetch(`${API_BASE}/logout`, {
    method: 'POST',
    credentials: 'same-origin',
  })
  await parseJsonResponse(response)
}

export type CatalogPayload = {
  products: Vestido[]
  pricing: PricingConfig
}

export async function fetchCatalog(): Promise<CatalogPayload> {
  const response = await fetch(`${API_BASE}/catalog`, {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
  })
  const data = await parseJsonResponse<{ products?: unknown; pricing?: unknown }>(response)
  if (!Array.isArray(data?.products)) {
    throw new ApiError(503, 'El servidor local devolvió un catálogo inválido.')
  }
  if (!data.pricing || typeof data.pricing !== 'object') {
    throw new ApiError(503, 'El servidor local devolvió una configuración de precios inválida.')
  }
  return {
    products: data.products as Vestido[],
    pricing: data.pricing as PricingConfig,
  }
}

export async function saveCatalog(
  products: Vestido[],
  pricing: PricingConfig,
): Promise<{ count: number }> {
  const response = await fetch(`${API_BASE}/catalog`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ products, pricing }),
  })
  return parseJsonResponse(response)
}

export async function uploadImage(file: File): Promise<{ url: string; key: string }> {
  const response = await fetch(`${API_BASE}/upload`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  })
  return parseJsonResponse(response)
}

const API_URL = import.meta.env.VITE_GO_BACKEND_URL || 'http://localhost:8080/api/v1'

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export interface ApiRequestOptions {
  signal?: AbortSignal
  skipUnauthorizedHandler?: boolean
}

let unauthorizedHandler: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

function headers(sessionToken?: string, userId?: string): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (sessionToken) h['Authorization'] = `Bearer ${sessionToken}`
  if (userId) h['X-User-ID'] = userId
  return h
}

async function request<T>(
  method: string,
  path: string,
  sessionToken?: string,
  userId?: string,
  body?: unknown,
  options?: ApiRequestOptions,
): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: headers(sessionToken, userId),
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: options?.signal,
  })

  if (!response.ok) {
    if ((response.status === 401 || response.status === 403) && !options?.skipUnauthorizedHandler) {
      unauthorizedHandler?.()
    }
    const err = (await response
      .json()
      .catch(() => ({ error: response.statusText }))) as { error?: string } | null
    throw new ApiError(err?.error || 'Error del servidor', response.status)
  }

  return response.json() as Promise<T>
}

export async function apiGet<T>(
  path: string,
  sessionToken?: string,
  userId?: string,
  options?: ApiRequestOptions,
): Promise<T> {
  return request<T>('GET', path, sessionToken, userId, undefined, options)
}

export async function apiPut<T>(
  path: string,
  sessionToken?: string,
  userId?: string,
  body?: unknown,
  options?: ApiRequestOptions,
): Promise<T> {
  return request<T>('PUT', path, sessionToken, userId, body, options)
}

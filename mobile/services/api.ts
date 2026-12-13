import * as SecureStore from 'expo-secure-store';
import { getGoBackendUrl } from '../lib/env';

const GO_BACKEND_URL = getGoBackendUrl();
const STORAGE_KEY = 'better-auth_cookie';
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;

const HTTP_METHODS = {
  GET: 'GET',
  POST: 'POST',
  PUT: 'PUT',
  DELETE: 'DELETE',
} as const;

let cachedSessionToken: string | null = null;
let sessionTokenPromise: Promise<string | null> | null = null;

function extractSessionToken(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const cookies = parsed as Record<string, { value?: unknown } | undefined>;

  const secureToken = cookies['__Secure-better-auth.session_token']?.value;
  if (typeof secureToken === 'string' && secureToken.length > 0) {
    return secureToken;
  }

  const standardToken = cookies['better-auth.session_token']?.value;
  if (typeof standardToken === 'string' && standardToken.length > 0) {
    return standardToken;
  }

  for (const key of Object.keys(cookies)) {
    if (key.endsWith('.session_token')) {
      const value = cookies[key]?.value;
      if (typeof value === 'string' && value.length > 0) {
        return value;
      }
    }
  }

  return null;
}

async function getSessionToken(): Promise<string | null> {
  if (cachedSessionToken !== null) return cachedSessionToken;
  if (sessionTokenPromise) return sessionTokenPromise;

  sessionTokenPromise = (async () => {
    try {
      const raw = await SecureStore.getItemAsync(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const token = extractSessionToken(parsed);
        if (token) {
          cachedSessionToken = token;
          return token;
        }
      }
    } catch {
      // Proceed without session JWT
    }
    return null;
  })().finally(() => {
    sessionTokenPromise = null;
  });

  return sessionTokenPromise;
}

export function clearSessionTokenCache(): void {
  cachedSessionToken = null;
  sessionTokenPromise = null;
}

export async function getStoredSessionToken(): Promise<string | null> {
  return getSessionToken();
}

export async function waitForSessionToken(timeoutMs = 5000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await getStoredSessionToken()) !== null) {
      return true;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return false;
}

async function buildHeaders(userId?: string): Promise<Record<string, string>> {
  const sessionToken = await getSessionToken();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (sessionToken) {
    headers['Authorization'] = `Bearer ${sessionToken}`;
  }

  if (userId) {
    headers['X-User-ID'] = userId;
  }

  return headers;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export interface ApiRequestOptions {
  retry?: boolean;
  retries?: number;
}

async function fetchWithTimeout(
  input: RequestInfo,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    return response;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function apiFetch<T>(
  path: string,
  options: {
    method?: string;
    userId?: string;
    body?: unknown;
    retries?: number;
    retry?: boolean;
  } = {}
): Promise<T> {
  const { method = HTTP_METHODS.GET, userId, body, retry = true } = options;
  const maxRetries = retry === false ? 0 : (options.retries ?? MAX_RETRIES);

  const headers = await buildHeaders(userId);

  const fetchInit: RequestInit = {
    method,
    headers,
  };

  if (body && method !== HTTP_METHODS.GET) {
    fetchInit.body = JSON.stringify(body);
  }

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetchWithTimeout(
        `${GO_BACKEND_URL}${path}`,
        fetchInit,
        DEFAULT_TIMEOUT_MS
      );

      if (!response.ok) {
        if (response.status === 401) {
          clearSessionTokenCache();
        }
        const err = await response.json().catch(() => ({ error: response.statusText }));
        throw new ApiError(err.error || 'Error del servidor', response.status);
      }

      return response.json();
    } catch (err) {
      const isLastAttempt = attempt === maxRetries;
      const isNetworkError =
        err instanceof TypeError || (err instanceof ApiError && err.status >= 500);
      const shouldRetry = isNetworkError && !isLastAttempt;

      if (shouldRetry) {
        const delay = Math.min(1000 * Math.pow(2, attempt), 4000);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }

      throw err;
    }
  }

  throw new Error('Unreachable');
}

export async function apiGet<T>(path: string, userId?: string): Promise<T> {
  return apiFetch<T>(path, { method: HTTP_METHODS.GET, userId });
}

export async function apiPost<T>(
  path: string,
  userId?: string,
  body?: unknown,
  options?: ApiRequestOptions
): Promise<T> {
  return apiFetch<T>(path, {
    method: HTTP_METHODS.POST,
    userId,
    body,
    retry: options?.retry,
    retries: options?.retries,
  });
}

export async function apiPut<T>(path: string, userId?: string, body?: unknown): Promise<T> {
  return apiFetch<T>(path, { method: HTTP_METHODS.PUT, userId, body });
}

export async function apiDelete<T>(path: string, userId?: string): Promise<T> {
  return apiFetch<T>(path, { method: HTTP_METHODS.DELETE, userId });
}

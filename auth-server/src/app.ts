import { createHash, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { cors } from 'hono/cors'
import type { Pool } from 'pg'
import { resolveBetterAuthBaseUrl } from './auth-config.js'

export interface AppConfig {
  corsOrigins?: string
  betterAuthUrl?: string
  internalApiKey?: string
  allowedOAuthHosts?: string
  nodeEnv?: string
}

export interface AppPages {
  expoAuthProxyHtml?: string
  resetPasswordHtml?: string
  resetPasswordInvalidHtml?: string
}

export interface RateLimitOptions {
  windowMs?: number
  maxRequests?: number
  now?: () => number
}

export interface AppDeps {
  pool: Pick<Pool, 'query'>
  auth: {
    handler: (req: Request) => Promise<Response> | Response
  }
  config?: AppConfig
  pages?: AppPages
  rateLimit?: RateLimitOptions
  logger?: Pick<Console, 'error' | 'warn' | 'log'>
}

interface SessionUserRow {
  id: string
  email: string | null
  name: string | null
  isAnonymous: boolean | null
  role: string | null
  expiresAt: string | Date
}

interface FallbackSessionResponse {
  user?: {
    id?: string
    email?: string | null
    name?: string | null
    isAnonymous?: boolean | null
    role?: string | null
    deletedAt?: string | Date | null
  } | null
  session?: {
    expiresAt?: string | Date | null
  } | null
}

interface RateLimitEntry {
  count: number
  resetAt: number
}

const DEFAULT_OAUTH_HOSTS = ['accounts.google.com'] as const
const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000
const DEFAULT_RATE_LIMIT_MAX_REQUESTS = 30
const MAX_RATE_LIMIT_ENTRIES = 10_000

const defaultPageCache = new Map<string, string>()

function loadDefaultPage(filename: string): string {
  const cached = defaultPageCache.get(filename)
  if (cached !== undefined) {
    return cached
  }
  const filePath = fileURLToPath(new URL(`../public/${filename}`, import.meta.url))
  const content = readFileSync(filePath, 'utf8')
  defaultPageCache.set(filename, content)
  return content
}

export function isValidInternalAuth(
  authHeader: string | undefined,
  expected: string | undefined,
): boolean {
  const trimmedExpected = expected?.trim()
  if (!trimmedExpected || !authHeader || !authHeader.startsWith('Bearer ')) {
    return false
  }

  const token = authHeader.slice('Bearer '.length)
  if (!token) {
    return false
  }

  const actualDigest = createHash('sha256').update(token).digest()
  const expectedDigest = createHash('sha256').update(trimmedExpected).digest()
  return timingSafeEqual(actualDigest, expectedDigest)
}

export function parseCorsOrigins(rawCorsOrigins?: string, nodeEnv?: string): string[] {
  const parsed = (rawCorsOrigins ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== '*')

  if (parsed.length > 0) {
    return parsed
  }

  return nodeEnv === 'production' ? [] : ['http://localhost:5173']
}

export function isAllowedOAuthUrl(
  rawUrl: string | undefined,
  allowedHostsRaw?: string,
): boolean {
  if (!rawUrl) {
    return false
  }

  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return false
  }

  if (parsed.protocol !== 'https:') {
    return false
  }

  const extraHosts = (allowedHostsRaw ?? '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean)

  const allowedHosts = new Set<string>([...DEFAULT_OAUTH_HOSTS, ...extraHosts])
  return allowedHosts.has(parsed.hostname.toLowerCase())
}

async function parseJsonBody<T extends Record<string, unknown>>(
  c: Context,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  try {
    const parsed: unknown = await c.req.json()
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, response: c.json({ error: 'invalid JSON body' }, 400) }
    }
    return { ok: true, data: parsed as T }
  } catch {
    return { ok: false, response: c.json({ error: 'invalid JSON body' }, 400) }
  }
}

function getClientIp(c: Context): string {
  const cfIp = c.req.header('cf-connecting-ip')?.trim()
  if (cfIp) {
    return cfIp
  }

  const realIp = c.req.header('x-real-ip')?.trim()
  if (realIp) {
    return realIp
  }

  return 'unknown'
}

function createRateLimitMiddleware(options: RateLimitOptions = {}): MiddlewareHandler {
  const windowMs = options.windowMs ?? DEFAULT_RATE_LIMIT_WINDOW_MS
  const maxRequests = options.maxRequests ?? DEFAULT_RATE_LIMIT_MAX_REQUESTS
  const now = options.now ?? (() => Date.now())
  const store = new Map<string, RateLimitEntry>()

  return async (c, next) => {
    const currentTime = now()
    const key = `${c.req.path}:${getClientIp(c)}`
    const existing = store.get(key)

    if (!existing || existing.resetAt <= currentTime) {
      if (store.size >= MAX_RATE_LIMIT_ENTRIES) {
        for (const [entryKey, entryValue] of store) {
          if (entryValue.resetAt <= currentTime) {
            store.delete(entryKey)
          }
        }
        if (store.size >= MAX_RATE_LIMIT_ENTRIES) {
          const oldestKey = store.keys().next().value
          if (oldestKey !== undefined) {
            store.delete(oldestKey)
          }
        }
      }

      store.set(key, { count: 1, resetAt: currentTime + windowMs })
      await next()
      return
    }

    if (existing.count >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - currentTime) / 1000))
      c.header('Retry-After', String(retryAfterSeconds))
      return c.json({ error: 'too many requests' }, 429)
    }

    existing.count += 1
    await next()
  }
}

export function createApp(deps: AppDeps): Hono {
  const { pool, auth, config, pages, rateLimit, logger = console } = deps
  const app = new Hono()

  const getCorsOrigins = () => config?.corsOrigins ?? process.env.CORS_ORIGINS
  const getBetterAuthUrl = () => config?.betterAuthUrl ?? process.env.BETTER_AUTH_URL
  const getInternalApiKey = () => config?.internalApiKey ?? process.env.INTERNAL_API_KEY
  const getAllowedOAuthHosts = () => config?.allowedOAuthHosts ?? process.env.ALLOWED_OAUTH_HOSTS
  const getNodeEnv = () => config?.nodeEnv ?? process.env.NODE_ENV

  const getExpoAuthProxyHtml = () =>
    pages?.expoAuthProxyHtml ?? loadDefaultPage('expo-auth-proxy.html')
  const getResetPasswordHtml = () =>
    pages?.resetPasswordHtml ?? loadDefaultPage('reset-password.html')
  const getResetPasswordInvalidHtml = () =>
    pages?.resetPasswordInvalidHtml ?? loadDefaultPage('reset-password-invalid.html')

  const publicRouteRateLimit = createRateLimitMiddleware(rateLimit)

  app.onError((err, c) => {
    logger.error('Unhandled auth-server error:', err)
    return c.json({ error: 'internal server error' }, 500)
  })

  app.use(
    '*',
    cors({
      origin: (requestOrigin) => {
        const allowedOrigins = parseCorsOrigins(getCorsOrigins(), getNodeEnv())
        return allowedOrigins.includes(requestOrigin) ? requestOrigin : null
      },
      credentials: true,
    }),
  )

  app.post('/api/auth/validate-session', async (c) => {
    if (!isValidInternalAuth(c.req.header('Authorization'), getInternalApiKey())) {
      return c.json({ error: 'unauthorized' }, 401)
    }

    const parsedBody = await parseJsonBody<{ token?: unknown }>(c)
    if (!parsedBody.ok) {
      return parsedBody.response
    }

    const { token } = parsedBody.data
    if (typeof token !== 'string' || token.length === 0 || /[\r\n;]/.test(token)) {
      return c.json({ error: 'token is required' }, 400)
    }

    // 1. Fast path: single JOIN query enforcing expiry and soft-delete status
    const result = await pool.query<SessionUserRow>(
      `SELECT
        u.id,
        u.email,
        u.name,
        u."isAnonymous",
        u.role,
        s."expiresAt"
      FROM "session" s
      JOIN "user" u ON u.id = s."userId"
      WHERE s.token = $1
        AND s."expiresAt" > NOW()
        AND u."deletedAt" IS NULL`,
      [token],
    )

    if (result.rows.length > 0) {
      const row = result.rows[0]
      return c.json({
        user: {
          id: row.id,
          email: row.email,
          name: row.name,
          isAnonymous: Boolean(row.isAnonymous),
          role: row.role ?? 'user',
        },
        expiresAt: row.expiresAt,
      })
    }

    // 2. Fallback: pass through better-auth's get-session to unsign cookie
    const getSessionUrl = new URL(
      '/api/auth/get-session',
      resolveBetterAuthBaseUrl(getBetterAuthUrl()),
    )
    const syntheticReq = new Request(getSessionUrl, {
      headers: { Cookie: `better-auth.session_token=${token}` },
    })
    const betterAuthResponse = await auth.handler(syntheticReq)
    if (!betterAuthResponse.ok) {
      return c.json(null, 200)
    }

    let data: FallbackSessionResponse | null
    try {
      data = (await betterAuthResponse.json()) as FallbackSessionResponse | null
    } catch {
      return c.json(null, 200)
    }

    if (!data?.user?.id || data.user.deletedAt) {
      return c.json(null, 200)
    }

    return c.json({
      user: {
        id: data.user.id,
        email: data.user.email ?? null,
        name: data.user.name ?? null,
        isAnonymous: Boolean(data.user.isAnonymous),
        role: data.user.role ?? 'user',
      },
      expiresAt: data.session?.expiresAt ?? null,
    })
  })

  app.post('/api/auth/update-premium', async (c) => {
    if (!isValidInternalAuth(c.req.header('Authorization'), getInternalApiKey())) {
      return c.json({ error: 'unauthorized' }, 401)
    }

    const parsedBody = await parseJsonBody<{
      userId?: unknown
      isPremium?: unknown
      premiumUntil?: unknown
    }>(c)
    if (!parsedBody.ok) {
      return parsedBody.response
    }

    const { userId, isPremium, premiumUntil } = parsedBody.data

    if (typeof userId !== 'string' || userId.trim().length === 0) {
      return c.json({ error: 'userId is required' }, 400)
    }

    if (typeof isPremium !== 'boolean') {
      return c.json({ error: 'isPremium must be a boolean' }, 400)
    }

    const isValidPremiumUntil =
      premiumUntil === undefined ||
      premiumUntil === null ||
      (typeof premiumUntil === 'string' && !Number.isNaN(Date.parse(premiumUntil)))

    if (!isValidPremiumUntil) {
      return c.json({ error: 'premiumUntil must be a valid ISO date string or null' }, 400)
    }

    await pool.query(
      `UPDATE "user" SET "isPremium" = $1, "premiumUntil" = $2, "updatedAt" = NOW() WHERE id = $3`,
      [isPremium, premiumUntil ?? null, userId.trim()],
    )

    return c.json({ success: true })
  })

  // Deletes a better-auth identity (user row). Sessions and linked accounts are
  // removed via ON DELETE CASCADE, which revokes the user's access on every
  // device. Only reachable from the Go backend, which authenticates with the
  // shared internal API key.
  app.post('/api/auth/delete-account', async (c) => {
    if (!isValidInternalAuth(c.req.header('Authorization'), getInternalApiKey())) {
      return c.json({ error: 'unauthorized' }, 401)
    }

    const parsedBody = await parseJsonBody<{ userId?: unknown }>(c)
    if (!parsedBody.ok) {
      return parsedBody.response
    }

    const { userId } = parsedBody.data
    if (typeof userId !== 'string' || userId.trim().length === 0) {
      return c.json({ error: 'userId is required' }, 400)
    }

    const trimmedUserId = userId.trim()

    // Clean up password-reset/verification tokens keyed by the account email.
    const userResult = await pool.query<{ email: string | null }>(
      `SELECT email FROM "user" WHERE id = $1`,
      [trimmedUserId],
    )
    if (userResult.rows.length > 0) {
      const email = userResult.rows[0].email
      if (email) {
        await pool.query(`DELETE FROM "verification" WHERE identifier = $1`, [email])
      }
    }

    // session/account rows cascade on delete. Idempotent by design.
    await pool.query(`DELETE FROM "user" WHERE id = $1`, [trimmedUserId])

    return c.json({ success: true })
  })

  // Expo OAuth authorization proxy — returns HTML with client-side redirect
  // instead of HTTP 302 because ASWebAuthenticationSession on iOS doesn't
  // follow 302 redirects from HTTP to HTTPS, causing a blank page.
  app.get('/api/auth/expo-authorization-proxy', publicRouteRateLimit, async (c) => {
    const authorizationURL = c.req.query('authorizationURL')
    const allowedHostsRaw = getAllowedOAuthHosts()

    if (!isAllowedOAuthUrl(authorizationURL, allowedHostsRaw)) {
      return c.json({ error: 'invalid authorizationURL' }, 400)
    }

    // Forward to Better Auth's built-in proxy to set OAuth state cookies
    const reqUrl = new URL(c.req.url)
    const syntheticReq = new Request(reqUrl, { method: 'GET', headers: c.req.raw.headers })
    const authResponse = await auth.handler(syntheticReq)

    if (authResponse.status !== 302) {
      return authResponse
    }

    const location = authResponse.headers.get('location')
    if (location && !isAllowedOAuthUrl(location, allowedHostsRaw)) {
      return c.json({ error: 'invalid authorizationURL' }, 400)
    }

    // Collect Set-Cookie headers from Better Auth
    const setCookies: string[] = []
    const rawSetCookie = authResponse.headers.getSetCookie?.()
    if (rawSetCookie) {
      setCookies.push(...rawSetCookie)
    } else {
      const sc = authResponse.headers.get('set-cookie')
      if (sc) setCookies.push(sc)
    }

    // 1s delay before redirect ensures cookies are committed before navigation
    const headers = new Headers()
    headers.set('Content-Type', 'text/html; charset=utf-8')
    headers.set('Cache-Control', 'no-store')
    for (const cookie of setCookies) {
      headers.append('Set-Cookie', cookie)
    }

    return new Response(getExpoAuthProxyHtml(), { status: 200, headers })
  })

  // Password reset deep-link redirect. Email clients (Gmail) block custom URL
  // schemes, so the email link is an https URL that jumps into the app here.
  app.get('/reset-password', publicRouteRateLimit, (c) => {
    const token = c.req.query('token')?.trim() || ''

    c.header('Cache-Control', 'no-store')
    c.header('Referrer-Policy', 'no-referrer')

    if (!token) {
      return c.html(getResetPasswordInvalidHtml(), 400)
    }

    return c.html(getResetPasswordHtml(), 200)
  })

  app.all('/api/auth/*', async (c) => {
    const req = c.req.raw

    // better-auth/better-call throws "Unexpected end of JSON input" on POSTs
    // with Content-Type: application/json but an empty body (e.g. anonymous
    // sign-in, sign-out). Normalize those to an empty JSON object.
    if (
      req.method === 'POST' &&
      (req.headers.get('content-type') || '').includes('application/json')
    ) {
      const rawBody = await req.clone().text()
      if (!rawBody.trim()) {
        const headers = new Headers(req.headers)
        headers.delete('content-length')
        return auth.handler(new Request(req.url, { method: req.method, headers, body: '{}' }))
      }
    }

    return auth.handler(req)
  })

  app.get('/health', (c) => c.text('OK'))

  return app
}

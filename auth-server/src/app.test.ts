import { describe, expect, it, vi } from 'vitest'
import type { Pool, QueryResult, QueryResultRow } from 'pg'
import {
  createApp,
  isAllowedOAuthUrl,
  isValidInternalAuth,
  parseCorsOrigins,
  type AppConfig,
  type AppPages,
  type RateLimitOptions,
} from './app.js'

const TEST_INTERNAL_KEY = 'super-secret-internal-key-1234567890'

function makeQueryResult<T extends QueryResultRow>(rows: T[]): QueryResult<T> {
  return {
    rows,
    rowCount: rows.length,
    command: 'SELECT',
    oid: 0,
    fields: [],
  }
}

function createTestHarness(options?: {
  config?: AppConfig
  pages?: AppPages
  rateLimit?: RateLimitOptions
}) {
  const query = vi.fn<Pool['query']>()
  const handler = vi.fn<(req: Request) => Promise<Response> | Response>()
  const logger = {
    error: vi.fn(),
    warn: vi.fn(),
    log: vi.fn(),
  }

  const app = createApp({
    pool: { query } as unknown as Pick<Pool, 'query'>,
    auth: { handler },
    config: {
      internalApiKey: TEST_INTERNAL_KEY,
      betterAuthUrl: 'https://auth.somosmerki.app',
      corsOrigins: 'https://admin.somosmerki.app, https://somosmerki.app',
      nodeEnv: 'production',
      ...options?.config,
    },
    pages: options?.pages ?? {
      expoAuthProxyHtml: '<html><body>proxy</body></html>',
      resetPasswordHtml: '<html><body>reset</body></html>',
      resetPasswordInvalidHtml: '<html><body>invalid</body></html>',
    },
    rateLimit: options?.rateLimit,
    logger,
  })

  return { app, query, handler, logger }
}

describe('isValidInternalAuth', () => {
  it('accepts exact Bearer token match', () => {
    expect(isValidInternalAuth(`Bearer ${TEST_INTERNAL_KEY}`, TEST_INTERNAL_KEY)).toBe(true)
  })

  it('rejects wrong token of same and different lengths', () => {
    const sameLengthWrong = 'x'.repeat(TEST_INTERNAL_KEY.length)
    expect(isValidInternalAuth(`Bearer ${sameLengthWrong}`, TEST_INTERNAL_KEY)).toBe(false)
    expect(isValidInternalAuth('Bearer short', TEST_INTERNAL_KEY)).toBe(false)
  })

  it('rejects missing Bearer prefix, empty token, or unset/whitespace-only secret', () => {
    expect(isValidInternalAuth(TEST_INTERNAL_KEY, TEST_INTERNAL_KEY)).toBe(false)
    expect(isValidInternalAuth(`Basic ${TEST_INTERNAL_KEY}`, TEST_INTERNAL_KEY)).toBe(false)
    expect(isValidInternalAuth('Bearer ', TEST_INTERNAL_KEY)).toBe(false)
    expect(isValidInternalAuth(undefined, TEST_INTERNAL_KEY)).toBe(false)
    expect(isValidInternalAuth(`Bearer ${TEST_INTERNAL_KEY}`, '')).toBe(false)
    expect(isValidInternalAuth(`Bearer ${TEST_INTERNAL_KEY}`, '   ')).toBe(false)
    expect(isValidInternalAuth('Bearer    ', '   ')).toBe(false)
    expect(isValidInternalAuth(`Bearer ${TEST_INTERNAL_KEY}`, undefined)).toBe(false)
  })
})

describe('parseCorsOrigins & CORS middleware', () => {
  it('parses comma-separated origins and strips wildcards', () => {
    expect(parseCorsOrigins('https://a.com, *, https://b.com , ', 'production')).toEqual([
      'https://a.com',
      'https://b.com',
    ])
  })

  it('fails closed in production when CORS_ORIGINS is unset or wildcard-only', () => {
    expect(parseCorsOrigins(undefined, 'production')).toEqual([])
    expect(parseCorsOrigins('*', 'production')).toEqual([])
  })

  it('falls back to localhost:5173 in non-production when unset', () => {
    expect(parseCorsOrigins(undefined, 'development')).toEqual(['http://localhost:5173'])
  })

  it('echoes Access-Control-Allow-Origin + credentials for allowed origin and omits for disallowed', async () => {
    const { app } = createTestHarness()

    const allowed = await app.request('/health', {
      headers: { Origin: 'https://admin.somosmerki.app' },
    })
    expect(allowed.status).toBe(200)
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://admin.somosmerki.app')
    expect(allowed.headers.get('access-control-allow-credentials')).toBe('true')

    const disallowed = await app.request('/health', {
      headers: { Origin: 'https://evil.example.com' },
    })
    expect(disallowed.status).toBe(200)
    expect(disallowed.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('fails closed in production when CORS_ORIGINS is unset (never returns *)', async () => {
    const { app } = createTestHarness({
      config: { corsOrigins: '', nodeEnv: 'production' },
    })

    const res = await app.request('/health', {
      headers: { Origin: 'http://localhost:5173' },
    })
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })
})

describe('GET /health', () => {
  it('returns 200 OK', async () => {
    const { app } = createTestHarness()
    const res = await app.request('/health')
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('OK')
  })
})

describe('POST /api/auth/validate-session', () => {
  it('returns 401 when INTERNAL_API_KEY is missing or wrong', async () => {
    const { app } = createTestHarness()

    const missing = await app.request('/api/auth/validate-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'tok-1' }),
    })
    expect(missing.status).toBe(401)

    const wrong = await app.request('/api/auth/validate-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer wrong-key',
      },
      body: JSON.stringify({ token: 'tok-1' }),
    })
    expect(wrong.status).toBe(401)
  })

  it('returns 400 for malformed JSON or non-object JSON', async () => {
    const { app } = createTestHarness()

    const broken = await app.request('/api/auth/validate-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
      },
      body: '{invalid-json',
    })
    expect(broken.status).toBe(400)
    expect(await broken.json()).toEqual({ error: 'invalid JSON body' })

    const arrayBody = await app.request('/api/auth/validate-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
      },
      body: '["tok-1"]',
    })
    expect(arrayBody.status).toBe(400)
  })

  it('returns 400 for missing, non-string, or cookie-injection tokens', async () => {
    const { app } = createTestHarness()
    const badTokens: unknown[] = [undefined, '', 12345, 'abc;other=1', 'abc\r\nX-Inject: 1', 'a\nb']

    for (const token of badTokens) {
      const res = await app.request('/api/auth/validate-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
        },
        body: JSON.stringify({ token }),
      })
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: 'token is required' })
    }
  })

  it('returns { user, expiresAt } via fast DB JOIN path for regular and guest users', async () => {
    const { app, query, handler } = createTestHarness()
    const expiresAt = '2026-12-31T23:59:59.000Z'

    query.mockResolvedValueOnce(
      makeQueryResult([
        {
          id: 'guest-1',
          email: null,
          name: 'Guest',
          isAnonymous: true,
          role: 'user',
          expiresAt,
        },
      ]) as never,
    )

    const res = await app.request('/api/auth/validate-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
      },
      body: JSON.stringify({ token: 'valid-guest-token' }),
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      user: {
        id: 'guest-1',
        email: null,
        name: 'Guest',
        isAnonymous: true,
        role: 'user',
      },
      expiresAt,
    })
    expect(handler).not.toHaveBeenCalled()

    const [sql, params] = query.mock.calls[0] as unknown as [string, unknown[]]
    expect(sql).toContain('s."expiresAt" > NOW()')
    expect(sql).toContain('u."deletedAt" IS NULL')
    expect(params).toEqual(['valid-guest-token'])
  })

  it('normalizes NULL isAnonymous and role on fast DB JOIN path', async () => {
    const { app, query } = createTestHarness()
    const expiresAt = '2026-12-31T23:59:59.000Z'

    query.mockResolvedValueOnce(
      makeQueryResult([
        {
          id: 'usr-null-fields',
          email: 'user@example.com',
          name: 'User',
          isAnonymous: null,
          role: null,
          expiresAt,
        },
      ]) as never,
    )

    const res = await app.request('/api/auth/validate-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
      },
      body: JSON.stringify({ token: 'valid-token-null-fields' }),
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      user: {
        id: 'usr-null-fields',
        email: 'user@example.com',
        name: 'User',
        isAnonymous: false,
        role: 'user',
      },
      expiresAt,
    })
  })

  it('falls back to auth.handler when DB JOIN returns empty (expired/signed token) and normalizes URL without double /api/auth', async () => {
    for (const betterAuthUrl of [
      'https://auth.somosmerki.app',
      'https://auth.somosmerki.app/api/auth',
      'https://auth.somosmerki.app/api/auth/',
    ]) {
      const { app, query, handler } = createTestHarness({
        config: { betterAuthUrl },
      })

      query.mockResolvedValueOnce(makeQueryResult([]) as never)
      handler.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: 'usr-1',
              email: 'maria@example.com',
              name: 'Maria',
              isAnonymous: false,
              role: 'admin',
              deletedAt: null,
            },
            session: {
              expiresAt: '2027-01-01T00:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )

      const res = await app.request('/api/auth/validate-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
        },
        body: JSON.stringify({ token: 'signed.cookie.token' }),
      })

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({
        user: {
          id: 'usr-1',
          email: 'maria@example.com',
          name: 'Maria',
          isAnonymous: false,
          role: 'admin',
        },
        expiresAt: '2027-01-01T00:00:00.000Z',
      })

      const [req] = handler.mock.calls[0]
      expect(req.url).toBe('https://auth.somosmerki.app/api/auth/get-session')
      expect(req.headers.get('cookie')).toBe('better-auth.session_token=signed.cookie.token')
    }
  })

  it('rejects soft-deleted users and non-OK / invalid JSON responses in fallback path', async () => {
    const { app, query, handler } = createTestHarness()

    // Soft-deleted user
    query.mockResolvedValueOnce(makeQueryResult([]) as never)
    handler.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user: { id: 'usr-deleted', deletedAt: '2026-12-01T00:00:00.000Z' },
          session: { expiresAt: '2027-01-01T00:00:00.000Z' },
        }),
        { status: 200 },
      ),
    )
    const deletedRes = await app.request('/api/auth/validate-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
      },
      body: JSON.stringify({ token: 'tok-deleted' }),
    })
    expect(deletedRes.status).toBe(200)
    expect(await deletedRes.json()).toBeNull()

    // Non-OK response from better-auth
    query.mockResolvedValueOnce(makeQueryResult([]) as never)
    handler.mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }))
    const nonOkRes = await app.request('/api/auth/validate-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
      },
      body: JSON.stringify({ token: 'tok-expired' }),
    })
    expect(nonOkRes.status).toBe(200)
    expect(await nonOkRes.json()).toBeNull()

    // Invalid JSON from better-auth
    query.mockResolvedValueOnce(makeQueryResult([]) as never)
    handler.mockResolvedValueOnce(new Response('not-json', { status: 200 }))
    const invalidJsonRes = await app.request('/api/auth/validate-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
      },
      body: JSON.stringify({ token: 'tok-broken' }),
    })
    expect(invalidJsonRes.status).toBe(200)
    expect(await invalidJsonRes.json()).toBeNull()
  })
})

describe('POST /api/auth/update-premium', () => {
  it('returns 401 when INTERNAL_API_KEY is missing or wrong', async () => {
    const { app } = createTestHarness()
    const res = await app.request('/api/auth/update-premium', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'u1', isPremium: true }),
    })
    expect(res.status).toBe(401)
  })

  it('validates JSON, userId, isPremium, and premiumUntil', async () => {
    const { app } = createTestHarness()
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
    }

    const malformed = await app.request('/api/auth/update-premium', {
      method: 'POST',
      headers,
      body: '{bad',
    })
    expect(malformed.status).toBe(400)

    const missingUserId = await app.request('/api/auth/update-premium', {
      method: 'POST',
      headers,
      body: JSON.stringify({ userId: '   ', isPremium: true }),
    })
    expect(missingUserId.status).toBe(400)

    const nonBoolPremium = await app.request('/api/auth/update-premium', {
      method: 'POST',
      headers,
      body: JSON.stringify({ userId: 'u1', isPremium: 'true' }),
    })
    expect(nonBoolPremium.status).toBe(400)

    const badDate = await app.request('/api/auth/update-premium', {
      method: 'POST',
      headers,
      body: JSON.stringify({ userId: 'u1', isPremium: true, premiumUntil: 'not-a-date' }),
    })
    expect(badDate.status).toBe(400)
  })

  it('updates premium status with parameterized SQL for true+ISO date and false+null', async () => {
    const { app, query } = createTestHarness()
    query.mockResolvedValue(makeQueryResult([]) as never)
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
    }

    const enableRes = await app.request('/api/auth/update-premium', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        userId: ' usr-1 ',
        isPremium: true,
        premiumUntil: '2027-06-01T00:00:00.000Z',
      }),
    })
    expect(enableRes.status).toBe(200)
    expect(await enableRes.json()).toEqual({ success: true })
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('UPDATE "user" SET "isPremium" = $1, "premiumUntil" = $2'),
      [true, '2027-06-01T00:00:00.000Z', 'usr-1'],
    )

    const disableRes = await app.request('/api/auth/update-premium', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        userId: 'usr-1',
        isPremium: false,
        premiumUntil: null,
      }),
    })
    expect(disableRes.status).toBe(200)
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('UPDATE "user" SET "isPremium" = $1, "premiumUntil" = $2'),
      [false, null, 'usr-1'],
    )
  })
})

describe('POST /api/auth/delete-account', () => {
  it('returns 401 when INTERNAL_API_KEY is missing or wrong', async () => {
    const { app } = createTestHarness()
    const res = await app.request('/api/auth/delete-account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'usr-1' }),
    })
    expect(res.status).toBe(401)
  })

  it('returns 400 on malformed JSON or missing userId', async () => {
    const { app } = createTestHarness()
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
    }

    const badJson = await app.request('/api/auth/delete-account', {
      method: 'POST',
      headers,
      body: '{bad',
    })
    expect(badJson.status).toBe(400)

    const missingId = await app.request('/api/auth/delete-account', {
      method: 'POST',
      headers,
      body: JSON.stringify({ userId: '' }),
    })
    expect(missingId.status).toBe(400)
  })

  it('cleans up verification rows for user email and deletes user row', async () => {
    const { app, query } = createTestHarness()
    query
      .mockResolvedValueOnce(makeQueryResult([{ email: 'ana@example.com' }]) as never)
      .mockResolvedValueOnce(makeQueryResult([]) as never)
      .mockResolvedValueOnce(makeQueryResult([]) as never)

    const res = await app.request('/api/auth/delete-account', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
      },
      body: JSON.stringify({ userId: 'usr-42' }),
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true })
    expect(query).toHaveBeenNthCalledWith(1, 'SELECT email FROM "user" WHERE id = $1', ['usr-42'])
    expect(query).toHaveBeenNthCalledWith(
      2,
      'DELETE FROM "verification" WHERE identifier = $1',
      ['ana@example.com'],
    )
    expect(query).toHaveBeenNthCalledWith(3, 'DELETE FROM "user" WHERE id = $1', ['usr-42'])
  })

  it('is idempotent when user is already absent', async () => {
    const { app, query } = createTestHarness()
    query
      .mockResolvedValueOnce(makeQueryResult([]) as never)
      .mockResolvedValueOnce(makeQueryResult([]) as never)

    const res = await app.request('/api/auth/delete-account', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
      },
      body: JSON.stringify({ userId: 'usr-gone' }),
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true })
    expect(query).toHaveBeenCalledTimes(2)
    expect(query).toHaveBeenNthCalledWith(2, 'DELETE FROM "user" WHERE id = $1', ['usr-gone'])
  })
})

describe('GET /api/auth/expo-authorization-proxy & isAllowedOAuthUrl', () => {
  it('blocks missing, non-HTTPS, javascript:, and non-allowlisted hosts', async () => {
    const { app, handler } = createTestHarness()
    const blockedUrls = [
      undefined,
      'javascript:alert(1)',
      'http://accounts.google.com/o/oauth2/v2/auth',
      'https://evil.com/o/oauth2/v2/auth',
      'not-a-url',
    ]

    for (const url of blockedUrls) {
      expect(isAllowedOAuthUrl(url)).toBe(false)
      const path =
        url === undefined
          ? '/api/auth/expo-authorization-proxy'
          : `/api/auth/expo-authorization-proxy?authorizationURL=${encodeURIComponent(url)}`
      const res = await app.request(path)
      expect(res.status).toBe(400)
    }

    expect(handler).not.toHaveBeenCalled()
  })

  it('allows Google OAuth and custom ALLOWED_OAUTH_HOSTS, sets Cache-Control: no-store, and forwards Set-Cookie', async () => {
    const { app, handler } = createTestHarness({
      config: { allowedOAuthHosts: 'appleid.apple.com' },
    })

    for (const validUrl of [
      'https://accounts.google.com/o/oauth2/v2/auth?client_id=abc',
      'https://appleid.apple.com/auth/authorize?client_id=xyz',
    ]) {
      const headers = new Headers({ Location: validUrl })
      headers.append('Set-Cookie', 'better-auth.state=xyz; Path=/; HttpOnly')
      handler.mockResolvedValueOnce(new Response(null, { status: 302, headers }))

      const res = await app.request(
        `/api/auth/expo-authorization-proxy?authorizationURL=${encodeURIComponent(validUrl)}`,
      )

      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toContain('text/html')
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(res.headers.get('set-cookie')).toContain('better-auth.state=xyz')
      expect(await res.text()).toContain('proxy')
    }
  })

  it('rejects malicious 302 Location returned by auth.handler', async () => {
    const { app, handler } = createTestHarness()
    handler.mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { Location: 'https://evil.com/steal-session' },
      }),
    )

    const validUrl = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=abc'
    const res = await app.request(
      `/api/auth/expo-authorization-proxy?authorizationURL=${encodeURIComponent(validUrl)}`,
    )
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid authorizationURL' })
  })

  it('passes through non-302 responses from auth.handler', async () => {
    const { app, handler } = createTestHarness()
    handler.mockResolvedValueOnce(new Response('Bad Request', { status: 400 }))

    const validUrl = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=abc'
    const res = await app.request(
      `/api/auth/expo-authorization-proxy?authorizationURL=${encodeURIComponent(validUrl)}`,
    )
    expect(res.status).toBe(400)
    expect(await res.text()).toBe('Bad Request')
  })
})

describe('GET /reset-password', () => {
  it('returns 400 invalid HTML with security headers when token is missing or whitespace', async () => {
    const { app } = createTestHarness()

    for (const path of ['/reset-password', '/reset-password?token=%20%20']) {
      const res = await app.request(path)
      expect(res.status).toBe(400)
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(res.headers.get('referrer-policy')).toBe('no-referrer')
      expect(await res.text()).toContain('invalid')
    }
  })

  it('returns 200 reset HTML with security headers when token is present', async () => {
    const { app } = createTestHarness()
    const res = await app.request('/reset-password?token=valid-token-123')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('referrer-policy')).toBe('no-referrer')
    expect(await res.text()).toContain('reset')
  })

  it('loads default HTML files from public/ when pages override is not provided', async () => {
    const query = vi.fn<Pool['query']>()
    const handler = vi.fn<(req: Request) => Promise<Response> | Response>()
    const app = createApp({
      pool: { query } as unknown as Pick<Pool, 'query'>,
      auth: { handler },
    })

    const res1 = await app.request('/reset-password?token=abc')
    expect(res1.status).toBe(200)
    expect(await res1.text()).toContain('<!DOCTYPE html>')

    // Second call exercises the in-memory page cache
    const res2 = await app.request('/reset-password?token=def')
    expect(res2.status).toBe(200)
  })
})

describe('POST /api/auth/* empty JSON body normalization', () => {
  it('normalizes empty or whitespace-only JSON POST body to {}', async () => {
    const { app, handler } = createTestHarness()
    handler.mockImplementation(async (req) => {
      const text = await req.text()
      return new Response(text, { status: 200 })
    })

    const emptyRes = await app.request('/api/auth/sign-in/anonymous', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    })
    expect(emptyRes.status).toBe(200)
    expect(await emptyRes.text()).toBe('{}')

    const whitespaceRes = await app.request('/api/auth/sign-out', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: '   ',
    })
    expect(whitespaceRes.status).toBe(200)
    expect(await whitespaceRes.text()).toBe('{}')
  })

  it('passes non-empty JSON POST body and GET requests through untouched', async () => {
    const { app, handler } = createTestHarness()
    handler.mockImplementation(async (req) => {
      const text = req.method === 'POST' ? await req.text() : 'GET_OK'
      return new Response(text, { status: 200 })
    })

    const payload = JSON.stringify({ email: 'user@example.com' })
    const postRes = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    })
    expect(postRes.status).toBe(200)
    expect(await postRes.text()).toBe(payload)

    const getRes = await app.request('/api/auth/get-session', { method: 'GET' })
    expect(getRes.status).toBe(200)
    expect(await getRes.text()).toBe('GET_OK')
  })
})

describe('Global app.onError', () => {
  it('returns JSON 500 when pool.query throws', async () => {
    const { app, query, logger } = createTestHarness()
    query.mockRejectedValueOnce(new Error('database connection lost'))

    const res = await app.request('/api/auth/validate-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_INTERNAL_KEY}`,
      },
      body: JSON.stringify({ token: 'tok-err' }),
    })

    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'internal server error' })
    expect(logger.error).toHaveBeenCalledTimes(1)
  })
})

describe('Rate limiting on public custom routes', () => {
  it('returns 429 with Retry-After after exceeding maxRequests and resets after windowMs', async () => {
    let currentTime = 1_000_000
    const { app, handler } = createTestHarness({
      rateLimit: {
        windowMs: 60_000,
        maxRequests: 2,
        now: () => currentTime,
      },
    })

    const clientHeaders = { 'cf-connecting-ip': '203.0.113.10' }

    // 1st and 2nd requests succeed
    expect((await app.request('/reset-password?token=a', { headers: clientHeaders })).status).toBe(
      200,
    )
    expect((await app.request('/reset-password?token=b', { headers: clientHeaders })).status).toBe(
      200,
    )

    // 3rd request within same window returns 429
    const limited = await app.request('/reset-password?token=c', { headers: clientHeaders })
    expect(limited.status).toBe(429)
    expect(await limited.json()).toEqual({ error: 'too many requests' })
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThanOrEqual(1)

    // Different client IP via x-real-ip or unknown fallback (ignores spoofed x-forwarded-for) is not blocked
    expect(
      (await app.request('/reset-password?token=d', { headers: { 'x-real-ip': '198.51.100.5' } }))
        .status,
    ).toBe(200)
    expect(
      (
        await app.request('/reset-password?token=e', {
          headers: { 'x-forwarded-for': '203.0.113.10, 10.0.0.1' },
        })
      ).status,
    ).toBe(200)

    // Advance clock past windowMs -> original IP allowed again
    currentTime += 60_001
    expect((await app.request('/reset-password?token=f', { headers: clientHeaders })).status).toBe(
      200,
    )

    // Also verify rate limit applies to /api/auth/expo-authorization-proxy
    const oauthUrl = 'https://accounts.google.com/o/oauth2/v2/auth'
    handler.mockImplementation(
      async () => new Response(null, { status: 302, headers: { Location: oauthUrl } }),
    )
    const proxyPath = `/api/auth/expo-authorization-proxy?authorizationURL=${encodeURIComponent(oauthUrl)}`
    expect((await app.request(proxyPath, { headers: clientHeaders })).status).toBe(200)
    expect((await app.request(proxyPath, { headers: clientHeaders })).status).toBe(200)
    expect((await app.request(proxyPath, { headers: clientHeaders })).status).toBe(429)
  })
})

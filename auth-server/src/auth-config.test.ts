import { describe, expect, it, vi } from 'vitest'
import {
  buildAuthConfig,
  createOnLinkAccount,
  createSendResetPassword,
  resolveBetterAuthBaseUrl,
  validateProductionEnv,
} from './auth-config.js'

describe('resolveBetterAuthBaseUrl', () => {
  it('returns default localhost URL when undefined or blank', () => {
    expect(resolveBetterAuthBaseUrl(undefined)).toBe('http://localhost:3001/api/auth')
    expect(resolveBetterAuthBaseUrl('   ')).toBe('http://localhost:3001/api/auth')
  })

  it('appends /api/auth when missing and strips trailing slashes', () => {
    expect(resolveBetterAuthBaseUrl('https://auth.somosmerki.app')).toBe(
      'https://auth.somosmerki.app/api/auth',
    )
    expect(resolveBetterAuthBaseUrl('https://auth.somosmerki.app///')).toBe(
      'https://auth.somosmerki.app/api/auth',
    )
  })

  it('preserves /api/auth without duplicating it', () => {
    expect(resolveBetterAuthBaseUrl('https://auth.somosmerki.app/api/auth')).toBe(
      'https://auth.somosmerki.app/api/auth',
    )
    expect(resolveBetterAuthBaseUrl('https://auth.somosmerki.app/api/auth/')).toBe(
      'https://auth.somosmerki.app/api/auth',
    )
  })
})

describe('buildAuthConfig', () => {
  it('enforces input: false on all 5 server-managed user.additionalFields', () => {
    const config = buildAuthConfig({ env: {} })
    const fields = config.user.additionalFields

    expect(fields.role.input).toBe(false)
    expect(fields.isPremium.input).toBe(false)
    expect(fields.premiumUntil.input).toBe(false)
    expect(fields.authProvider.input).toBe(false)
    expect(fields.deletedAt.input).toBe(false)
  })

  it('filters empty strings from trustedOrigins and preserves merki://', () => {
    const config = buildAuthConfig({
      env: {
        TRUSTED_ORIGINS: ' https://somosmerki.app , , , https://admin.somosmerki.app, ',
      },
    })

    expect(config.trustedOrigins).toEqual([
      'merki://',
      'https://somosmerki.app',
      'https://admin.somosmerki.app',
    ])
  })

  it('configures reverse-proxy IP address headers', () => {
    const config = buildAuthConfig({ env: {} })
    expect(config.advanced.ipAddress.ipAddressHeaders).toEqual(
      expect.arrayContaining(['cf-connecting-ip', 'x-real-ip']),
    )
  })
})

describe('createSendResetPassword', () => {
  it('URL-encodes token, sends INTERNAL_API_KEY Bearer header and AbortSignal', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('OK', { status: 200 }))
    const logger = { error: vi.fn(), warn: vi.fn(), log: vi.fn() }

    const sendResetPassword = createSendResetPassword({
      fetchFn,
      logger,
      env: {
        INTERNAL_API_KEY: 'internal-secret',
        GO_BACKEND_URL: 'https://api.somosmerki.app/',
        RESET_PASSWORD_URL: 'https://auth.somosmerki.app/reset-password',
      },
    })

    await sendResetPassword({
      user: { email: 'user@example.com', name: 'Ana' },
      token: 'tok+with/special=chars&extra=1',
    })

    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0]
    expect(url).toBe('https://api.somosmerki.app/api/v1/auth/internal/send-reset-password-email')
    expect(init?.method).toBe('POST')
    expect(init?.headers).toMatchObject({
      'Content-Type': 'application/json',
      Authorization: 'Bearer internal-secret',
    })
    expect(init?.signal).toBeInstanceOf(AbortSignal)

    const body = JSON.parse(String(init?.body)) as {
      email: string
      name: string
      resetUrl: string
    }
    expect(body).toEqual({
      email: 'user@example.com',
      name: 'Ana',
      resetUrl:
        'https://auth.somosmerki.app/reset-password?token=tok%2Bwith%2Fspecial%3Dchars%26extra%3D1',
    })
  })

  it('logs and throws when INTERNAL_API_KEY is missing', async () => {
    const fetchFn = vi.fn<typeof fetch>()
    const logger = { error: vi.fn(), warn: vi.fn(), log: vi.fn() }

    const sendResetPassword = createSendResetPassword({
      fetchFn,
      logger,
      env: {},
    })

    await expect(
      sendResetPassword({ user: { email: 'user@example.com' }, token: 'abc' }),
    ).rejects.toThrow('INTERNAL_API_KEY is not configured')
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('logs and throws when Go backend responds with non-OK status', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('SMTP error', { status: 500 }))
    const logger = { error: vi.fn(), warn: vi.fn(), log: vi.fn() }

    const sendResetPassword = createSendResetPassword({
      fetchFn,
      logger,
      env: { INTERNAL_API_KEY: 'internal-secret' },
    })

    await expect(
      sendResetPassword({ user: { email: 'user@example.com' }, token: 'abc' }),
    ).rejects.toThrow('500 SMTP error')
    expect(logger.error).toHaveBeenCalledTimes(1)
  })
})

describe('createOnLinkAccount', () => {
  it('sends INTERNAL_API_KEY Bearer header and AbortSignal to Go migrate-user-data endpoint', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('OK', { status: 200 }))
    const logger = { error: vi.fn(), warn: vi.fn(), log: vi.fn() }

    const onLinkAccount = createOnLinkAccount({
      fetchFn,
      logger,
      env: {
        INTERNAL_API_KEY: 'internal-secret',
        GO_BACKEND_URL: 'https://api.somosmerki.app/',
      },
    })

    await onLinkAccount({
      anonymousUser: { user: { id: 'anon-123' } },
      newUser: { user: { id: 'real-456', email: 'real@example.com', authProvider: 'google' } },
    })

    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0]
    expect(url).toBe('https://api.somosmerki.app/api/v1/auth/internal/migrate-user-data')
    expect(init?.headers).toMatchObject({
      'Content-Type': 'application/json',
      Authorization: 'Bearer internal-secret',
    })
    expect(init?.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.parse(String(init?.body))).toEqual({
      fromBetterAuthUserId: 'anon-123',
      toBetterAuthUserId: 'real-456',
      email: 'real@example.com',
      authProvider: 'google',
    })
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('logs and does NOT throw when INTERNAL_API_KEY is missing, Go returns 500, or fetch rejects', async () => {
    const logger = { error: vi.fn(), warn: vi.fn(), log: vi.fn() }
    const payload = {
      anonymousUser: { user: { id: 'anon-1' } },
      newUser: { user: { id: 'real-1', email: 'u@example.com' } },
    }

    // Missing INTERNAL_API_KEY
    const fetchMissing = vi.fn<typeof fetch>()
    const onLinkMissing = createOnLinkAccount({ fetchFn: fetchMissing, logger, env: {} })
    await expect(onLinkMissing(payload)).resolves.toBeUndefined()
    expect(fetchMissing).not.toHaveBeenCalled()
    expect(logger.error).toHaveBeenCalledTimes(1)

    // Go returns 500
    const fetch500 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('internal error', { status: 500 }))
    const onLink500 = createOnLinkAccount({
      fetchFn: fetch500,
      logger,
      env: { INTERNAL_API_KEY: 'internal-secret' },
    })
    await expect(onLink500(payload)).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledTimes(2)

    // Network failure
    const fetchErr = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error('ECONNREFUSED'))
    const onLinkErr = createOnLinkAccount({
      fetchFn: fetchErr,
      logger,
      env: { INTERNAL_API_KEY: 'internal-secret' },
    })
    await expect(onLinkErr(payload)).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledTimes(3)
  })
})

describe('validateProductionEnv', () => {
  it('is a no-op outside production', () => {
    expect(() => validateProductionEnv({ NODE_ENV: 'development' })).not.toThrow()
    expect(() => validateProductionEnv({})).not.toThrow()
  })

  it('throws in production when BETTER_AUTH_SECRET, DATABASE_URL, or INTERNAL_API_KEY is missing', () => {
    expect(() => validateProductionEnv({ NODE_ENV: 'production' })).toThrow(
      /BETTER_AUTH_SECRET.*DATABASE_URL.*INTERNAL_API_KEY/,
    )

    expect(() =>
      validateProductionEnv({
        NODE_ENV: 'production',
        BETTER_AUTH_SECRET: 'secret',
        DATABASE_URL: 'postgres://localhost/merki',
      }),
    ).toThrow(/INTERNAL_API_KEY/)
  })

  it('passes in production when all required variables are set', () => {
    expect(() =>
      validateProductionEnv({
        NODE_ENV: 'production',
        BETTER_AUTH_SECRET: 'secret',
        DATABASE_URL: 'postgres://localhost/merki',
        INTERNAL_API_KEY: 'internal-key',
      }),
    ).not.toThrow()
  })
})

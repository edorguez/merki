import { betterAuth } from 'better-auth'
import { Pool } from 'pg'
import { anonymous } from 'better-auth/plugins/anonymous'
import { expo } from '@better-auth/expo'

export interface AuthHookDeps {
  fetchFn?: typeof fetch
  env?: NodeJS.ProcessEnv
  logger?: Pick<Console, 'error' | 'warn' | 'log'>
}

export interface BuildAuthConfigDeps extends AuthHookDeps {
  database?: Pool
}

export interface LinkAccountData {
  anonymousUser: {
    user: { id: string }
  }
  newUser: {
    user: { id: string; email: string; authProvider?: unknown }
  }
}

const DEFAULT_BETTER_AUTH_BASE_URL = 'http://localhost:3001/api/auth'
const REQUIRED_PRODUCTION_ENV_VARS = [
  'BETTER_AUTH_SECRET',
  'DATABASE_URL',
  'INTERNAL_API_KEY',
] as const

export function resolveBetterAuthBaseUrl(raw?: string): string {
  const trimmed = raw?.trim().replace(/\/+$/, '')
  if (!trimmed) {
    return DEFAULT_BETTER_AUTH_BASE_URL
  }
  if (trimmed.endsWith('/api/auth')) {
    return trimmed
  }
  return `${trimmed}/api/auth`
}

export function validateProductionEnv(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== 'production') {
    return
  }

  const missing = REQUIRED_PRODUCTION_ENV_VARS.filter((key) => !env[key]?.trim())
  if (missing.length > 0) {
    throw new Error(
      `Missing required production environment variables: ${missing.join(', ')}`,
    )
  }
}

export function createSendResetPassword(deps: AuthHookDeps = {}) {
  const { fetchFn = fetch, env = process.env, logger = console } = deps

  return async ({
    user,
    token,
  }: {
    user: { email: string; name?: string | null }
    token: string
  }): Promise<void> => {
    const internalApiKey = env.INTERNAL_API_KEY?.trim()
    if (!internalApiKey) {
      logger.error('sendResetPassword failed: INTERNAL_API_KEY is not configured')
      throw new Error('send reset password email failed: INTERNAL_API_KEY is not configured')
    }

    // The reset link points straight at the mobile deep link. The email is
    // rendered and sent by the Go backend, which owns all email templates.
    const resetBaseUrl = env.RESET_PASSWORD_URL || 'https://auth.somosmerki.app/reset-password'
    const resetUrl = `${resetBaseUrl}?token=${encodeURIComponent(token)}`
    const goBackendUrl = (env.GO_BACKEND_URL || 'http://localhost:8080').replace(/\/+$/, '')

    const response = await fetchFn(
      `${goBackendUrl}/api/v1/auth/internal/send-reset-password-email`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${internalApiKey}`,
        },
        body: JSON.stringify({
          email: user.email,
          name: user.name,
          resetUrl,
        }),
        signal: AbortSignal.timeout(10_000),
      },
    )

    if (!response.ok) {
      const body = await response.text()
      logger.error('sendResetPassword failed:', response.status, body)
      throw new Error(`send reset password email failed: ${response.status} ${body}`)
    }
  }
}

export function createOnLinkAccount(deps: AuthHookDeps = {}) {
  const { fetchFn = fetch, env = process.env, logger = console } = deps

  return async (data: LinkAccountData): Promise<void> => {
    const internalApiKey = env.INTERNAL_API_KEY?.trim()
    if (!internalApiKey) {
      logger.error('migrate-user-data skipped: INTERNAL_API_KEY is not configured')
      return
    }

    const goBackendUrl = (env.GO_BACKEND_URL || 'http://localhost:8080').replace(/\/+$/, '')
    const rawProvider = data.newUser.user.authProvider
    const authProvider =
      typeof rawProvider === 'string' && rawProvider.trim() ? rawProvider : 'email'

    try {
      const response = await fetchFn(`${goBackendUrl}/api/v1/auth/internal/migrate-user-data`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${internalApiKey}`,
        },
        body: JSON.stringify({
          fromBetterAuthUserId: data.anonymousUser.user.id,
          toBetterAuthUserId: data.newUser.user.id,
          email: data.newUser.user.email,
          authProvider,
        }),
        signal: AbortSignal.timeout(10_000),
      })

      if (!response.ok) {
        logger.error('migrate-user-data failed:', response.status, await response.text())
      }
    } catch (err) {
      logger.error('migrate-user-data request error:', err)
    }
  }
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
})

pool.on('error', (err) => {
  console.error('Unexpected PG pool error:', err)
})

export function buildAuthConfig(deps: BuildAuthConfigDeps = {}) {
  const { database = pool, fetchFn = fetch, env = process.env, logger = console } = deps

  return {
    baseURL: resolveBetterAuthBaseUrl(env.BETTER_AUTH_URL),
    trustedOrigins: [
      'merki://',
      ...(env.TRUSTED_ORIGINS?.split(',')
        .map((o) => o.trim())
        .filter(Boolean) || []),
    ],
    advanced: {
      ipAddress: {
        ipAddressHeaders: ['cf-connecting-ip', 'x-real-ip'],
      },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 20,
      customRules: {
        '/request-password-reset': { window: 60, max: 5 },
      },
    },
    database,
    emailAndPassword: {
      enabled: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: createSendResetPassword({ fetchFn, env, logger }),
    },
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID || '',
        clientSecret: env.GOOGLE_CLIENT_SECRET || '',
      },
    },
    user: {
      additionalFields: {
        role: {
          type: 'string' as const,
          defaultValue: 'user',
          input: false as const,
        },
        isPremium: {
          type: 'boolean' as const,
          defaultValue: false,
          input: false as const,
        },
        premiumUntil: {
          type: 'date' as const,
          required: false as const,
          input: false as const,
        },
        authProvider: {
          type: 'string' as const,
          required: false as const,
          input: false as const,
        },
        deletedAt: {
          type: 'date' as const,
          required: false as const,
          input: false as const,
        },
      },
    },
    plugins: [
      expo(),
      anonymous({
        onLinkAccount: createOnLinkAccount({ fetchFn, env, logger }),
      }),
    ],
    secret: env.BETTER_AUTH_SECRET,
  } satisfies Parameters<typeof betterAuth>[0]
}

export function createAuth(deps: BuildAuthConfigDeps = {}) {
  return betterAuth(buildAuthConfig(deps))
}

export const auth = createAuth()

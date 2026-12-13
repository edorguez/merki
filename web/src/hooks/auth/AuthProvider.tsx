import { useState, useEffect, useCallback, useMemo, type ReactNode } from 'react'
import { apiGet, setUnauthorizedHandler } from '../../lib/api'
import { authClient } from '../../lib/auth-client'
import { AuthContext, UNAUTHENTICATED_STATE } from './AuthContext'
import type { AuthState, LoginResult } from './AuthContext'

const ALLOWED_ROLES = ['admin', 'staff']

interface AuthMeResponse {
  userId?: string | null
  data?: { userId?: string | null }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data: session, isPending } = authClient.useSession()
  const [auth, setAuth] = useState<AuthState>({
    ...UNAUTHENTICATED_STATE,
    loading: true,
  })
  const [sessionExpired, setSessionExpired] = useState(false)

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false)
  }, [])

  const logout = useCallback(async () => {
    try {
      await authClient.signOut()
    } catch {
      // Ignore sign-out network errors; local auth state is always cleared
    } finally {
      setAuth(UNAUTHENTICATED_STATE)
    }
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setSessionExpired(true)
      void logout()
    })
    return () => {
      setUnauthorizedHandler(null)
    }
  }, [logout])

  useEffect(() => {
    if (isPending) return

    const user = session?.user as Record<string, unknown> | undefined
    const role = (user?.role as string) || ''
    const token = session?.session?.token || null

    if (user && token && ALLOWED_ROLES.includes(role)) {
      const controller = new AbortController()
      const validateWithBackend = async () => {
        try {
          const body = await apiGet<AuthMeResponse>(
            '/auth/me',
            token,
            (user.id as string) || undefined,
            {
              signal: controller.signal,
              skipUnauthorizedHandler: true,
            },
          )
          if (controller.signal.aborted) return
          setAuth({
            isAuthenticated: true,
            email: (user.email as string) || null,
            role,
            userId: body?.userId ?? body?.data?.userId ?? null,
            token,
            loading: false,
          })
        } catch {
          if (controller.signal.aborted) return
          setAuth(UNAUTHENTICATED_STATE)
        }
      }
      void validateWithBackend()
      return () => {
        controller.abort()
      }
    } else {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAuth({ ...UNAUTHENTICATED_STATE, loading: false })
    }
  }, [session, isPending])

  const loading = isPending || auth.loading

  const login = useCallback(async (email: string, password: string): Promise<LoginResult> => {
    try {
      const { data, error } = await authClient.signIn.email({ email, password })
      if (error) {
        return { success: false, error: error.message ?? 'Correo o contraseña incorrectos' }
      }

      const user = data?.user as Record<string, unknown> | undefined
      const role = (user?.role as string) || ''

      if (!role || !ALLOWED_ROLES.includes(role)) {
        try {
          await authClient.signOut()
        } catch {
          // Ignore sign-out errors on role rejection
        } finally {
          setAuth(UNAUTHENTICATED_STATE)
        }
        return { success: false, error: 'No tienes permisos para ingresar' }
      }

      const token = data?.token || null
      const betterAuthUserId = (data?.user?.id as string) || undefined

      if (!token) {
        setAuth(UNAUTHENTICATED_STATE)
        return { success: false, error: 'No se pudo obtener el token de sesión' }
      }

      const body = await apiGet<AuthMeResponse>('/auth/me', token, betterAuthUserId, {
        skipUnauthorizedHandler: true,
      })

      setSessionExpired(false)
      setAuth({
        isAuthenticated: true,
        email: (data?.user?.email as string) || null,
        role,
        userId: body?.userId ?? body?.data?.userId ?? null,
        token,
        loading: false,
      })

      return { success: true }
    } catch (err) {
      try {
        await authClient.signOut()
      } catch {
        // Ignore sign-out errors during login rollback
      }
      setAuth(UNAUTHENTICATED_STATE)
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Error al iniciar sesión',
      }
    }
  }, [])

  const contextValue = useMemo(
    () => ({ ...auth, loading, sessionExpired, clearSessionExpired, login, logout }),
    [auth, loading, sessionExpired, clearSessionExpired, login, logout],
  )

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  )
}

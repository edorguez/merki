import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiGet, setUnauthorizedHandler } from '../../lib/api'
import { authClient } from '../../lib/auth-client'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './useAuth'

let registeredUnauthorizedHandler: (() => void) | null = null

vi.mock('../../lib/api', () => ({
  apiGet: vi.fn(),
  setUnauthorizedHandler: vi.fn((handler: (() => void) | null) => {
    registeredUnauthorizedHandler = handler
  }),
}))

vi.mock('../../lib/auth-client', () => ({
  authClient: {
    useSession: vi.fn(),
    signIn: {
      email: vi.fn(),
    },
    signOut: vi.fn(),
  },
}))

const mockApiGet = vi.mocked(apiGet)
const mockUseSession = vi.mocked(authClient.useSession)
const mockSignInEmail = vi.mocked(authClient.signIn.email)
const mockSignOut = vi.mocked(authClient.signOut)
const mockSetUnauthorizedHandler = vi.mocked(setUnauthorizedHandler)

function AuthProbe({ onLoginResult }: { onLoginResult?: (r: unknown) => void }) {
  const auth = useAuth()
  return (
    <div>
      <span data-testid="authenticated">{String(auth.isAuthenticated)}</span>
      <span data-testid="loading">{String(auth.loading)}</span>
      <span data-testid="role">{auth.role ?? ''}</span>
      <span data-testid="userId">{auth.userId ?? ''}</span>
      <span data-testid="sessionExpired">{String(auth.sessionExpired)}</span>
      <button
        type="button"
        onClick={async () => {
          const res = await auth.login('admin@merki.app', 'secret')
          onLoginResult?.(res)
        }}
      >
        Login
      </button>
      <button type="button" onClick={() => void auth.logout()}>
        Logout
      </button>
      <button type="button" onClick={() => auth.clearSessionExpired()}>
        ClearExpired
      </button>
    </div>
  )
}

describe('AuthProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    registeredUnauthorizedHandler = null
    mockUseSession.mockReturnValue({ data: null, isPending: false } as ReturnType<typeof authClient.useSession>)
  })

  it('allows admin and staff sessions via /auth/me', async () => {
    mockUseSession.mockReturnValue({
      data: {
        user: { id: 'ba-1', email: 'staff@merki.app', role: 'staff' },
        session: { token: 'tok-staff' },
      },
      isPending: false,
    } as unknown as ReturnType<typeof authClient.useSession>)
    mockApiGet.mockResolvedValueOnce({ userId: 'go-uuid-1' })

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('true')
    })
    expect(screen.getByTestId('role')).toHaveTextContent('staff')
    expect(screen.getByTestId('userId')).toHaveTextContent('go-uuid-1')
    expect(mockApiGet).toHaveBeenCalledWith(
      '/auth/me',
      'tok-staff',
      'ba-1',
      expect.objectContaining({ skipUnauthorizedHandler: true }),
    )
  })

  it('rejects non-admin users during login and calls signOut', async () => {
    const user = userEvent.setup()
    mockSignInEmail.mockResolvedValueOnce({
      data: { user: { id: 'ba-2', email: 'user@merki.app', role: 'user' }, token: 'tok-user' },
      error: null,
    } as never)
    mockSignOut.mockResolvedValueOnce({} as never)

    const onLoginResult = vi.fn()
    render(
      <AuthProvider>
        <AuthProbe onLoginResult={onLoginResult} />
      </AuthProvider>,
    )

    await user.click(screen.getByRole('button', { name: 'Login' }))

    await waitFor(() => {
      expect(onLoginResult).toHaveBeenCalledWith({
        success: false,
        error: 'No tienes permisos para ingresar',
      })
    })
    expect(mockSignOut).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('authenticated')).toHaveTextContent('false')
  })

  it('handles /auth/me failure during initial session validation', async () => {
    mockUseSession.mockReturnValue({
      data: {
        user: { id: 'ba-1', email: 'admin@merki.app', role: 'admin' },
        session: { token: 'tok-admin' },
      },
      isPending: false,
    } as unknown as ReturnType<typeof authClient.useSession>)
    mockApiGet.mockRejectedValueOnce(new Error('Backend down'))

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false')
    })
    expect(screen.getByTestId('authenticated')).toHaveTextContent('false')
  })

  it('login validates /auth/me and stores Go backend UUID', async () => {
    const user = userEvent.setup()
    mockSignInEmail.mockResolvedValueOnce({
      data: { user: { id: 'ba-admin', email: 'admin@merki.app', role: 'admin' }, token: 'tok-123' },
      error: null,
    } as never)
    mockApiGet.mockResolvedValueOnce({ data: { userId: 'go-admin-uuid' } })

    const onLoginResult = vi.fn()
    render(
      <AuthProvider>
        <AuthProbe onLoginResult={onLoginResult} />
      </AuthProvider>,
    )

    await user.click(screen.getByRole('button', { name: 'Login' }))

    await waitFor(() => {
      expect(onLoginResult).toHaveBeenCalledWith({ success: true })
    })
    expect(screen.getByTestId('authenticated')).toHaveTextContent('true')
    expect(screen.getByTestId('userId')).toHaveTextContent('go-admin-uuid')
  })

  it('logout clears auth state even when signOut throws', async () => {
    const user = userEvent.setup()
    mockUseSession.mockReturnValue({
      data: {
        user: { id: 'ba-1', email: 'admin@merki.app', role: 'admin' },
        session: { token: 'tok-admin' },
      },
      isPending: false,
    } as unknown as ReturnType<typeof authClient.useSession>)
    mockApiGet.mockResolvedValueOnce({ userId: 'go-uuid-1' })
    mockSignOut.mockRejectedValueOnce(new Error('Network error'))

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('true')
    })

    await user.click(screen.getByRole('button', { name: 'Logout' }))

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('false')
    })
    expect(screen.getByTestId('userId')).toHaveTextContent('')
  })

  it('mid-session 401 unauthorized handler triggers signOut and sets sessionExpired', async () => {
    mockUseSession.mockReturnValue({
      data: {
        user: { id: 'ba-1', email: 'admin@merki.app', role: 'admin' },
        session: { token: 'tok-admin' },
      },
      isPending: false,
    } as unknown as ReturnType<typeof authClient.useSession>)
    mockApiGet.mockResolvedValueOnce({ userId: 'go-uuid-1' })
    mockSignOut.mockResolvedValueOnce({} as never)

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('true')
    })
    expect(mockSetUnauthorizedHandler).toHaveBeenCalledWith(expect.any(Function))

    await act(async () => {
      registeredUnauthorizedHandler?.()
    })

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('false')
      expect(screen.getByTestId('sessionExpired')).toHaveTextContent('true')
    })
    expect(mockSignOut).toHaveBeenCalledTimes(1)

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'ClearExpired' }))
    expect(screen.getByTestId('sessionExpired')).toHaveTextContent('false')
  })

  it('returns error from authClient.signIn.email without calling /auth/me', async () => {
    const user = userEvent.setup()
    mockSignInEmail.mockResolvedValueOnce({
      data: null,
      error: { message: 'Credenciales inválidas' },
    } as never)

    const onLoginResult = vi.fn()
    render(
      <AuthProvider>
        <AuthProbe onLoginResult={onLoginResult} />
      </AuthProvider>,
    )

    await user.click(screen.getByRole('button', { name: 'Login' }))

    await waitFor(() => {
      expect(onLoginResult).toHaveBeenCalledWith({
        success: false,
        error: 'Credenciales inválidas',
      })
    })
    expect(mockApiGet).not.toHaveBeenCalled()
  })

  it('rolls back login and calls signOut when /auth/me rejects during login', async () => {
    const user = userEvent.setup()
    mockSignInEmail.mockResolvedValueOnce({
      data: { user: { id: 'ba-admin', email: 'admin@merki.app', role: 'admin' }, token: 'tok-123' },
      error: null,
    } as never)
    mockApiGet.mockRejectedValueOnce(new Error('No autorizado en backend'))
    mockSignOut.mockResolvedValueOnce({} as never)

    const onLoginResult = vi.fn()
    render(
      <AuthProvider>
        <AuthProbe onLoginResult={onLoginResult} />
      </AuthProvider>,
    )

    await user.click(screen.getByRole('button', { name: 'Login' }))

    await waitFor(() => {
      expect(onLoginResult).toHaveBeenCalledWith({
        success: false,
        error: 'No autorizado en backend',
      })
    })
    expect(mockSignOut).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('authenticated')).toHaveTextContent('false')
  })
})

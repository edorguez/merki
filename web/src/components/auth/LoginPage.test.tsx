import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../../hooks/auth/useAuth'
import { LoginPage } from './LoginPage'

vi.mock('../../hooks/auth/useAuth', () => ({
  useAuth: vi.fn(),
}))

const mockUseAuth = vi.mocked(useAuth)

function makeAuth(overrides: Partial<ReturnType<typeof useAuth>> = {}): ReturnType<typeof useAuth> {
  return {
    isAuthenticated: false,
    email: null,
    role: null,
    userId: null,
    token: null,
    loading: false,
    sessionExpired: false,
    clearSessionExpired: vi.fn(),
    login: vi.fn().mockResolvedValue({ success: true }),
    logout: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  }
}

function renderLogin(initialEntry: string | { pathname: string; state?: unknown } = '/login') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/admin/payments" element={<div>Payments Destination</div>} />
        <Route path="/admin/custom" element={<div>Custom Destination</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('submits credentials via accessible inputs and redirects to location.state.from', async () => {
    const user = userEvent.setup()
    const auth = makeAuth()
    mockUseAuth.mockReturnValue(auth)

    renderLogin({ pathname: '/login', state: { from: '/admin/custom' } })

    await user.type(screen.getByLabelText('Correo electrónico'), 'admin@merki.app')
    await user.type(screen.getByLabelText('Contraseña'), 'supersecret')
    await user.click(screen.getByRole('button', { name: /Ingresar/i }))

    expect(auth.login).toHaveBeenCalledWith('admin@merki.app', 'supersecret')
    expect(await screen.findByText('Custom Destination')).toBeInTheDocument()
  })

  it.each(['//evil.com', 'https://evil.com', '/login'])(
    'falls back to /admin/payments when location.state.from is unsafe (%s)',
    async (unsafeFrom) => {
      const user = userEvent.setup()
      const auth = makeAuth()
      mockUseAuth.mockReturnValue(auth)

      renderLogin({ pathname: '/login', state: { from: unsafeFrom } })

      await user.type(screen.getByLabelText('Correo electrónico'), 'admin@merki.app')
      await user.type(screen.getByLabelText('Contraseña'), 'supersecret')
      await user.click(screen.getByRole('button', { name: /Ingresar/i }))

      expect(auth.login).toHaveBeenCalledWith('admin@merki.app', 'supersecret')
      expect(await screen.findByText('Payments Destination')).toBeInTheDocument()
    },
  )

  it('displays error and re-enables submit button when login throws', async () => {
    const user = userEvent.setup()
    const auth = makeAuth({
      login: vi.fn().mockRejectedValueOnce(new Error('Fallo inesperado')),
    })
    mockUseAuth.mockReturnValue(auth)

    renderLogin()

    await user.type(screen.getByLabelText('Correo electrónico'), 'admin@merki.app')
    await user.type(screen.getByLabelText('Contraseña'), 'badpass')
    await user.click(screen.getByRole('button', { name: /Ingresar/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo inesperado')
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Ingresar/i })).toBeEnabled()
    })
  })

  it('displays error when login returns { success: false }', async () => {
    const user = userEvent.setup()
    const auth = makeAuth({
      login: vi.fn().mockResolvedValueOnce({ success: false, error: 'Credenciales inválidas' }),
    })
    mockUseAuth.mockReturnValue(auth)

    renderLogin()

    await user.type(screen.getByLabelText('Correo electrónico'), 'admin@merki.app')
    await user.type(screen.getByLabelText('Contraseña'), 'wrong')
    await user.click(screen.getByRole('button', { name: /Ingresar/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Credenciales inválidas')
  })

  it('redirects already-authenticated admins away from /login', () => {
    mockUseAuth.mockReturnValue(makeAuth({ isAuthenticated: true, loading: false }))

    renderLogin()

    expect(screen.getByText('Payments Destination')).toBeInTheDocument()
  })

  it('shows session-expired alert when sessionExpired is true', () => {
    mockUseAuth.mockReturnValue(makeAuth({ sessionExpired: true }))

    renderLogin()

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Tu sesión expiró o no tienes permisos. Inicia sesión nuevamente.',
    )
  })
})

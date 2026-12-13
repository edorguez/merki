import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/auth/useAuth'
import { loginContent } from '../../constants/auth/content'
import { brandAssets } from '../../constants/home/content'
import { MaterialIcon } from '../shared/MaterialIcon'
import styles from './LoginPage.module.scss'

const SESSION_EXPIRED_MESSAGE = 'Tu sesión expiró o no tienes permisos. Inicia sesión nuevamente.'

function getSafeRedirectPath(from: unknown): string {
  if (
    typeof from === 'string' &&
    from.startsWith('/') &&
    !from.startsWith('//') &&
    from !== '/login'
  ) {
    return from
  }
  return '/admin/payments'
}

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const {
    isAuthenticated,
    loading: authLoading,
    sessionExpired,
    clearSessionExpired,
    login,
  } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const locationState = location.state as { from?: string; sessionExpired?: boolean } | null
  const redirectTo = getSafeRedirectPath(locationState?.from)
  const showSessionExpired = Boolean(sessionExpired || locationState?.sessionExpired)

  if (isAuthenticated && !authLoading) {
    return <Navigate to={redirectTo} replace />
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    clearSessionExpired()
    setLoading(true)

    try {
      const result = await login(email, password)
      if (result.success) {
        navigate(redirectTo, { replace: true })
      } else {
        setError(result.error ?? 'Error al iniciar sesión')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al iniciar sesión')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.blobs} aria-hidden="true">
        <div className={styles.blobGreen} />
        <div className={styles.blobSand} />
      </div>

      <main className={styles.main}>
        <div className={styles.card}>
          <header className={styles.header}>
            <img src={brandAssets.logo} alt={loginContent.brand} width="73" height="28" className={styles.logo} />
            <h1 className={styles.title}>{loginContent.title}</h1>
          </header>

          <form className={styles.form} onSubmit={handleSubmit}>
            <div className={styles.fields}>
              <div className={styles.field}>
                <MaterialIcon name={loginContent.emailIcon} className={styles.fieldIcon} />
                <input
                  className={styles.input}
                  type="email"
                  aria-label="Correo electrónico"
                  placeholder={loginContent.emailLabel}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className={styles.field}>
                <MaterialIcon name={loginContent.passwordIcon} className={styles.fieldIcon} />
                <input
                  className={styles.input}
                  type="password"
                  aria-label="Contraseña"
                  placeholder={loginContent.passwordLabel}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            {showSessionExpired && !error && (
              <p className={styles.error} role="alert">{SESSION_EXPIRED_MESSAGE}</p>
            )}

            {error && <p className={styles.error} role="alert">{error}</p>}

            <div className={styles.actions}>
              <button
                className={styles.submitBtn}
                type="submit"
                disabled={loading}
              >
                {loading ? 'Verificando...' : loginContent.submitText}
                <MaterialIcon name={loginContent.submitIcon} style={{ fontSize: 20 }} />
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  )
}

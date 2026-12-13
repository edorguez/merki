import { useState, useCallback } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Toaster } from 'sonner'
import { useAuth } from '../../hooks/auth/useAuth'
import { HeaderBar } from './HeaderBar'
import { Sidebar } from './Sidebar'
import styles from './AdminLayout.module.scss'

export function AdminLayout() {
  const location = useLocation()
  const { isAuthenticated, loading, logout, sessionExpired } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const handleToggle = useCallback(() => setSidebarOpen((v) => !v), [])
  const handleClose = useCallback(() => setSidebarOpen(false), [])

  if (loading) {
    return (
      <div className={styles.loading}>
        <span className={styles.spinner} aria-hidden="true" />
        <span>Verificando sesión...</span>
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        state={{ from: location.pathname, sessionExpired }}
        replace
      />
    )
  }

  return (
    <div className={styles.layout}>
      {sidebarOpen && <div className={styles.backdrop} onClick={handleClose} />}
      <Sidebar onLogout={logout} isOpen={sidebarOpen} onClose={handleClose} />
      <main className={styles.content}>
        <HeaderBar onToggle={handleToggle} />
        <Toaster position="top-right" richColors />
        <Outlet />
      </main>
    </div>
  )
}

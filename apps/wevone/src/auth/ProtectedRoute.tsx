import { useEffect, useRef, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from './useAuth'
import type { UserRole } from './api'

export function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: ReactNode
  allowedRoles?: UserRole[]
}) {
  const { user, status, authError, refresh } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const redirectedTo = useRef<string | null>(null)

  const redirectTarget = status !== 'ready'
    ? null
    : !user
      ? '/login'
      : location.pathname === '/change-password'
        ? user.mustChangePassword ? null : '/portal'
        : user.mustChangePassword ? '/change-password' : null

  useEffect(() => {
    if (!redirectTarget || redirectedTo.current === redirectTarget) return

    redirectedTo.current = redirectTarget
    navigate(redirectTarget, {
      replace: true,
      ...(redirectTarget === '/login' ? { state: { from: location.pathname } } : {}),
    })
  }, [location.pathname, navigate, redirectTarget])

  if (status === 'loading') {
    return (
      <div aria-live="polite" className="inner-page">
        <div className="auth-status-card" role="status">Checking your sign-in…</div>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="inner-page">
        <div className="auth-status-card" role="alert">
          <h1>We couldn’t verify your account.</h1>
          <p>{authError}</p>
          <button className="button button-outline" onClick={() => void refresh()} type="button">
            Try again
          </button>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div aria-live="polite" className="inner-page">
        <div className="auth-status-card" role="status">Opening sign in…</div>
      </div>
    )
  }

  if (redirectTarget) {
    return (
      <div aria-live="polite" className="inner-page">
        <div className="auth-status-card" role="status">Opening the required page…</div>
      </div>
    )
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="inner-page">
        <div className="auth-status-card" role="alert">
          <h1>This page isn’t available for your account.</h1>
          <p>Your account doesn’t have permission to access this area.</p>
          <Link className="button button-primary" to="/portal">Go to your account</Link>
        </div>
      </div>
    )
  }

  return children
}

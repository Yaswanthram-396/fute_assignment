import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'
import { ROLE_HOME, type Role } from './types'

// Frontend guard for user experience only. The API enforces the same rules.
export function ProtectedRoute({ roles }: { roles: Role[] }) {
  const { user, status } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <FullPageMessage text="Loading…" />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (!roles.includes(user.role)) return <Navigate to="/forbidden" replace />
  return <Outlet />
}

// Sends "/" to the right dashboard for the signed-in role.
export function HomeRedirect() {
  const { user, status } = useAuth()
  if (status === 'loading') return <FullPageMessage text="Loading…" />
  return <Navigate to={user ? ROLE_HOME[user.role] : '/login'} replace />
}

function FullPageMessage({ text }: { text: string }) {
  return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">{text}</div>
}

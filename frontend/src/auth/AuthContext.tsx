import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { loginRequest, logoutRequest, refreshSession, setSessionExpiredHandler } from '../api/client'
import type { SessionUser } from './types'

type Status = 'loading' | 'authenticated' | 'unauthenticated'

interface AuthState {
  user: SessionUser | null
  status: Status
  login: (email: string, password: string) => Promise<SessionUser>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null)
  const [status, setStatus] = useState<Status>('loading')

  // On first load, try to restore the session from the httpOnly refresh cookie.
  useEffect(() => {
    let cancelled = false
    refreshSession()
      .then((s) => {
        if (cancelled) return
        setUser(s.user)
        setStatus('authenticated')
      })
      .catch(() => {
        if (cancelled) return
        setStatus('unauthenticated')
      })
    return () => {
      cancelled = true
    }
  }, [])

  // If a request discovers the session is dead, drop back to the login page.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null)
      setStatus('unauthenticated')
    })
    return () => setSessionExpiredHandler(null)
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const s = await loginRequest(email, password)
    setUser(s.user)
    setStatus('authenticated')
    return s.user
  }, [])

  const logout = useCallback(async () => {
    try {
      await logoutRequest()
    } finally {
      setUser(null)
      setStatus('unauthenticated')
    }
  }, [])

  const value = useMemo(() => ({ user, status, login, logout }), [user, status, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

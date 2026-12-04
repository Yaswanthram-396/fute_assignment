import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
} from '../api/notifications'
import { useAuth } from '../auth/AuthContext'
import type { Role } from '../auth/types'

interface NotificationsValue {
  items: AppNotification[]
  unreadCount: number
  loading: boolean
  error: boolean
  refresh: () => Promise<void>
  markRead: (id: string) => Promise<void>
  markAllRead: () => Promise<void>
}

const NotificationsContext = createContext<NotificationsValue | null>(null)
const POLL_MS = 60_000 // plain polling is enough here; no WebSockets needed

// One shared copy of the user's notifications, used by the bell in the top bar
// and by the Notifications page. Re-fetched every minute and when the tab regains focus.
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [items, setItems] = useState<AppNotification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const r = await listNotifications({ limit: 50 })
      setItems(r.items)
      setUnreadCount(r.unreadCount)
      setError(false)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!user) return
    void refresh()
    const timer = setInterval(() => void refresh(), POLL_MS)
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [user, refresh])

  const markRead = useCallback(
    async (id: string) => {
      // Update the screen first, then tell the server; undo by re-fetching on failure.
      setItems((list) => list.map((n) => (n.id === id && !n.isRead ? { ...n, isRead: true } : n)))
      setUnreadCount((c) => Math.max(0, c - (items.find((n) => n.id === id && !n.isRead) ? 1 : 0)))
      try {
        await markNotificationRead(id)
      } catch {
        await refresh()
      }
    },
    [items, refresh],
  )

  const markAllRead = useCallback(async () => {
    setItems((list) => list.map((n) => ({ ...n, isRead: true })))
    setUnreadCount(0)
    try {
      await markAllNotificationsRead()
    } catch {
      await refresh()
    }
  }, [refresh])

  const value = useMemo(
    () => ({ items, unreadCount, loading, error, refresh, markRead, markAllRead }),
    [items, unreadCount, loading, error, refresh, markRead, markAllRead],
  )
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext)
  if (!ctx) throw new Error('useNotifications must be used inside <NotificationsProvider>')
  return ctx
}

// Where clicking a notification should take each role.
export function notificationLink(role: Role, n: AppNotification): string {
  if (role === 'MARKETING') return `/marketing/changes?change=${n.change.id}`
  if (role === 'REVIEWER') return `/reviewer/reviews/${n.change.id}`
  return `/projects/${n.change.project.id}`
}

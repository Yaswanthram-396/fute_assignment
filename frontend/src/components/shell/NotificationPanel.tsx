import { Bell, BellOff, CheckCheck } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { timeAgo } from '../../lib/format'
import { useDismiss } from '../../lib/useDismiss'
import { notificationLink, useNotifications } from '../../notifications/NotificationsContext'
import { EmptyState } from '../ui/feedback'

// The bell in the top bar: unread count plus a dropdown of the latest notifications.
export function NotificationPanel() {
  const { user } = useAuth()
  const { items, unreadCount, loading, markRead, markAllRead } = useNotifications()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(ref, open, close)

  if (!user) return null
  const latest = items.slice(0, 6)

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="true"
        className="relative flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-soft hover:text-ink"
      >
        <Bell className="size-[18px]" aria-hidden />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-4 text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 z-50 rounded-xl border border-line bg-surface shadow-pop sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-96">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-sm font-semibold">Notifications</h2>
            <button
              onClick={() => void markAllRead()}
              disabled={unreadCount === 0}
              className="inline-flex items-center gap-1 rounded text-xs font-medium text-brand hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline"
            >
              <CheckCheck className="size-3.5" aria-hidden /> Mark all as read
            </button>
          </div>

          {loading ? (
            <p className="px-4 py-6 text-sm text-muted">Loading…</p>
          ) : latest.length === 0 ? (
            <EmptyState icon={BellOff} title="You're all caught up">
              When a change that affects your team is approved, you'll be told here.
            </EmptyState>
          ) : (
            <ul className="max-h-96 divide-y divide-line overflow-y-auto scroll-thin">
              {latest.map((n) => (
                <li key={n.id}>
                  <button
                    onClick={() => {
                      void markRead(n.id)
                      setOpen(false)
                      navigate(notificationLink(user.role, n))
                    }}
                    className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-soft/60"
                  >
                    <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.isRead ? 'bg-transparent' : 'bg-accent'}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm ${n.isRead ? 'text-muted' : 'font-medium text-ink'}`}>{n.message}</span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {n.isRead ? '' : 'Unread · '}
                        {timeAgo(n.createdAt)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="border-t border-line px-4 py-2.5 text-center">
            <Link to="/notifications" onClick={close} className="text-xs font-medium text-brand hover:underline">
              View all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}

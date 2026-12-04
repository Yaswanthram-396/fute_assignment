import { BellOff, CheckCheck } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { Badge } from '../components/Badge'
import { DEPARTMENT_LABEL } from '../components/ChangeComparison'
import { Button } from '../components/ui/Button'
import { Alert, EmptyState, ListSkeleton } from '../components/ui/feedback'
import { PageHeader, Section } from '../components/ui/PageHeader'
import { formatDateTime, timeAgo } from '../lib/format'
import { notificationLink, useNotifications } from '../notifications/NotificationsContext'

// Everything addressed to the signed-in user. Same data as the bell, with room to read it.
export function NotificationsPage() {
  const { user } = useAuth()
  const { items, unreadCount, loading, error, markRead, markAllRead } = useNotifications()
  const [onlyUnread, setOnlyUnread] = useState(false)
  if (!user) return null

  const shown = onlyUnread ? items.filter((n) => !n.isRead) : items

  return (
    <>
      <PageHeader
        title="Notifications"
        description="You're told here when a change that affects your team is approved, or when a reviewer decides your update."
        actions={
          <Button variant="secondary" icon={<CheckCheck className="size-4" />} disabled={unreadCount === 0} onClick={() => void markAllRead()}>
            Mark all as read
          </Button>
        }
      />

      {error && (
        <div className="mb-4">
          <Alert>Could not refresh your notifications. Showing what was loaded last.</Alert>
        </div>
      )}

      <Section flush>
        <div role="tablist" aria-label="Filter" className="flex gap-1 border-b border-line px-3 pt-2">
          {[
            { label: 'All', value: false, count: items.length },
            { label: 'Unread', value: true, count: unreadCount },
          ].map((t) => (
            <button
              key={t.label}
              role="tab"
              aria-selected={onlyUnread === t.value}
              onClick={() => setOnlyUnread(t.value)}
              className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors sm:px-4 ${
                onlyUnread === t.value ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              {t.label}
              <span className={`rounded-full px-2 py-0.5 text-xs ${onlyUnread === t.value ? 'bg-sage-soft text-brand' : 'bg-soft text-muted'}`}>{t.count}</span>
            </button>
          ))}
        </div>

        {loading ? (
          <ListSkeleton rows={4} />
        ) : shown.length === 0 ? (
          <EmptyState icon={BellOff} title={onlyUnread ? 'No unread notifications' : 'No notifications yet'}>
            {onlyUnread ? "You've read everything." : 'When a change that affects your team is approved, a notification will appear here.'}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((n) => (
              <li key={n.id} className={`flex items-start gap-3 px-5 py-4 ${n.isRead ? '' : 'bg-soft/50'}`}>
                <span className={`mt-2 size-2 shrink-0 rounded-full ${n.isRead ? 'bg-line' : 'bg-accent'}`} aria-label={n.isRead ? 'Read' : 'Unread'} />
                <div className="min-w-0 flex-1">
                  <p className={`text-sm ${n.isRead ? 'text-muted' : 'font-medium text-ink'}`}>{n.message}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                    {user.role !== 'DESIGNER' && <Badge tone="blue">{DEPARTMENT_LABEL[n.change.affectedDepartment]}</Badge>}
                    <span title={formatDateTime(n.createdAt)}>{timeAgo(n.createdAt)}</span>
                    <Link
                      to={notificationLink(user.role, n)}
                      onClick={() => void markRead(n.id)}
                      className="font-medium text-brand hover:underline"
                    >
                      {user.role === 'DESIGNER' ? 'Open project' : user.role === 'REVIEWER' ? 'Open reviews' : 'View change'}
                    </Link>
                  </div>
                </div>
                {!n.isRead && (
                  <Button variant="ghost" size="sm" onClick={() => void markRead(n.id)}>
                    Mark as read
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  )
}

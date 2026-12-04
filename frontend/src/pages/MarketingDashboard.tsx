import { ArrowRight, BellOff, CheckCheck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/client'
import { listApprovedChanges, type ApprovedChange } from '../api/reviews'
import { useAuth } from '../auth/AuthContext'
import { AccessCheck } from '../components/AccessCheck'
import { Badge } from '../components/Badge'
import { DEPARTMENT_LABEL } from '../components/ChangeComparison'
import { buttonClass } from '../components/ui/Button'
import { Alert, EmptyState, ListSkeleton } from '../components/ui/feedback'
import { PageHeader, Section } from '../components/ui/PageHeader'
import { StatStrip } from '../components/ui/StatStrip'
import { formatDate, timeAgo } from '../lib/format'
import { notificationLink, useNotifications } from '../notifications/NotificationsContext'

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

// Marketing overview. Everything here is computed from the approved-change feed
// (which the server restricts to APPROVED changes of this organisation) and the
// user's own notifications.
export function MarketingDashboard() {
  const { user } = useAuth()
  const { items: notifications, unreadCount, loading: notifLoading, markRead } = useNotifications()
  const [changes, setChanges] = useState<ApprovedChange[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    listApprovedChanges()
      .then(setChanges)
      .catch((e) => setError(errorMessage(e, 'Could not load approved changes')))
  }, [])

  const stats = useMemo(() => {
    if (!changes) return null
    const recent = changes.filter((c) => c.approvedAt && Date.now() - new Date(c.approvedAt).getTime() < WEEK_MS).length
    const byDepartment = new Map<string, number>()
    const byProject = new Map<string, { name: string; count: number; latest: string }>()
    for (const c of changes) {
      byDepartment.set(c.affectedDepartment, (byDepartment.get(c.affectedDepartment) ?? 0) + 1)
      const p = byProject.get(c.project.id) ?? { name: c.project.name, count: 0, latest: '' }
      p.count += 1
      if ((c.approvedAt ?? '') > p.latest) p.latest = c.approvedAt ?? ''
      byProject.set(c.project.id, p)
    }
    return {
      recent,
      departments: [...byDepartment.entries()].sort((a, b) => b[1] - a[1]),
      projects: [...byProject.entries()].sort((a, b) => b[1].latest.localeCompare(a[1].latest)),
    }
  }, [changes])

  return (
    <>
      <PageHeader
        title="Overview"
        description={`Approved project changes for ${user?.organisation.name}, and what they mean for Marketing and Sales.`}
        actions={
          <Link to="/marketing/changes" className={buttonClass()}>
            All approved changes <ArrowRight className="size-4" aria-hidden />
          </Link>
        }
      />

      <div className="space-y-6">
        {error && <Alert>{error}</Alert>}

        <StatStrip
          loading={!changes && !error}
          stats={[
            { label: 'Approved changes', value: changes?.length ?? 0 },
            { label: 'Approved in last 7 days', value: stats?.recent ?? 0 },
            { label: 'Projects with updates', value: stats?.projects.length ?? 0 },
            { label: 'Unread notifications', value: unreadCount, tone: 'accent' },
          ]}
        />

        <div className="grid gap-6 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <Section
              flush
              title="Latest approved changes"
              actions={
                <Link to="/marketing/changes" className="text-xs font-medium text-brand hover:underline">
                  View all
                </Link>
              }
            >
              {!changes ? (
                <ListSkeleton rows={3} />
              ) : changes.length === 0 ? (
                <EmptyState icon={CheckCheck} title="No approved changes yet">
                  When a reviewer approves a change to a project document, it will appear here with its business impact and suggested action.
                </EmptyState>
              ) : (
                <ul className="divide-y divide-line">
                  {changes.slice(0, 5).map((c) => (
                    <li key={c.id}>
                      <Link to={`/marketing/changes?change=${c.id}`} className="block px-5 py-4 transition-colors hover:bg-soft/50">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-medium">
                            {c.project.name}: {c.fieldName}
                          </span>
                          <Badge tone="blue">{DEPARTMENT_LABEL[c.affectedDepartment]}</Badge>
                        </div>
                        <p className="mt-1 text-sm">
                          <span className="text-muted line-through decoration-muted/40">{c.oldValue ?? '—'}</span>
                          <span className="mx-1.5 text-sage">→</span>
                          <span className="font-medium text-brand">{c.newValue ?? '—'}</span>
                        </p>
                        <p className="mt-1 line-clamp-2 text-xs text-muted">{c.suggestedAction}</p>
                        {c.approvedAt && <p className="mt-1.5 text-xs text-muted">Approved {timeAgo(c.approvedAt)}</p>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>

          <div className="lg:col-span-2">
            <Section
              flush
              title="Recent notifications"
              actions={
                <Link to="/notifications" className="text-xs font-medium text-brand hover:underline">
                  View all
                </Link>
              }
            >
              {notifLoading ? (
                <ListSkeleton rows={3} />
              ) : notifications.length === 0 ? (
                <EmptyState icon={BellOff} title="No notifications yet">
                  You'll be notified here when a change affecting Marketing or Sales is approved.
                </EmptyState>
              ) : (
                <ul className="divide-y divide-line">
                  {notifications.slice(0, 5).map((n) => (
                    <li key={n.id}>
                      <Link
                        to={notificationLink('MARKETING', n)}
                        onClick={() => void markRead(n.id)}
                        className="flex gap-3 px-5 py-3.5 transition-colors hover:bg-soft/50"
                      >
                        <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.isRead ? 'bg-transparent' : 'bg-accent'}`} aria-hidden />
                        <span className="min-w-0">
                          <span className={`block text-sm ${n.isRead ? 'text-muted' : 'font-medium'}`}>{n.message}</span>
                          <span className="block text-xs text-muted">{timeAgo(n.createdAt)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </div>

        {stats && changes && changes.length > 0 && (
          <div className="grid gap-6 md:grid-cols-2">
            <Section title="By department" description="Approved changes by the department they affect">
              <ul className="space-y-3">
                {stats.departments.map(([dept, count]) => (
                  <li key={dept}>
                    <div className="flex items-center justify-between text-sm">
                      <span>{DEPARTMENT_LABEL[dept as keyof typeof DEPARTMENT_LABEL]}</span>
                      <span className="tabular-nums text-muted">{count}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                      <div className="h-full rounded-full bg-sage" style={{ width: `${(count / changes.length) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
            <Section title="Recent project updates" description="Projects with approved changes, newest first">
              <ul className="divide-y divide-line">
                {stats.projects.slice(0, 5).map(([id, p]) => (
                  <li key={id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <Link to={`/marketing/changes?project=${id}`} className="min-w-0 truncate text-sm font-medium hover:text-brand">
                      {p.name}
                    </Link>
                    <span className="shrink-0 text-xs text-muted">
                      {p.count} {p.count === 1 ? 'change' : 'changes'} · {p.latest ? formatDate(p.latest) : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          </div>
        )}

        <AccessCheck />
      </div>
    </>
  )
}

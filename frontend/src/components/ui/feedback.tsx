import { AlertCircle, CheckCircle2, Info, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

// A friendly, useful empty state: what is missing and what the user can do next.
export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="flex size-11 items-center justify-center rounded-full bg-soft text-sage">
        <Icon className="size-5" aria-hidden />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-ink">{title}</h3>
      {children && <p className="mt-1 max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton h-4 ${className}`} aria-hidden />
}

// Placeholder rows while a list loads. Announced once as "Loading".
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="divide-y divide-line">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <Skeleton className="h-4 w-1/4" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="hidden h-4 w-24 sm:block" />
        </div>
      ))}
    </div>
  )
}

const ALERT = {
  error: { cls: 'border-danger/25 bg-danger-soft text-danger', Icon: AlertCircle, role: 'alert' as const },
  success: { cls: 'border-sage/40 bg-sage-soft text-brand', Icon: CheckCircle2, role: 'status' as const },
  info: { cls: 'border-line bg-soft text-ink', Icon: Info, role: 'status' as const },
}

// Inline message for errors that belong to a section (toasts are for one-off feedback).
export function Alert({ tone = 'error', title, children }: { tone?: keyof typeof ALERT; title?: string; children?: ReactNode }) {
  const { cls, Icon, role } = ALERT[tone]
  return (
    <div role={role} className={`flex gap-3 rounded-lg border px-4 py-3 text-sm ${cls}`}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}
      </div>
    </div>
  )
}

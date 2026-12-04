import { History } from 'lucide-react'
import type { DecisionEntry } from '../api/projects'
import { formatDateTime, initials } from '../lib/format'
import { Badge } from './Badge'
import { Section } from './ui/PageHeader'

// Read-only audit trail. There is deliberately no edit or delete control.
export function DecisionHistory({ history }: { history: DecisionEntry[] }) {
  return (
    <Section title="Decision history" description="Recorded permanently. Decisions cannot be edited.">
      {history.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <History className="size-4 text-sage" aria-hidden /> No decision has been made yet.
        </p>
      ) : (
        <ul className="space-y-4">
          {history.map((h, i) => (
            <li key={h.id ?? i} className="flex gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sage-soft text-xs font-semibold text-brand">
                {initials(h.reviewer.name)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{h.reviewer.name}</span>
                  <Badge tone={h.decision === 'APPROVED' ? 'green' : 'red'}>{h.decision === 'APPROVED' ? 'Approved' : 'Rejected'}</Badge>
                </div>
                <p className="text-xs text-muted">{formatDateTime(h.createdAt)}</p>
                <p className="mt-1.5 text-sm text-ink">{h.comment ? h.comment : <span className="text-muted">No comment left.</span>}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

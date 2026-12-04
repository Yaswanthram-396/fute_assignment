import type { DecisionEntry } from '../api/projects'
import { formatDateTime } from '../lib/format'
import { Badge } from './Badge'

// Read-only audit trail. There is deliberately no edit or delete control.
export function DecisionHistory({ history }: { history: DecisionEntry[] }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5" aria-label="Decision history">
      <h2 className="text-sm font-semibold">Decision history</h2>
      {history.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">No decision has been made yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100">
          {history.map((h, i) => (
            <li key={h.id ?? i} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge tone={h.decision === 'APPROVED' ? 'green' : 'red'}>
                  {h.decision === 'APPROVED' ? 'Approved' : 'Rejected'}
                </Badge>
                <span className="font-medium">{h.reviewer.name}</span>
                <span className="text-slate-500">{formatDateTime(h.createdAt)}</span>
              </div>
              <p className="mt-2 text-sm text-slate-700">
                {h.comment ? h.comment : <span className="text-slate-400">No comment left.</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

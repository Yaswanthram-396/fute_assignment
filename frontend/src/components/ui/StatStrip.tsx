import type { ReactNode } from 'react'

export interface Stat {
  label: string
  value: ReactNode
  hint?: string
  tone?: 'default' | 'accent'
}

// A single quiet row of real numbers, separated by hairlines. Deliberately not a
// grid of separate cards.
export function StatStrip({ stats, loading = false }: { stats: Stat[]; loading?: boolean }) {
  return (
    <dl className="grid grid-cols-2 divide-line rounded-xl border border-line bg-surface shadow-card sm:grid-cols-4 sm:divide-x [&>div]:border-line max-sm:[&>div:nth-child(n+3)]:border-t max-sm:[&>div:nth-child(even)]:border-l">
      {stats.map((s) => (
        <div key={s.label} className="px-5 py-4">
          <dt className="text-xs text-muted">{s.label}</dt>
          <dd className={`mt-1 text-2xl font-semibold tabular-nums ${s.tone === 'accent' && !loading ? 'text-accent-ink' : 'text-ink'}`}>
            {loading ? <span className="skeleton inline-block h-7 w-10 align-middle" /> : s.value}
          </dd>
          {s.hint && <p className="mt-0.5 text-xs text-muted">{s.hint}</p>}
        </div>
      ))}
    </dl>
  )
}

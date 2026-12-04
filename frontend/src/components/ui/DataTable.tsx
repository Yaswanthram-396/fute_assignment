import type { ReactNode } from 'react'
import { ListSkeleton } from './feedback'

export interface Column<T> {
  key: string
  header: string
  cell: (row: T) => ReactNode
  /** On small screens the row becomes a card; the primary column is its heading. */
  primary?: boolean
  className?: string
  align?: 'right'
}

// A table on tablet and up; stacked cards on phones, so nothing scrolls sideways.
// Each column is described once and rendered both ways.
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  empty,
  label,
}: {
  columns: Column<T>[]
  rows: T[] | null
  rowKey: (row: T) => string
  loading?: boolean
  empty: ReactNode
  label: string
}) {
  if (loading || rows === null) return <ListSkeleton />
  if (rows.length === 0) return <>{empty}</>

  const primary = columns.find((c) => c.primary) ?? columns[0]
  const others = columns.filter((c) => c !== primary && c.header)
  const actions = columns.filter((c) => c !== primary && !c.header) // header-less columns hold row actions

  return (
    <>
      <div className="scroll-thin hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm" aria-label={label}>
          <thead>
            <tr className="border-b border-line bg-soft/60 text-xs font-medium text-muted">
              {columns.map((c) => (
                <th key={c.key} scope="col" className={`px-4 py-2.5 font-medium first:pl-5 last:pr-5 ${c.align === 'right' ? 'text-right' : ''}`}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr key={rowKey(row)} className="transition-colors hover:bg-soft/50">
                {columns.map((c) => (
                  <td key={c.key} className={`px-4 py-3 align-middle first:pl-5 last:pr-5 ${c.align === 'right' ? 'text-right' : ''} ${c.className ?? ''}`}>
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-line md:hidden" aria-label={label}>
        {rows.map((row) => (
          <li key={rowKey(row)} className="space-y-2 px-4 py-4">
            <div className="font-medium">{primary.cell(row)}</div>
            <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1.5 text-sm">
              {others.map((c) => (
                <div key={c.key} className="contents">
                  <dt className="text-xs text-muted">{c.header}</dt>
                  <dd className="min-w-0">{c.cell(row)}</dd>
                </div>
              ))}
            </dl>
            {actions.length > 0 && <div className="flex gap-2 pt-1">{actions.map((c) => <div key={c.key}>{c.cell(row)}</div>)}</div>}
          </li>
        ))}
      </ul>
    </>
  )
}

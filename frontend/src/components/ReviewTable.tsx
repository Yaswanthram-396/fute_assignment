import { ClipboardCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Department } from '../api/projects'
import type { ReviewListItem } from '../api/reviews'
import { formatDate } from '../lib/format'
import { Badge } from './Badge'
import { DEPARTMENT_LABEL } from './ChangeComparison'
import { StatusBadge } from './StatusBadge'
import { buttonClass } from './ui/Button'
import { DataTable, type Column } from './ui/DataTable'
import { EmptyState } from './ui/feedback'

export const DEPARTMENT_OPTIONS = (Object.keys(DEPARTMENT_LABEL) as Department[]).map((value) => ({ value, label: DEPARTMENT_LABEL[value] }))

// The review list used by the Reviewer overview and the Reviews screen.
export function ReviewTable({
  items,
  emptyTitle,
  emptyText,
}: {
  items: ReviewListItem[] | null
  emptyTitle: string
  emptyText: string
}) {
  const columns: Column<ReviewListItem>[] = [
    {
      key: 'change',
      header: 'Change',
      primary: true,
      cell: (i) => (
        <Link to={`/reviewer/reviews/${i.id}`} className="group block min-w-0">
          <span className="block truncate font-medium text-ink group-hover:text-brand">{i.fieldName}</span>
          <span className="block truncate text-xs text-muted">
            {i.project.name} · v{i.oldVersion} → v{i.newVersion}
          </span>
        </Link>
      ),
    },
    {
      key: 'values',
      header: 'Old → New',
      cell: (i) => (
        <span className="block min-w-0 text-sm">
          <span className="text-muted line-through decoration-muted/40">{i.oldValue ?? '—'}</span>
          <span className="mx-1.5 text-sage">→</span>
          <span className="font-medium text-brand">{i.newValue ?? '—'}</span>
        </span>
      ),
    },
    { key: 'dept', header: 'Department', cell: (i) => <Badge tone="blue">{DEPARTMENT_LABEL[i.affectedDepartment]}</Badge> },
    { key: 'date', header: 'Compared', cell: (i) => <span className="whitespace-nowrap text-muted">{formatDate(i.comparisonDate)}</span> },
    { key: 'status', header: 'Status', cell: (i) => <StatusBadge status={i.status} /> },
    {
      key: 'open',
      header: '',
      align: 'right',
      cell: (i) => (
        <Link to={`/reviewer/reviews/${i.id}`} className={buttonClass({ variant: i.status === 'PENDING' ? 'primary' : 'secondary', size: 'sm' })}>
          {i.status === 'PENDING' ? 'Review' : 'View'}
        </Link>
      ),
    },
  ]
  return (
    <DataTable
      label="Changes"
      columns={columns}
      rows={items}
      rowKey={(i) => i.id}
      empty={
        <EmptyState icon={ClipboardCheck} title={emptyTitle}>
          {emptyText}
        </EmptyState>
      }
    />
  )
}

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
// One row is one whole project update (v1 → v2), approved or rejected as a unit.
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
      key: 'update',
      header: 'Project update',
      primary: true,
      cell: (i) => (
        <Link to={`/reviewer/reviews/${i.id}`} className="group block min-w-0">
          <span className="block truncate font-medium text-ink group-hover:text-brand">{i.project.name}</span>
          <span className="block truncate text-xs text-muted">
            v{i.oldVersion} → v{i.newVersion} · started by {i.createdBy.name}
          </span>
        </Link>
      ),
    },
    {
      key: 'changes',
      header: 'Changes',
      cell: (i) => (
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="tabular-nums">{i.changeCount}</span>
          {i.departments.map((d) => (
            <Badge key={d} tone="blue">
              {DEPARTMENT_LABEL[d]}
            </Badge>
          ))}
        </span>
      ),
    },
    { key: 'date', header: 'Compared', cell: (i) => <span className="whitespace-nowrap text-muted">{formatDate(i.createdAt)}</span> },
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
      label="Project updates"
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

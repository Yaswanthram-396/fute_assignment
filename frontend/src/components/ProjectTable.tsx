import { ArrowRight, Building2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Project } from '../api/projects'
import { timeAgo } from '../lib/format'
import { Badge } from './Badge'
import { StatusBadge } from './StatusBadge'
import { buttonClass } from './ui/Button'
import { DataTable, type Column } from './ui/DataTable'
import { EmptyState } from './ui/feedback'

// A short, stable reference derived from the real project id (not an invented field).
export const projectRef = (id: string) => `PRJ-${id.slice(0, 6).toUpperCase()}`

// Shared by the Projects page and the Designer overview.
export function ProjectTable({
  projects,
  emptyAction,
  filtered = false,
}: {
  projects: Project[] | null
  emptyAction?: React.ReactNode
  filtered?: boolean
}) {
  const columns: Column<Project>[] = [
    {
      key: 'name',
      header: 'Project',
      primary: true,
      cell: (p) => (
        <Link to={`/projects/${p.id}`} className="group block min-w-0">
          <span className="block truncate font-medium text-ink group-hover:text-brand">{p.name}</span>
          <span className="block truncate text-xs text-muted">
            {projectRef(p.id)}
            {p.description ? ` · ${p.description}` : ''}
          </span>
        </Link>
      ),
    },
    {
      key: 'version',
      header: 'Latest version',
      cell: (p) => (p.latestVersion ? <Badge tone="blue">v{p.latestVersion}</Badge> : <span className="text-muted">No documents</span>),
    },
    {
      key: 'status',
      header: 'Review status',
      cell: (p) => (p.reviewStatus ? <StatusBadge status={p.reviewStatus} /> : <span className="text-muted">Not compared yet</span>),
    },
    { key: 'docs', header: 'Documents', cell: (p) => <span className="tabular-nums">{p.documentCount}</span> },
    { key: 'updated', header: 'Last updated', cell: (p) => <span className="whitespace-nowrap text-muted">{timeAgo(p.lastUpdated)}</span> },
    {
      key: 'open',
      header: '',
      align: 'right',
      cell: (p) => (
        <Link to={`/projects/${p.id}`} className={buttonClass({ variant: 'secondary', size: 'sm' })}>
          Open <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      ),
    },
  ]

  return (
    <DataTable
      label="Projects"
      columns={columns}
      rows={projects}
      rowKey={(p) => p.id}
      empty={
        <EmptyState icon={Building2} title={filtered ? 'No projects match your search' : 'No projects yet'} action={emptyAction}>
          {filtered ? 'Try a different name.' : 'Projects hold the document versions that get compared. Create one to get started.'}
        </EmptyState>
      }
    />
  )
}

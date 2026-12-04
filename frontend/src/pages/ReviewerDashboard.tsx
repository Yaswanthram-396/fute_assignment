import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/client'
import { listProjects, type ChangeStatus, type Department, type Project } from '../api/projects'
import { listReviews, type ReviewCounts, type ReviewListItem } from '../api/reviews'
import { Badge } from '../components/Badge'
import { ProjectList } from '../components/ProjectList'
import { StatusBadge } from '../components/StatusBadge'
import { formatDateTime } from '../lib/format'
import { AccessProbe } from './RoleDashboard'

const TABS: { status: ChangeStatus; label: string }[] = [
  { status: 'PENDING', label: 'Pending' },
  { status: 'APPROVED', label: 'Approved' },
  { status: 'REJECTED', label: 'Rejected' },
]
const DEPARTMENTS: { value: Department; label: string }[] = [
  { value: 'MARKETING', label: 'Marketing' },
  { value: 'SALES', label: 'Sales' },
  { value: 'OPERATIONS', label: 'Operations' },
  { value: 'UNKNOWN', label: 'Unclear' },
]
const DEPARTMENT_LABEL = Object.fromEntries(DEPARTMENTS.map((d) => [d.value, d.label])) as Record<Department, string>

const field = 'rounded border border-slate-300 bg-white px-2 py-1.5 text-sm'

export function ReviewerDashboard() {
  const [status, setStatus] = useState<ChangeStatus>('PENDING')
  const [projectId, setProjectId] = useState('')
  const [department, setDepartment] = useState<Department | ''>('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const [projects, setProjects] = useState<Project[]>([])
  const [items, setItems] = useState<ReviewListItem[] | null>(null)
  const [counts, setCounts] = useState<ReviewCounts | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    listProjects().then(setProjects).catch(() => setProjects([]))
  }, [])

  useEffect(() => {
    let cancelled = false
    setItems(null)
    listReviews({ status, projectId, department: department || undefined, from, to })
      .then((r) => {
        if (cancelled) return
        setItems(r.items)
        setCounts(r.counts)
        setError(null)
      })
      .catch((e) => !cancelled && setError(errorMessage(e, 'Could not load changes')))
    return () => {
      cancelled = true
    }
  }, [status, projectId, department, from, to])

  const filtered = Boolean(projectId || department || from || to)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Reviewer dashboard</h1>
        <p className="mt-1 text-sm text-slate-600">Review the changes found between document versions, then approve or reject each one.</p>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div role="tablist" className="flex gap-1 border-b border-slate-100 px-3 pt-3">
          {TABS.map((t) => (
            <button
              key={t.status}
              role="tab"
              aria-selected={status === t.status}
              onClick={() => setStatus(t.status)}
              className={`rounded-t px-4 py-2 text-sm font-medium ${
                status === t.status ? 'border-b-2 border-slate-900 text-slate-900' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
              {counts && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs">{counts[t.status]}</span>}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 px-5 py-3 text-sm">
          <label className="flex flex-col gap-1 text-xs text-slate-500">
            Project
            <select className={field} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">All projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-slate-500">
            Department
            <select className={field} value={department} onChange={(e) => setDepartment(e.target.value as Department | '')}>
              <option value="">All departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d.value} value={d.value}>{d.label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-slate-500">
            Compared from
            <input type="date" className={field} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-slate-500">
            Compared to
            <input type="date" className={field} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </label>
          {filtered && (
            <button
              onClick={() => {
                setProjectId('')
                setDepartment('')
                setFrom('')
                setTo('')
              }}
              className="pb-1.5 text-sm text-slate-600 underline"
            >
              Clear filters
            </button>
          )}
        </div>

        {error && <p role="alert" className="px-5 py-4 text-sm text-red-700">{error}</p>}
        {!error && !items && <p className="px-5 py-4 text-sm text-slate-500">Loading…</p>}
        {items && items.length === 0 && (
          <p className="px-5 py-6 text-sm text-slate-500">
            {filtered ? 'No changes match these filters.' : `No ${status.toLowerCase()} changes.`}
          </p>
        )}

        {items && items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2 font-medium">Project</th>
                  <th className="px-3 py-2 font-medium">Field</th>
                  <th className="px-3 py-2 font-medium">Old → New</th>
                  <th className="px-3 py-2 font-medium">Department</th>
                  <th className="px-3 py-2 font-medium">Compared</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-5 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((i) => (
                  <tr key={i.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium">{i.project.name}</td>
                    <td className="px-3 py-3">{i.fieldName}</td>
                    <td className="px-3 py-3">
                      <span className="text-slate-500">{i.oldValue ?? '—'}</span> → <span className="font-medium">{i.newValue ?? '—'}</span>
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone="blue">{DEPARTMENT_LABEL[i.affectedDepartment]}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-slate-600">{formatDateTime(i.comparisonDate)}</td>
                    <td className="px-3 py-3">
                      <StatusBadge status={i.status} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Link to={`/reviewer/changes/${i.id}`} className="font-medium text-slate-900 underline">
                        {i.status === 'PENDING' ? 'Review' : 'View'}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ProjectList />
      <AccessProbe />
    </div>
  )
}

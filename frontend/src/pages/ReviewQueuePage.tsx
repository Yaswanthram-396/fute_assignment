import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { errorMessage } from '../api/client'
import { listProjects, type ChangeStatus, type Department, type Project } from '../api/projects'
import { listReviews, type ReviewCounts, type ReviewListItem } from '../api/reviews'
import { DEPARTMENT_OPTIONS, ReviewTable } from '../components/ReviewTable'
import { Button } from '../components/ui/Button'
import { Alert } from '../components/ui/feedback'
import { Field, Input, Select } from '../components/ui/forms'
import { PageHeader, Section } from '../components/ui/PageHeader'

const TABS: { status: ChangeStatus; label: string }[] = [
  { status: 'PENDING', label: 'Pending' },
  { status: 'APPROVED', label: 'Approved' },
  { status: 'REJECTED', label: 'Rejected' },
]
const isStatus = (v: string | null): v is ChangeStatus => v === 'PENDING' || v === 'APPROVED' || v === 'REJECTED'

// The full review queue: three tabs with live counts, and filters applied by the server.
export function ReviewQueuePage() {
  const [params, setParams] = useSearchParams()
  const status: ChangeStatus = isStatus(params.get('status')) ? (params.get('status') as ChangeStatus) : 'PENDING'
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
    <>
      <PageHeader title="Reviews" description="Each row is one project update. Open it to see every change and the evidence, then approve or reject the whole update." />

      <Section flush>
        <div role="tablist" aria-label="Review status" className="scroll-thin flex gap-1 overflow-x-auto border-b border-line px-3 pt-2">
          {TABS.map((t) => (
            <button
              key={t.status}
              role="tab"
              aria-selected={status === t.status}
              onClick={() => setParams(t.status === 'PENDING' ? {} : { status: t.status })}
              className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors sm:px-4 ${
                status === t.status ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              {t.label}
              {counts && (
                <span className={`rounded-full px-2 py-0.5 text-xs ${status === t.status ? 'bg-sage-soft text-brand' : 'bg-soft text-muted'}`}>
                  {counts[t.status]}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto] lg:items-end">
          <Field label="Project">
            <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">All projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Department">
            <Select value={department} onChange={(e) => setDepartment(e.target.value as Department | '')}>
              <option value="">All departments</option>
              {DEPARTMENT_OPTIONS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Compared from">
            <Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="Compared to">
            <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </Field>
          {filtered && (
            <Button
              variant="ghost"
              onClick={() => {
                setProjectId('')
                setDepartment('')
                setFrom('')
                setTo('')
              }}
            >
              Clear filters
            </Button>
          )}
        </div>

        {error ? (
          <div className="p-5">
            <Alert>{error}</Alert>
          </div>
        ) : (
          <ReviewTable
            items={items}
            emptyTitle={filtered ? 'No updates match these filters' : `No ${status.toLowerCase()} updates`}
            emptyText={filtered ? 'Try widening the date range or clearing a filter.' : status === 'PENDING' ? 'Nothing is waiting for review right now.' : `Updates you ${status === 'APPROVED' ? 'approve' : 'reject'} will be listed here.`}
          />
        )}
      </Section>
    </>
  )
}

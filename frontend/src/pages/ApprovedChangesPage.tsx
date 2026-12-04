import { CheckCheck, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { errorMessage } from '../api/client'
import { listProjects, type ChangeType, type Department, type Project } from '../api/projects'
import { listApprovedChanges, type ApprovedChange } from '../api/reviews'
import { Badge } from '../components/Badge'
import { ChangeComparison, DEPARTMENT_LABEL } from '../components/ChangeComparison'
import { DEPARTMENT_OPTIONS } from '../components/ReviewTable'
import { Button } from '../components/ui/Button'
import { Alert, EmptyState, ListSkeleton } from '../components/ui/feedback'
import { Field, Input, Select } from '../components/ui/forms'
import { PageHeader, Section } from '../components/ui/PageHeader'
import { formatDateTime } from '../lib/format'

const TYPE_OPTIONS: { value: ChangeType; label: string }[] = [
  { value: 'CHANGED', label: 'Changed' },
  { value: 'ADDED', label: 'Added' },
  { value: 'REMOVED', label: 'Removed' },
]

// The approved-change feed. The server returns only APPROVED changes of this
// organisation; the filters below just narrow that set.
export function ApprovedChangesPage() {
  const [params] = useSearchParams()
  const highlight = params.get('change')
  const [projectId, setProjectId] = useState(params.get('project') ?? '')
  const [department, setDepartment] = useState<Department | ''>('')
  const [changeType, setChangeType] = useState<ChangeType | ''>('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const [projects, setProjects] = useState<Project[]>([])
  const [changes, setChanges] = useState<ApprovedChange[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const highlightRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    listProjects().then(setProjects).catch(() => setProjects([]))
  }, [])

  useEffect(() => {
    let cancelled = false
    setChanges(null)
    listApprovedChanges({ projectId, department: department || undefined, changeType: changeType || undefined, from, to })
      .then((c) => {
        if (cancelled) return
        setChanges(c)
        setError(null)
      })
      .catch((e) => !cancelled && setError(errorMessage(e, 'Could not load approved changes')))
    return () => {
      cancelled = true
    }
  }, [projectId, department, changeType, from, to])

  // Arriving from a notification: scroll to the change it is about.
  useEffect(() => {
    if (changes && highlight) highlightRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [changes, highlight])

  const filtered = Boolean(projectId || department || changeType || from || to)

  return (
    <>
      <PageHeader
        title="Approved changes"
        description="Changes to project documents that a reviewer has approved. Pending and rejected changes are never shown here."
      />

      <div className="space-y-6">
        <Section>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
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
            <Field label="Change type">
              <Select value={changeType} onChange={(e) => setChangeType(e.target.value as ChangeType | '')}>
                <option value="">All types</option>
                {TYPE_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Approved from">
              <Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="Approved to">
              <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
          {filtered && (
            <div className="mt-3 flex items-center justify-between">
              <p className="text-xs text-muted">{changes ? `${changes.length} matching ${changes.length === 1 ? 'change' : 'changes'}` : ''}</p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setProjectId('')
                  setDepartment('')
                  setChangeType('')
                  setFrom('')
                  setTo('')
                }}
              >
                Clear filters
              </Button>
            </div>
          )}
        </Section>

        {error && <Alert>{error}</Alert>}

        {!error && !changes && (
          <Section flush>
            <ListSkeleton rows={3} />
          </Section>
        )}

        {changes && changes.length === 0 && (
          <Section flush>
            <EmptyState icon={CheckCheck} title={filtered ? 'No approved changes match these filters' : 'No approved changes yet'}>
              {filtered
                ? 'Try widening the date range or clearing a filter.'
                : 'Once a reviewer approves a change to a project document, it will appear here with its impact and suggested action.'}
            </EmptyState>
          </Section>
        )}

        {changes?.map((c) => {
          const isHighlighted = c.id === highlight
          return (
            <div
              key={c.id}
              ref={isHighlighted ? highlightRef : undefined}
              className={`scroll-mt-24 rounded-2xl ${isHighlighted ? 'ring-2 ring-accent/60 ring-offset-4 ring-offset-canvas' : ''}`}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold">{c.project.name}</h2>
                  <span className="text-muted">·</span>
                  <span className="text-base font-medium">{c.fieldName}</span>
                  <Badge tone="blue">{DEPARTMENT_LABEL[c.affectedDepartment]}</Badge>
                </div>
                <Badge tone="green">
                  <ShieldCheck className="size-3" aria-hidden />
                  Approved{c.approvedAt ? ` ${formatDateTime(c.approvedAt)}` : ''}
                </Badge>
              </div>
              <ChangeComparison
                change={c}
                oldVersion={c.oldVersion}
                newVersion={c.newVersion}
                heading={false}
              />
              {c.approvedBy && (
                <p className="mt-2 px-1 text-xs text-muted">
                  Approved by {c.approvedBy.name}
                  {c.reviewerComment ? ` · “${c.reviewerComment}”` : ''}
                </p>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}

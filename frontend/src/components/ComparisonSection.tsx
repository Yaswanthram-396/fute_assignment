import { ArrowRight, GitCompareArrows, History, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../api/client'
import {
  compareVersions,
  getComparison,
  listComparisons,
  retryComparison,
  type ComparisonDetail,
  type ComparisonSummary,
  type DocumentSummary,
} from '../api/projects'
import { formatDateTime } from '../lib/format'
import { Badge } from './Badge'
import { ComparisonResult, STATUS_LABEL, STATUS_TONE } from './ComparisonResult'
import { Button } from './ui/Button'
import { Alert, EmptyState } from './ui/feedback'
import { Field, Select } from './ui/forms'
import { Section } from './ui/PageHeader'
import { useToast } from './ui/Toast'

// Designers pick two versions and run the comparison; Reviewers see the same
// results read-only. Deciding on the changes happens on the Reviews screens.
export function ComparisonSection({
  projectId,
  documents,
  canCompare,
  onChanged,
}: {
  projectId: string
  documents: DocumentSummary[] // newest first
  canCompare: boolean
  onChanged?: () => void // lets the page refresh the project's review status
}) {
  const { notify } = useToast()
  const [history, setHistory] = useState<ComparisonSummary[] | null>(null)
  const [selected, setSelected] = useState<ComparisonDetail | null>(null)
  const [oldId, setOldId] = useState('')
  const [newId, setNewId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const resultRef = useRef<HTMLDivElement>(null)

  const refreshHistory = useCallback(async () => {
    try {
      setHistory(await listComparisons(projectId))
    } catch (e) {
      setError(errorMessage(e, 'Could not load comparisons'))
    }
  }, [projectId])

  useEffect(() => {
    void refreshHistory()
  }, [refreshHistory])

  // Default to "previous version vs latest version", and repair the choice if
  // the list of documents changes (e.g. after a new upload).
  const ids = documents.map((d) => d.id).join(',')
  useEffect(() => {
    if (documents.length < 2) return
    const valid = (id: string) => documents.some((d) => d.id === id)
    setNewId((cur) => (valid(cur) ? cur : documents[0].id))
    setOldId((cur) => (valid(cur) ? cur : documents[1].id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids])

  const oldDoc = documents.find((d) => d.id === oldId)
  const newDoc = documents.find((d) => d.id === newId)
  const orderOk = !!oldDoc && !!newDoc && newDoc.versionNumber > oldDoc.versionNumber

  function show(c: ComparisonDetail) {
    setSelected(c)
    setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  async function run(action: () => Promise<ComparisonDetail>) {
    setBusy(true)
    setError(null)
    try {
      const c = await action()
      show(c)
      if (c.status === 'COMPLETED') {
        notify('success', c.changes.length === 0 ? 'Comparison complete: no differences found.' : `Comparison complete: ${c.changes.length} ${c.changes.length === 1 ? 'change' : 'changes'} sent for review.`)
      } else if (c.status === 'FAILED') {
        notify('error', 'The comparison failed. Your documents are safe and you can retry.')
      }
    } catch (e) {
      setError(errorMessage(e, 'The comparison request failed. Please try again.'))
    } finally {
      setBusy(false)
      void refreshHistory()
      onChanged?.()
    }
  }

  async function open(id: string) {
    setError(null)
    try {
      show(await getComparison(id))
    } catch (e) {
      setError(errorMessage(e, 'Could not load the comparison'))
    }
  }

  return (
    <div className="space-y-6">
      {canCompare && (
        <Section
          title="Compare versions"
          description="Differences are detected from the documents themselves. AI then explains what each one means for other departments."
        >
          {documents.length < 2 ? (
            <EmptyState icon={GitCompareArrows} title="Upload at least two versions">
              A comparison needs an older and a newer version of the document.
            </EmptyState>
          ) : (
            <>
              <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
                <Field label="Older version">
                  <VersionSelect value={oldId} onChange={setOldId} documents={documents} disabled={busy} />
                </Field>
                <ArrowRight className="mb-3 hidden size-5 text-sage sm:block" aria-hidden />
                <Field label="Newer version">
                  <VersionSelect value={newId} onChange={setNewId} documents={documents} disabled={busy} />
                </Field>
              </div>

              {!orderOk && oldDoc && newDoc && (
                <p className="mt-3 text-sm text-danger">The newer version must have a higher version number than the older one.</p>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button
                  onClick={() => void run(() => compareVersions(projectId, oldId, newId))}
                  disabled={!orderOk}
                  loading={busy}
                  icon={<Sparkles className="size-4" />}
                >
                  {busy ? 'Comparing…' : 'Compare versions'}
                </Button>
                {busy && (
                  <span role="status" className="text-sm text-muted">
                    Analysing changes. This can take up to a minute.
                  </span>
                )}
              </div>
            </>
          )}
        </Section>
      )}

      {error && <Alert>{error}</Alert>}

      <div ref={resultRef} className="scroll-mt-24">
        {selected && (
          <ComparisonResult
            comparison={selected}
            canRetry={canCompare}
            retrying={busy}
            onRetry={() => void run(() => retryComparison(selected.id))}
          />
        )}
      </div>

      <Section flush title="Comparison history" description="Select a comparison to see its changes and their review status.">
        {history === null ? (
          <p className="px-5 py-4 text-sm text-muted">Loading…</p>
        ) : history.length === 0 ? (
          <EmptyState icon={History} title="No comparisons yet">
            {canCompare ? 'Compare two versions above and the result will be kept here.' : 'Comparisons run by the design team will appear here.'}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {history.map((c) => (
              <li key={c.id} className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 ${selected?.id === c.id ? 'bg-soft/60' : ''}`}>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="text-sm font-medium">
                    v{c.oldDocument.versionNumber} → v{c.newDocument.versionNumber}
                  </span>
                  <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                  {c.status === 'COMPLETED' && (
                    <span className="text-xs text-muted">
                      {c.changeCount} {c.changeCount === 1 ? 'change' : 'changes'}
                    </span>
                  )}
                  <span className="text-xs text-muted">{formatDateTime(c.createdAt)}</span>
                </div>
                <Button variant="secondary" size="sm" onClick={() => void open(c.id)}>
                  View result
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}

function VersionSelect({
  value,
  onChange,
  documents,
  disabled,
  ...rest
}: {
  value: string
  onChange: (id: string) => void
  documents: DocumentSummary[]
  disabled: boolean
}) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} {...rest}>
      {documents.map((d) => (
        <option key={d.id} value={d.id}>
          v{d.versionNumber} · {d.fileName}
        </option>
      ))}
    </Select>
  )
}

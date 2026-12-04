import { useCallback, useEffect, useState } from 'react'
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

// Designers pick two versions and run the comparison; Reviewers see the same
// results read-only. Approval comes in a later phase and is not part of this screen yet.
export function ComparisonSection({
  projectId,
  documents,
  canCompare,
}: {
  projectId: string
  documents: DocumentSummary[] // newest first
  canCompare: boolean
}) {
  const [history, setHistory] = useState<ComparisonSummary[]>([])
  const [selected, setSelected] = useState<ComparisonDetail | null>(null)
  const [oldId, setOldId] = useState('')
  const [newId, setNewId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  async function run(action: () => Promise<ComparisonDetail>) {
    setBusy(true)
    setError(null)
    try {
      setSelected(await action())
    } catch (e) {
      setError(errorMessage(e, 'The comparison request failed. Please try again.'))
    } finally {
      setBusy(false)
      void refreshHistory()
    }
  }

  async function open(id: string) {
    setError(null)
    try {
      setSelected(await getComparison(id))
    } catch (e) {
      setError(errorMessage(e, 'Could not load the comparison'))
    }
  }

  return (
    <div className="space-y-6">
      {canCompare && (
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold">Compare versions</h2>
          <p className="mt-1 text-xs text-slate-500">
            Differences are detected from the documents themselves; AI then explains what each one means for other departments.
          </p>

          {documents.length < 2 ? (
            <p className="mt-4 text-sm text-slate-600">Upload at least two versions to compare them.</p>
          ) : (
            <>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <VersionSelect label="Older version" value={oldId} onChange={setOldId} documents={documents} disabled={busy} />
                <VersionSelect label="Newer version" value={newId} onChange={setNewId} documents={documents} disabled={busy} />
              </div>

              <p className="mt-3 text-sm text-slate-700">
                {oldDoc && newDoc ? (
                  <>
                    Comparing <strong>v{oldDoc.versionNumber}</strong> ({oldDoc.fileName}) → <strong>v{newDoc.versionNumber}</strong> ({newDoc.fileName})
                  </>
                ) : (
                  'Choose two versions.'
                )}
              </p>
              {!orderOk && oldDoc && newDoc && (
                <p className="mt-1 text-sm text-red-700">The newer version must have a higher version number than the older one.</p>
              )}

              <div className="mt-4 flex items-center gap-3">
                <button
                  onClick={() => void run(() => compareVersions(projectId, oldId, newId))}
                  disabled={busy || !orderOk}
                  className="rounded bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {busy ? 'Comparing…' : 'Compare versions'}
                </button>
                {busy && (
                  <span role="status" className="text-sm text-slate-600">
                    Analysing changes. This can take up to a minute.
                  </span>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {error && <p role="alert" className="rounded bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {selected && (
        <ComparisonResult
          comparison={selected}
          canRetry={canCompare}
          retrying={busy}
          onRetry={() => void run(() => retryComparison(selected.id))}
        />
      )}

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold">Comparison history</h2>
        </div>
        {history.length === 0 ? (
          <p className="px-5 py-4 text-sm text-slate-500">No comparisons yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {history.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-medium">
                    v{c.oldDocument.versionNumber} → v{c.newDocument.versionNumber}
                  </span>
                  <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                  {c.status === 'COMPLETED' && <span className="text-slate-500">{c.changeCount} {c.changeCount === 1 ? 'change' : 'changes'}</span>}
                  <span className="text-xs text-slate-500">{formatDateTime(c.createdAt)}</span>
                </div>
                <button onClick={() => void open(c.id)} className="text-slate-700 underline-offset-2 hover:underline">
                  View
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function VersionSelect({
  label,
  value,
  onChange,
  documents,
  disabled,
}: {
  label: string
  value: string
  onChange: (id: string) => void
  documents: DocumentSummary[]
  disabled: boolean
}) {
  return (
    <label className="block text-sm">
      <span className="text-xs uppercase tracking-wide text-slate-500">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
      >
        {documents.map((d) => (
          <option key={d.id} value={d.id}>
            v{d.versionNumber} · {d.fileName}
          </option>
        ))}
      </select>
    </label>
  )
}

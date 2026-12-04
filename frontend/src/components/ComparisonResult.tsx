import type { ComparisonDetail, ComparisonStatus } from '../api/projects'
import { formatDateTime } from '../lib/format'
import { Badge } from './Badge'
import { ChangeCard } from './ChangeCard'

export const STATUS_LABEL: Record<ComparisonStatus, string> = {
  PROCESSING: 'Processing',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
}
export const STATUS_TONE: Record<ComparisonStatus, 'amber' | 'green' | 'red'> = {
  PROCESSING: 'amber',
  COMPLETED: 'green',
  FAILED: 'red',
}

function summarise(changes: { status: 'PENDING' | 'APPROVED' | 'REJECTED' }[]) {
  const n = (s: string) => changes.filter((c) => c.status === s).length
  return `${n('PENDING')} pending review, ${n('APPROVED')} approved, ${n('REJECTED')} rejected`
}

export function ComparisonResult({
  comparison,
  canRetry,
  retrying,
  onRetry,
}: {
  comparison: ComparisonDetail
  canRetry: boolean
  retrying: boolean
  onRetry: () => void
}) {
  const { oldDocument: oldDoc, newDocument: newDoc } = comparison

  return (
    <section className="space-y-4" aria-label="Comparison result">
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            Version {oldDoc.versionNumber} → Version {newDoc.versionNumber}
          </h2>
          <Badge tone={STATUS_TONE[comparison.status]}>{STATUS_LABEL[comparison.status]}</Badge>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          {oldDoc.fileName} → {newDoc.fileName} · started by {comparison.createdBy.name} on {formatDateTime(comparison.createdAt)}
          {comparison.attempts > 1 && ` · attempt ${comparison.attempts}`}
        </p>

        {comparison.status === 'COMPLETED' && (
          <p className="mt-3 text-sm text-slate-700">
            {comparison.changes.length === 0
              ? 'No differences were detected between these versions.'
              : `${comparison.changes.length} ${comparison.changes.length === 1 ? 'change' : 'changes'} detected: ${summarise(comparison.changes)}.`}
            {comparison.unchangedFields.length > 0 && (
              <span className="text-slate-500">
                {' '}Unchanged: {comparison.unchangedFields.map((u) => `${u.field} (${u.value})`).join(', ')}.
              </span>
            )}
          </p>
        )}

        {comparison.status === 'FAILED' && (
          <div role="alert" className="mt-3 rounded bg-red-50 px-4 py-3 text-sm text-red-800">
            <p className="font-medium">The comparison could not be completed.</p>
            <p className="mt-1">{comparison.errorMessage}</p>
            <p className="mt-1 text-xs text-red-700">Your uploaded documents are unchanged and no changes were saved.</p>
            {canRetry && (
              <button
                onClick={onRetry}
                disabled={retrying}
                className="mt-3 rounded bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-60"
              >
                {retrying ? 'Retrying…' : 'Retry comparison'}
              </button>
            )}
          </div>
        )}

        {comparison.status === 'PROCESSING' && (
          <p className="mt-3 text-sm text-slate-600">This comparison is still being processed. Refresh in a moment.</p>
        )}
      </div>

      {comparison.status === 'COMPLETED' &&
        comparison.changes.map((c) => (
          <ChangeCard
            key={c.id}
            change={c}
            oldVersion={oldDoc.versionNumber}
            newVersion={newDoc.versionNumber}
            decision={c.approvals?.[0]}
          />
        ))}
    </section>
  )
}

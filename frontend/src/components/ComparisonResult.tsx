import { RefreshCw } from 'lucide-react'
import type { ComparisonDetail, ComparisonStatus } from '../api/projects'
import { formatDateTime } from '../lib/format'
import { Badge } from './Badge'
import { ChangeComparison } from './ChangeComparison'
import { Button } from './ui/Button'
import { Alert } from './ui/feedback'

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
      <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">
            Version {oldDoc.versionNumber} → Version {newDoc.versionNumber}
          </h2>
          <Badge tone={STATUS_TONE[comparison.status]}>{STATUS_LABEL[comparison.status]}</Badge>
        </div>
        <p className="mt-1 text-xs text-muted">
          {oldDoc.fileName} → {newDoc.fileName} · started by {comparison.createdBy.name} on {formatDateTime(comparison.createdAt)}
          {comparison.attempts > 1 && ` · attempt ${comparison.attempts}`}
        </p>

        {comparison.status === 'COMPLETED' && (
          <p className="mt-3 text-sm text-ink">
            {comparison.changes.length === 0
              ? 'No differences were detected between these versions.'
              : `${comparison.changes.length} ${comparison.changes.length === 1 ? 'change' : 'changes'} detected: ${summarise(comparison.changes)}.`}
            {comparison.unchangedFields.length > 0 && (
              <span className="text-muted"> Unchanged: {comparison.unchangedFields.map((u) => `${u.field} (${u.value})`).join(', ')}.</span>
            )}
          </p>
        )}

        {comparison.status === 'FAILED' && (
          <div className="mt-3 space-y-3">
            <Alert tone="error" title="The comparison could not be completed.">
              <p>{comparison.errorMessage}</p>
              <p className="mt-1 text-xs opacity-80">Your uploaded documents are unchanged and no changes were saved.</p>
            </Alert>
            {canRetry && (
              <Button variant="danger" loading={retrying} onClick={onRetry} icon={<RefreshCw className="size-4" />}>
                {retrying ? 'Retrying…' : 'Retry comparison'}
              </Button>
            )}
          </div>
        )}

        {comparison.status === 'PROCESSING' && (
          <p className="mt-3 text-sm text-muted">This comparison is still being processed. Refresh in a moment.</p>
        )}
      </div>

      {comparison.status === 'COMPLETED' &&
        comparison.changes.map((c) => (
          <ChangeComparison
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

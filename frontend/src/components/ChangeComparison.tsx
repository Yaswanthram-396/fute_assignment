import { ArrowRight, Lightbulb, Quote, Sparkles, TriangleAlert } from 'lucide-react'
import type { Change, ChangeType, Confidence, DecisionEntry, Department } from '../api/projects'
import { formatDateTime } from '../lib/format'
import { Badge } from './Badge'
import { StatusBadge } from './StatusBadge'

export const DEPARTMENT_LABEL: Record<Department, string> = {
  MARKETING: 'Marketing',
  SALES: 'Sales',
  OPERATIONS: 'Operations',
  UNKNOWN: 'Department unclear',
}
const TYPE_LABEL: Record<ChangeType, string> = { CHANGED: 'Changed', ADDED: 'Added', REMOVED: 'Removed' }
const CONFIDENCE_TONE: Record<Confidence, 'green' | 'amber' | 'red'> = { HIGH: 'green', MEDIUM: 'amber', LOW: 'red' }

// The fields a change needs to be shown. The Designer's comparison view, the
// Reviewer's detail view and the Marketing feed all provide these.
export type ChangeData = Omit<Change, 'fieldKey' | 'createdAt' | 'approvals' | 'status'> & { status?: Change['status'] }

// Facts (old/new value, evidence) come from the document comparison. The impact
// analysis below them is AI-generated and labelled as such.
export function ChangeComparison({
  change,
  oldVersion,
  newVersion,
  decision,
  heading = true,
}: {
  change: ChangeData
  oldVersion: number
  newVersion: number
  decision?: DecisionEntry | null
  heading?: boolean
}) {
  return (
    <article className="rounded-xl border border-line bg-surface shadow-card">
      {heading && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-ink">{change.fieldName}</h3>
            <Badge>{TYPE_LABEL[change.changeType]}</Badge>
          </div>
          {change.status && <StatusBadge status={change.status} />}
        </header>
      )}

      {decision && (
        <div
          className={`mx-5 mt-4 rounded-lg px-4 py-3 text-sm ${
            decision.decision === 'APPROVED' ? 'bg-sage-soft text-brand' : 'bg-danger-soft text-danger'
          }`}
        >
          <p className="font-medium">
            {decision.decision === 'APPROVED' ? 'Approved' : 'Rejected'} by {decision.reviewer.name}
            <span className="font-normal opacity-80"> · {formatDateTime(decision.createdAt)}</span>
          </p>
          {decision.comment && <p className="mt-1 text-ink/80">“{decision.comment}”</p>}
        </div>
      )}

      <div className="space-y-5 p-5">
        {/* Old → new, side by side */}
        <div className="grid items-stretch gap-3 md:grid-cols-[1fr_auto_1fr]">
          <ValueBox kind="old" label={`Previous · v${oldVersion}`} value={change.oldValue} />
          <div className="hidden items-center text-sage md:flex">
            <ArrowRight className="size-5" aria-hidden />
          </div>
          <ValueBox kind="new" label={`New · v${newVersion}`} value={change.newValue} />
        </div>

        {/* Evidence */}
        <div className="grid gap-3 md:grid-cols-2">
          <Evidence label={`Evidence from v${oldVersion}`} text={change.oldEvidence} />
          <Evidence label={`Evidence from v${newVersion}`} text={change.newEvidence} />
        </div>

        {/* AI interpretation */}
        <div className="rounded-lg border border-line bg-canvas p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Sparkles className="size-3.5 text-accent" aria-hidden /> AI impact analysis
            </span>
            <Badge tone="blue">{DEPARTMENT_LABEL[change.affectedDepartment]}</Badge>
            {change.impactInferred && <Badge tone="amber">Inferred impact</Badge>}
            <Badge tone={CONFIDENCE_TONE[change.confidence]}>{change.confidence.toLowerCase()} confidence</Badge>
          </div>

          <p className="mt-3 text-sm text-ink">{change.businessImpact}</p>

          <div className="mt-3 flex gap-2.5 rounded-lg bg-surface p-3 ring-1 ring-line">
            <Lightbulb className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            <p className="text-sm">
              <span className="font-medium">Suggested action: </span>
              {change.suggestedAction}
            </p>
          </div>

          {change.uncertaintyNote && (
            <div className="mt-3 flex gap-2.5 text-sm text-accent-ink">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>
                <span className="font-medium">Uncertainty: </span>
                {change.uncertaintyNote}
              </p>
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

function ValueBox({ kind, label, value }: { kind: 'old' | 'new'; label: string; value: string | null }) {
  const isOld = kind === 'old'
  return (
    <div className={`rounded-lg border p-4 ${isOld ? 'border-line bg-canvas' : 'border-sage/50 bg-sage-soft/60'}`}>
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className={`mt-1.5 break-words text-base ${isOld ? 'text-muted line-through decoration-muted/50' : 'font-semibold text-brand'}`}>
        {value ?? <span className="text-sm font-normal italic no-underline">Not present</span>}
      </p>
    </div>
  )
}

function Evidence({ label, text }: { label: string; text: string | null }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted">{label}</p>
      {text ? (
        <blockquote className="mt-1.5 flex gap-2 border-l-2 border-sage/60 pl-3 text-sm text-ink/80">
          <Quote className="mt-0.5 size-3.5 shrink-0 text-sage" aria-hidden />
          <span>{text}</span>
        </blockquote>
      ) : (
        <p className="mt-1.5 text-sm italic text-muted">Not present in this version.</p>
      )}
    </div>
  )
}

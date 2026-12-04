import { CheckCircle2, FileText, XCircle } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { errorMessage } from '../api/client'
import { decideReview, getReview, type ReviewDetail } from '../api/reviews'
import { ChangeComparison } from '../components/ChangeComparison'
import { DecisionHistory } from '../components/DecisionHistory'
import { projectRef } from '../components/ProjectTable'
import { StatusBadge } from '../components/StatusBadge'
import { Button } from '../components/ui/Button'
import { ConfirmationDialog } from '../components/ui/ConfirmationDialog'
import { Alert, Skeleton } from '../components/ui/feedback'
import { Field, Textarea } from '../components/ui/forms'
import { PageHeader, Section } from '../components/ui/PageHeader'
import { useToast } from '../components/ui/Toast'
import { formatDateTime } from '../lib/format'

type Decision = 'APPROVED' | 'REJECTED'
const crumbsFor = (label: string) => [{ label: 'Reviews', to: '/reviewer/reviews' }, { label }]

export function ReviewDetailPage() {
  const { reviewId = '' } = useParams()
  const { notify } = useToast()
  const [review, setReview] = useState<ReviewDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setReview(await getReview(reviewId))
      setError(null)
    } catch (e) {
      setError(errorMessage(e, 'Could not load this update'))
    }
  }, [reviewId])

  useEffect(() => {
    void load()
  }, [load])

  if (error) {
    return (
      <>
        <PageHeader title="Update not available" crumbs={crumbsFor('Update')} />
        <Alert title="We couldn't open this update">{error}</Alert>
      </>
    )
  }
  if (!review) {
    return (
      <div role="status" aria-label="Loading update" className="space-y-4">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  const { project } = review
  const pending = review.changes.filter((c) => c.status === 'PENDING').length

  return (
    <>
      <PageHeader
        crumbs={crumbsFor(`${project.name} v${review.oldDocument.versionNumber} → v${review.newDocument.versionNumber}`)}
        title={`${project.name}: v${review.oldDocument.versionNumber} → v${review.newDocument.versionNumber}`}
        description={
          <>
            <Link to={`/projects/${project.id}`} className="font-medium text-brand hover:underline">
              {project.name}
            </Link>{' '}
            · {projectRef(project.id)} · {review.changes.length} {review.changes.length === 1 ? 'change' : 'changes'} to review together
          </>
        }
        actions={<StatusBadge status={review.status} />}
      />

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="Comparison context">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <VersionInfo label="Previous version" doc={review.oldDocument} />
              <VersionInfo label="New version" doc={review.newDocument} />
            </dl>
            <p className="mt-4 text-xs text-muted">
              Compared {formatDateTime(review.createdAt)} by {review.createdBy.name}.
            </p>
          </Section>

          {review.changes.map((change) => (
            <ChangeComparison
              key={change.id}
              change={change}
              oldVersion={review.oldDocument.versionNumber}
              newVersion={review.newDocument.versionNumber}
            />
          ))}
        </div>

        <div className="space-y-6 lg:sticky lg:top-24">
          {pending > 0 ? (
            <DecisionPanel
              review={review}
              onDecided={(updated, decision) => {
                setReview(updated)
                notify(
                  'success',
                  decision === 'APPROVED'
                    ? 'Update approved. Its changes are now visible to the relevant teams.'
                    : 'Update rejected. None of its changes will appear as approved.',
                )
              }}
              onConflict={(message) => {
                notify('error', message)
                void load()
              }}
            />
          ) : (
            <Alert tone={review.status === 'APPROVED' ? 'success' : 'info'} title={`This update has been ${review.status.toLowerCase()}`}>
              Decisions are final and cannot be changed or repeated.
            </Alert>
          )}
          <DecisionHistory history={review.decision ? [review.decision] : []} />
        </div>
      </div>
    </>
  )
}

function VersionInfo({ label, doc }: { label: string; doc: { versionNumber: number; fileName: string; createdAt: string } }) {
  return (
    <div className="flex gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-soft text-sm font-semibold text-brand">v{doc.versionNumber}</span>
      <div className="min-w-0">
        <dt className="text-xs text-muted">{label}</dt>
        <dd className="flex items-center gap-1.5 break-all font-medium">
          <FileText className="size-3.5 shrink-0 text-sage" aria-hidden />
          {doc.fileName}
        </dd>
        <dd className="text-xs text-muted">Uploaded {formatDateTime(doc.createdAt)}</dd>
      </div>
    </div>
  )
}

function DecisionPanel({
  review,
  onDecided,
  onConflict,
}: {
  review: ReviewDetail
  onDecided: (updated: ReviewDetail, decision: Decision) => void
  onConflict: (message: string) => void
}) {
  const [comment, setComment] = useState('')
  const [confirming, setConfirming] = useState<Decision | null>(null)
  const [commentError, setCommentError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function start(decision: Decision) {
    setSubmitError(null)
    // The server also enforces this; checking here just saves a round trip.
    if (decision === 'REJECTED' && !comment.trim()) {
      setCommentError('Please explain why you are rejecting this update.')
      return
    }
    setCommentError(null)
    setConfirming(decision)
  }

  async function submit() {
    if (!confirming || busy) return
    setBusy(true)
    setSubmitError(null)
    const decision = confirming
    try {
      const updated = await decideReview(review.id, decision, comment)
      setConfirming(null)
      onDecided(updated, decision)
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status
      setConfirming(null)
      if (status === 409) onConflict(errorMessage(e))
      else setSubmitError(errorMessage(e, 'Could not save your decision'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section
      title="Your decision"
      description={`This applies to all ${review.changes.length} ${review.changes.length === 1 ? 'change' : 'changes'} in the update. There is no partial approval.`}
    >
      <Field label="Comment" hint="Optional when approving. Required when rejecting." error={commentError}>
        <Textarea
          rows={4}
          maxLength={1000}
          value={comment}
          disabled={busy}
          placeholder="Add context for the team…"
          onChange={(e) => {
            setComment(e.target.value)
            if (e.target.value.trim()) setCommentError(null)
          }}
        />
      </Field>

      {submitError && (
        <div className="mt-4">
          <Alert>{submitError}</Alert>
        </div>
      )}

      <div className="mt-5 grid grid-cols-2 gap-3">
        <Button onClick={() => start('APPROVED')} icon={<CheckCircle2 className="size-4" />}>
          Approve
        </Button>
        <Button variant="dangerOutline" onClick={() => start('REJECTED')} icon={<XCircle className="size-4" />}>
          Reject
        </Button>
      </div>

      <ConfirmationDialog
        open={confirming === 'APPROVED'}
        title="Approve this whole update?"
        confirmLabel="Approve update"
        loading={busy}
        onConfirm={() => void submit()}
        onCancel={() => setConfirming(null)}
      >
        All {review.changes.length} {review.changes.length === 1 ? 'change' : 'changes'} in {review.project.name} v{review.oldDocument.versionNumber} → v{review.newDocument.versionNumber} will be approved and shown to the teams they affect. This decision is final.
      </ConfirmationDialog>

      <ConfirmationDialog
        open={confirming === 'REJECTED'}
        title="Reject this whole update?"
        confirmLabel="Reject update"
        tone="danger"
        loading={busy}
        onConfirm={() => void submit()}
        onCancel={() => setConfirming(null)}
      >
        None of the {review.changes.length} {review.changes.length === 1 ? 'change' : 'changes'} will appear as approved. Your comment is recorded with the decision and sent to the designer. This decision is final.
      </ConfirmationDialog>
    </Section>
  )
}

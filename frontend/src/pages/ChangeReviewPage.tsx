import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { errorMessage } from '../api/client'
import { decideChange, getReview, type ReviewDetail } from '../api/reviews'
import { ChangeCard } from '../components/ChangeCard'
import { DecisionHistory } from '../components/DecisionHistory'
import { formatDateTime } from '../lib/format'

type Decision = 'APPROVED' | 'REJECTED'

export function ChangeReviewPage() {
  const { changeId = '' } = useParams()
  const [change, setChange] = useState<ReviewDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const load = useCallback(async () => {
    try {
      setChange(await getReview(changeId))
      setError(null)
    } catch (e) {
      setError(errorMessage(e, 'Could not load this change'))
    }
  }, [changeId])

  useEffect(() => {
    void load()
  }, [load])

  const back = (
    <Link to="/reviewer" className="text-sm text-slate-600 hover:underline">
      ← Back to review queue
    </Link>
  )

  if (error) {
    return (
      <div className="space-y-4">
        {back}
        <p role="alert" className="rounded bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
      </div>
    )
  }
  if (!change) return <p className="text-sm text-slate-500">Loading…</p>

  const { comparison, project } = change

  return (
    <div className="space-y-6">
      {back}
      <div>
        <h1 className="text-2xl font-semibold">Review change: {change.fieldName}</h1>
        <p className="mt-1 text-sm text-slate-600">
          <Link to={`/projects/${project.id}`} className="font-medium underline">{project.name}</Link>
          {' · '}Version {comparison.oldDocument.versionNumber} ({comparison.oldDocument.fileName}) → Version{' '}
          {comparison.newDocument.versionNumber} ({comparison.newDocument.fileName})
          {' · '}compared {formatDateTime(comparison.createdAt)} by {comparison.createdBy.name}
        </p>
        {project.description && <p className="mt-1 text-sm text-slate-500">{project.description}</p>}
      </div>

      {feedback && (
        <p
          role="status"
          className={`rounded px-4 py-3 text-sm ${feedback.tone === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}
        >
          {feedback.text}
        </p>
      )}

      <ChangeCard
        change={change}
        oldVersion={comparison.oldDocument.versionNumber}
        newVersion={comparison.newDocument.versionNumber}
        decision={change.history[0]}
      />

      {change.status === 'PENDING' ? (
        <DecisionPanel
          changeId={change.id}
          onDecided={(updated, decision) => {
            setChange(updated)
            setFeedback({
              tone: 'ok',
              text:
                decision === 'APPROVED'
                  ? 'Change approved. It is now eligible for the approved-change feed.'
                  : 'Change rejected. It will not appear as an approved change.',
            })
          }}
          onConflict={(message) => {
            setFeedback({ tone: 'error', text: message })
            void load()
          }}
        />
      ) : (
        <p className="rounded-lg border border-slate-200 bg-white px-5 py-4 text-sm text-slate-600">
          This change has been {change.status.toLowerCase()}. Decisions are final and cannot be changed or repeated.
        </p>
      )}

      <DecisionHistory history={change.history} />
    </div>
  )
}

function DecisionPanel({
  changeId,
  onDecided,
  onConflict,
}: {
  changeId: string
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
      setCommentError('Please explain why you are rejecting this change.')
      setConfirming(null)
      return
    }
    setCommentError(null)
    setConfirming(decision)
  }

  async function submit() {
    if (!confirming || busy) return
    setBusy(true)
    setSubmitError(null)
    try {
      onDecided(await decideChange(changeId, confirming, comment), confirming)
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status
      if (status === 409) onConflict(errorMessage(e))
      else setSubmitError(errorMessage(e, 'Could not save your decision'))
      setConfirming(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5" aria-label="Your decision">
      <h2 className="text-sm font-semibold">Your decision</h2>
      <label htmlFor="decision-comment" className="mt-3 block text-xs uppercase tracking-wide text-slate-500">
        Comment <span className="normal-case">(optional to approve, required to reject)</span>
      </label>
      <textarea
        id="decision-comment"
        rows={3}
        maxLength={1000}
        value={comment}
        disabled={busy}
        onChange={(e) => {
          setComment(e.target.value)
          if (e.target.value.trim()) setCommentError(null)
        }}
        aria-invalid={commentError ? true : undefined}
        aria-describedby={commentError ? 'comment-error' : undefined}
        className={`mt-1 w-full rounded border px-3 py-2 text-sm ${commentError ? 'border-red-400' : 'border-slate-300'}`}
      />
      {commentError && (
        <p id="comment-error" role="alert" className="mt-1 text-sm text-red-700">{commentError}</p>
      )}
      {submitError && <p role="alert" className="mt-2 text-sm text-red-700">{submitError}</p>}

      {!confirming ? (
        <div className="mt-4 flex gap-3">
          <button
            onClick={() => start('APPROVED')}
            className="rounded bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800"
          >
            Approve
          </button>
          <button
            onClick={() => start('REJECTED')}
            className="rounded border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
          >
            Reject
          </button>
        </div>
      ) : (
        <div
          role="alertdialog"
          aria-label={confirming === 'APPROVED' ? 'Confirm approval' : 'Confirm rejection'}
          className="mt-4 rounded border border-slate-200 bg-slate-50 p-4"
        >
          <p className="text-sm">
            {confirming === 'APPROVED'
              ? 'Approve this change? It will become eligible for the approved-change feed. This cannot be undone.'
              : 'Reject this change? It will never appear as an approved change. This cannot be undone.'}
          </p>
          <div className="mt-3 flex gap-3">
            <button
              onClick={() => void submit()}
              disabled={busy}
              className={`rounded px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${
                confirming === 'APPROVED' ? 'bg-green-700 hover:bg-green-800' : 'bg-red-700 hover:bg-red-800'
              }`}
            >
              {busy ? 'Saving…' : confirming === 'APPROVED' ? 'Confirm approval' : 'Confirm rejection'}
            </button>
            <button
              onClick={() => setConfirming(null)}
              disabled={busy}
              className="rounded border border-slate-300 px-4 py-2 text-sm hover:bg-slate-100 disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

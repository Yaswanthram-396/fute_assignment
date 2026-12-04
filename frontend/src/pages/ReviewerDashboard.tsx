import { ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/client'
import { listReviews, type ReviewCounts, type ReviewListItem } from '../api/reviews'
import { AccessCheck } from '../components/AccessCheck'
import { ReviewTable } from '../components/ReviewTable'
import { buttonClass } from '../components/ui/Button'
import { Alert } from '../components/ui/feedback'
import { PageHeader, Section } from '../components/ui/PageHeader'
import { StatStrip } from '../components/ui/StatStrip'

// Overview: what needs a decision now, and what was decided recently.
// The full searchable queue lives on the Reviews screen.
export function ReviewerDashboard() {
  const [pending, setPending] = useState<ReviewListItem[] | null>(null)
  const [recent, setRecent] = useState<ReviewListItem[] | null>(null)
  const [counts, setCounts] = useState<ReviewCounts | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([listReviews({ status: 'PENDING' }), listReviews({ status: 'APPROVED' }), listReviews({ status: 'REJECTED' })])
      .then(([p, a, r]) => {
        setPending(p.items.slice(0, 5))
        setCounts(p.counts)
        const decided = [...a.items, ...r.items].sort((x, y) => (y.decision?.createdAt ?? '').localeCompare(x.decision?.createdAt ?? ''))
        setRecent(decided.slice(0, 5))
      })
      .catch((e) => setError(errorMessage(e, 'Could not load the review queue')))
  }, [])

  return (
    <>
      <PageHeader
        title="Overview"
        description="Review the changes found between document versions, then approve or reject each one."
        actions={
          <Link to="/reviewer/reviews" className={buttonClass()}>
            Open review queue <ArrowRight className="size-4" aria-hidden />
          </Link>
        }
      />

      <div className="space-y-6">
        {error && <Alert>{error}</Alert>}

        <StatStrip
          loading={!counts && !error}
          stats={[
            { label: 'Awaiting review', value: counts?.PENDING ?? 0, tone: 'accent', hint: 'need your decision' },
            { label: 'Approved', value: counts?.APPROVED ?? 0 },
            { label: 'Rejected', value: counts?.REJECTED ?? 0 },
            { label: 'Total changes', value: counts ? counts.PENDING + counts.APPROVED + counts.REJECTED : 0 },
          ]}
        />

        <Section
          flush
          title="Awaiting your review"
          actions={
            counts && counts.PENDING > 5 ? (
              <Link to="/reviewer/reviews" className="text-xs font-medium text-brand hover:underline">
                View all {counts.PENDING}
              </Link>
            ) : undefined
          }
        >
          <ReviewTable
            items={error ? [] : pending}
            emptyTitle="You're all caught up"
            emptyText="No changes are waiting for review. New ones appear here after a designer compares two document versions."
          />
        </Section>

        <Section flush title="Recently reviewed" description="Your team's latest decisions">
          <ReviewTable items={error ? [] : recent} emptyTitle="No decisions yet" emptyText="Approved and rejected changes will be listed here." />
        </Section>

        <AccessCheck />
      </div>
    </>
  )
}

import { CheckCircle2, Clock, XCircle } from 'lucide-react'
import type { ChangeStatus } from '../api/projects'
import { Badge } from './Badge'

const LABEL: Record<ChangeStatus, string> = { PENDING: 'Pending review', APPROVED: 'Approved', REJECTED: 'Rejected' }
const TONE = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red' } as const
const ICON = { PENDING: Clock, APPROVED: CheckCircle2, REJECTED: XCircle } as const

// The one place a change status is drawn, so it looks identical everywhere.
export function StatusBadge({ status }: { status: ChangeStatus }) {
  const Icon = ICON[status]
  return (
    <Badge tone={TONE[status]}>
      <Icon className="size-3" aria-hidden />
      {LABEL[status]}
    </Badge>
  )
}

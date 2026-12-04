import type { ChangeStatus } from '../api/projects'
import { Badge } from './Badge'

const LABEL: Record<ChangeStatus, string> = { PENDING: 'Pending review', APPROVED: 'Approved', REJECTED: 'Rejected' }
const TONE: Record<ChangeStatus, 'amber' | 'green' | 'red'> = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red' }

export function StatusBadge({ status }: { status: ChangeStatus }) {
  return <Badge tone={TONE[status]}>{LABEL[status]}</Badge>
}

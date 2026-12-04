import { api } from './client'
import type { Change, ChangeStatus, ChangeType, Confidence, Department, DecisionEntry } from './projects'

export interface ReviewCounts {
  PENDING: number
  APPROVED: number
  REJECTED: number
}

// A review is one whole project update (a comparison). It is decided as a unit.
export interface ReviewListItem {
  id: string
  createdAt: string
  createdBy: { id: string; name: string }
  project: { id: string; name: string }
  oldVersion: number
  newVersion: number
  changeCount: number
  departments: Department[]
  status: ChangeStatus
  decision: DecisionEntry | null
}

export interface ReviewFilters {
  status: ChangeStatus
  projectId?: string
  department?: Department
  from?: string
  to?: string
}

interface DocumentInfo {
  id: string
  versionNumber: number
  fileName: string
  createdAt: string
}

export interface ReviewDetail {
  id: string
  createdAt: string
  createdBy: { id: string; name: string }
  project: { id: string; name: string; description: string | null }
  oldDocument: DocumentInfo
  newDocument: DocumentInfo
  status: ChangeStatus
  decision: DecisionEntry | null
  changes: (Omit<Change, 'fieldKey' | 'approvals'> & { approvals: DecisionEntry[] })[]
}

export interface ApprovedChange {
  id: string
  fieldName: string
  changeType: ChangeType
  oldValue: string | null
  newValue: string | null
  oldEvidence: string | null
  newEvidence: string | null
  affectedDepartment: Department
  businessImpact: string
  suggestedAction: string
  impactInferred: boolean
  confidence: Confidence
  uncertaintyNote: string | null
  project: { id: string; name: string; description: string | null }
  oldVersion: number
  newVersion: number
  approvedAt: string | null
  approvedBy: { id: string; name: string } | null
  reviewerComment: string | null
}

export interface ApprovedFilters {
  projectId?: string
  department?: Department
  changeType?: ChangeType
  from?: string
  to?: string
}

export async function listReviews(filters: ReviewFilters): Promise<{ items: ReviewListItem[]; counts: ReviewCounts }> {
  // Drop empty filters so they are not sent as empty strings.
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
  return (await api.get('/reviews', { params })).data.data
}

export async function getReview(id: string): Promise<ReviewDetail> {
  return (await api.get(`/reviews/${id}`)).data.data
}

// Only the decision and comment are sent. The server decides who the reviewer
// and organisation are, from the session, and applies the decision to every
// change in the update. There is no way to decide a single change.
export async function decideReview(id: string, decision: 'APPROVED' | 'REJECTED', comment: string): Promise<ReviewDetail> {
  return (await api.patch(`/reviews/${id}/decision`, { decision, comment: comment.trim() || undefined })).data.data
}

// The server only ever returns APPROVED changes from the caller's organisation;
// these filters just narrow that set.
export async function listApprovedChanges(filters: ApprovedFilters = {}): Promise<ApprovedChange[]> {
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
  return (await api.get('/changes/approved', { params })).data.data
}

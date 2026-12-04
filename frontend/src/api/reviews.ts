import { api } from './client'
import type { Change, ChangeStatus, ChangeType, Confidence, Department, DecisionEntry } from './projects'

export interface ReviewCounts {
  PENDING: number
  APPROVED: number
  REJECTED: number
}

export interface ReviewListItem {
  id: string
  fieldName: string
  changeType: ChangeType
  oldValue: string | null
  newValue: string | null
  affectedDepartment: Department
  confidence: Confidence
  impactInferred: boolean
  status: ChangeStatus
  project: { id: string; name: string }
  comparisonId: string
  comparisonDate: string
  oldVersion: number
  newVersion: number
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

export type ReviewDetail = Omit<Change, 'fieldKey' | 'approvals'> & {
  project: { id: string; name: string; description: string | null }
  comparison: {
    id: string
    createdAt: string
    createdBy: { id: string; name: string }
    oldDocument: DocumentInfo
    newDocument: DocumentInfo
  }
  history: DecisionEntry[]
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
// and organisation are, from the session.
export async function decideChange(id: string, decision: 'APPROVED' | 'REJECTED', comment: string): Promise<ReviewDetail> {
  return (await api.patch(`/changes/${id}/decision`, { decision, comment: comment.trim() || undefined })).data.data
}

// The server only ever returns APPROVED changes from the caller's organisation;
// these filters just narrow that set.
export async function listApprovedChanges(filters: ApprovedFilters = {}): Promise<ApprovedChange[]> {
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
  return (await api.get('/changes/approved', { params })).data.data
}

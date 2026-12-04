import { api } from './client'

export interface Project {
  id: string
  name: string
  description: string | null
  createdAt: string
  documentCount: number
  latestVersion: number | null
  lastUpdated: string
  // Status of the latest comparison; null until the project has been compared.
  reviewStatus: ChangeStatus | null
}

export interface DocumentSummary {
  id: string
  projectId: string
  versionNumber: number
  fileName: string
  fileType: 'TXT' | 'PDF'
  sizeBytes: number
  createdAt: string
  uploadedBy: { id: string; name: string }
}

export interface DocumentDetail extends DocumentSummary {
  mimeType: string
  content: string
}

export const MAX_UPLOAD_MB = 5 // mirrors the server limit; the server is the real check

export async function listProjects(): Promise<Project[]> {
  return (await api.get<{ data: Project[] }>('/projects')).data.data
}

export async function getProject(id: string): Promise<Project> {
  return (await api.get<{ data: Project }>(`/projects/${id}`)).data.data
}

export async function createProject(input: { name: string; description?: string }): Promise<Project> {
  return (await api.post<{ data: Project }>('/projects', input)).data.data
}

export async function listDocuments(projectId: string): Promise<DocumentSummary[]> {
  return (await api.get<{ data: DocumentSummary[] }>(`/projects/${projectId}/documents`)).data.data
}

export async function removeDocument(id: string): Promise<void> {
  await api.delete(`/documents/${id}`)
}

export async function getDocument(id: string): Promise<DocumentDetail> {
  return (await api.get<{ data: DocumentDetail }>(`/documents/${id}`)).data.data
}

export async function uploadDocument(
  projectId: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<DocumentSummary> {
  const form = new FormData()
  form.append('file', file)
  const res = await api.post<{ data: DocumentSummary }>(`/projects/${projectId}/documents`, form, {
    onUploadProgress: (e) => onProgress?.(e.total ? Math.round((e.loaded / e.total) * 100) : 0),
  })
  return res.data.data
}

// ---------------------------------------------------------------------------
// Comparisons
// ---------------------------------------------------------------------------

export type ComparisonStatus = 'PROCESSING' | 'COMPLETED' | 'FAILED'
export type ChangeType = 'CHANGED' | 'ADDED' | 'REMOVED'
export type Department = 'MARKETING' | 'SALES' | 'OPERATIONS' | 'UNKNOWN'
export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW'
export type ChangeStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

// One reviewer decision on one change. Decisions are never edited or removed.
export interface DecisionEntry {
  id?: string
  decision: 'APPROVED' | 'REJECTED'
  comment: string | null
  createdAt: string
  reviewer: { id: string; name: string }
}

export interface Change {
  id: string
  fieldKey: string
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
  status: ChangeStatus
  createdAt: string
  // Present on a comparison detail: empty while pending, one entry once decided.
  approvals?: DecisionEntry[]
}

interface DocumentRef {
  id: string
  versionNumber: number
  fileName: string
}

export interface ComparisonSummary {
  id: string
  projectId: string
  status: ComparisonStatus
  attempts: number
  errorCode: string | null
  errorMessage: string | null
  aiModel: string | null
  latencyMs: number | null
  unchangedFields: { field: string; value: string }[]
  createdAt: string
  completedAt: string | null
  oldDocument: DocumentRef
  newDocument: DocumentRef
  createdBy: { id: string; name: string }
  changeCount: number
}

export interface ComparisonDetail extends Omit<ComparisonSummary, 'changeCount'> {
  changes: Change[]
}

// The AI step can take a while (OpenAI timeout plus one retry), so allow more
// time than the default before giving up on the request.
const COMPARE_TIMEOUT_MS = 120_000

export async function listComparisons(projectId: string): Promise<ComparisonSummary[]> {
  return (await api.get<{ data: ComparisonSummary[] }>(`/projects/${projectId}/comparisons`)).data.data
}

export async function getComparison(id: string): Promise<ComparisonDetail> {
  return (await api.get<{ data: ComparisonDetail }>(`/comparisons/${id}`)).data.data
}

export async function compareVersions(
  projectId: string,
  oldDocumentId: string,
  newDocumentId: string,
): Promise<ComparisonDetail> {
  const res = await api.post<{ data: ComparisonDetail }>(
    `/projects/${projectId}/compare`,
    { oldDocumentId, newDocumentId },
    { timeout: COMPARE_TIMEOUT_MS },
  )
  return res.data.data
}

export async function retryComparison(id: string): Promise<ComparisonDetail> {
  return (await api.post<{ data: ComparisonDetail }>(`/comparisons/${id}/retry`, undefined, { timeout: COMPARE_TIMEOUT_MS })).data.data
}

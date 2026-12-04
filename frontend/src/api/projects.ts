import { api } from './client'

export interface Project {
  id: string
  name: string
  description: string | null
  createdAt: string
  documentCount: number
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

export async function getDocument(id: string): Promise<DocumentDetail> {
  return (await api.get<{ data: DocumentDetail }>(`/documents/${id}`)).data.data
}

export async function uploadDocument(projectId: string, file: File): Promise<DocumentSummary> {
  const form = new FormData()
  form.append('file', file)
  return (await api.post<{ data: DocumentSummary }>(`/projects/${projectId}/documents`, form)).data.data
}

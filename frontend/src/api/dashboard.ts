import { api } from './client'

export interface DesignerOverview {
  greeting: string
  organisation: { id: string; name: string; slug: string }
  activity: {
    projectCount: number
    changeCounts: { PENDING: number; APPROVED: number; REJECTED: number }
    recentDocuments: {
      id: string
      projectId: string
      projectName: string
      versionNumber: number
      fileName: string
      fileType: 'TXT' | 'PDF'
      createdAt: string
      uploadedBy: string
    }[]
    attention: {
      id: string
      projectId: string
      projectName: string
      status: 'PROCESSING' | 'FAILED'
      errorMessage: string | null
      createdAt: string
      oldVersion: number
      newVersion: number
    }[]
  }
}

export async function getDesignerOverview(): Promise<DesignerOverview> {
  return (await api.get('/dashboard/designer')).data.data
}

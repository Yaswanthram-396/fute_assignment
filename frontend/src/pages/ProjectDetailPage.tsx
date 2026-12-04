import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { errorMessage } from '../api/client'
import { getProject, listDocuments, type DocumentSummary, type Project } from '../api/projects'
import { useAuth } from '../auth/AuthContext'
import { ROLE_HOME } from '../auth/types'
import { ComparisonSection } from '../components/ComparisonSection'
import { DocumentHistory } from '../components/DocumentHistory'
import { DocumentUpload } from '../components/DocumentUpload'

// Shared by Designer and Reviewer. Designers can upload; Reviewers get the same
// view read-only. (The API enforces this; the UI just hides what is not allowed.)
export function ProjectDetailPage() {
  const { projectId = '' } = useParams()
  const { user } = useAuth()
  const [project, setProject] = useState<Project | null>(null)
  const [documents, setDocuments] = useState<DocumentSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      const [p, docs] = await Promise.all([getProject(projectId), listDocuments(projectId)])
      setProject(p)
      setDocuments(docs)
      setError(null)
    } catch (e) {
      setError(errorMessage(e, 'Could not load the project'))
    }
  }, [projectId])

  useEffect(() => {
    void reload()
  }, [reload])

  const back = (
    <Link to={user ? ROLE_HOME[user.role] : '/'} className="text-sm text-slate-600 hover:underline">
      ← Back to projects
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
  if (!project || !documents) return <p className="text-sm text-slate-500">Loading…</p>

  return (
    <div className="space-y-6">
      {back}
      <div>
        <h1 className="text-2xl font-semibold">{project.name}</h1>
        {project.description && <p className="mt-1 text-sm text-slate-600">{project.description}</p>}
      </div>

      {user?.role === 'DESIGNER' && <DocumentUpload projectId={project.id} onUploaded={() => void reload()} />}
      <DocumentHistory documents={documents} />
      <ComparisonSection projectId={project.id} documents={documents} canCompare={user?.role === 'DESIGNER'} />
    </div>
  )
}

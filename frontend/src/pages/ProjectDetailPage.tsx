import { useCallback, useEffect, useState } from 'react'
import { errorMessage } from '../api/client'
import { getProject, listDocuments, type DocumentSummary, type Project } from '../api/projects'
import { useAuth } from '../auth/AuthContext'
import { Badge } from '../components/Badge'
import { ComparisonSection } from '../components/ComparisonSection'
import { DocumentHistory } from '../components/DocumentHistory'
import { DocumentUpload } from '../components/DocumentUpload'
import { projectRef } from '../components/ProjectTable'
import { StatusBadge } from '../components/StatusBadge'
import { Alert, Skeleton } from '../components/ui/feedback'
import { PageHeader } from '../components/ui/PageHeader'
import { useParams } from 'react-router-dom'

// Shared by Designer and Reviewer. Designers can upload and compare; Reviewers get
// the same view read-only. (The API enforces this; the UI just hides what is not allowed.)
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

  const crumbs = [{ label: 'Projects', to: '/projects' }, { label: project?.name ?? 'Project' }]

  if (error) {
    return (
      <>
        <PageHeader title="Project not available" crumbs={[{ label: 'Projects', to: '/projects' }, { label: 'Project' }]} />
        <Alert title="We couldn't open this project">{error}</Alert>
      </>
    )
  }
  if (!project || !documents) {
    return (
      <div role="status" aria-label="Loading project" className="space-y-4">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-48 w-full" />
      </div>
    )
  }

  const isDesigner = user?.role === 'DESIGNER'

  return (
    <>
      <PageHeader
        crumbs={crumbs}
        title={project.name}
        description={project.description}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{projectRef(project.id)}</Badge>
            {project.latestVersion && <Badge tone="green">Latest v{project.latestVersion}</Badge>}
            {project.reviewStatus && <StatusBadge status={project.reviewStatus} />}
            <Badge tone="blue">
              {project.documentCount} {project.documentCount === 1 ? 'version' : 'versions'}
            </Badge>
          </div>
        }
      />

      <div className="space-y-6">
        {isDesigner ? (
          <div className="grid items-start gap-6 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <DocumentUpload projectId={project.id} nextVersion={(project.latestVersion ?? 0) + 1} onUploaded={() => void reload()} />
            </div>
            <div className="lg:col-span-3">
              <DocumentHistory documents={documents} onChanged={() => void reload()} />
            </div>
          </div>
        ) : (
          <DocumentHistory documents={documents} />
        )}

        <ComparisonSection projectId={project.id} documents={documents} canCompare={isDesigner} onChanged={() => void reload()} />
      </div>
    </>
  )
}

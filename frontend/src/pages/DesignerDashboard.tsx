import { AlertTriangle, ArrowRight, CheckCircle2, FileText, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getDesignerOverview, type DesignerOverview } from '../api/dashboard'
import { errorMessage } from '../api/client'
import { listProjects, type Project } from '../api/projects'
import { AccessCheck } from '../components/AccessCheck'
import { Badge } from '../components/Badge'
import { ProjectTable } from '../components/ProjectTable'
import { buttonClass } from '../components/ui/Button'
import { Alert, EmptyState, ListSkeleton } from '../components/ui/feedback'
import { PageHeader, Section } from '../components/ui/PageHeader'
import { StatStrip } from '../components/ui/StatStrip'
import { timeAgo } from '../lib/format'

export function DesignerDashboard() {
  const [overview, setOverview] = useState<DesignerOverview | null>(null)
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([getDesignerOverview(), listProjects()])
      .then(([o, p]) => {
        setOverview(o)
        setProjects(p)
      })
      .catch((e) => setError(errorMessage(e, 'Could not load your overview')))
  }, [])

  const a = overview?.activity
  const recentProjects = projects ? [...projects].sort((x, y) => y.lastUpdated.localeCompare(x.lastUpdated)).slice(0, 5) : null

  return (
    <>
      <PageHeader
        title="Overview"
        description={overview ? `${overview.greeting}. Here is what is happening across ${overview.organisation.name}'s projects.` : 'Upload document versions and start comparisons.'}
        actions={
          <Link to="/projects" className={buttonClass({ variant: 'primary' })}>
            Open projects <ArrowRight className="size-4" aria-hidden />
          </Link>
        }
      />

      <div className="space-y-6">
        {error && <Alert>{error}</Alert>}

        <StatStrip
          loading={!a && !error}
          stats={[
            { label: 'Projects', value: a?.projectCount ?? 0 },
            { label: 'Pending review', value: a?.changeCounts.PENDING ?? 0, tone: 'accent', hint: 'changes awaiting a reviewer' },
            { label: 'Approved', value: a?.changeCounts.APPROVED ?? 0 },
            { label: 'Rejected', value: a?.changeCounts.REJECTED ?? 0 },
          ]}
        />

        <div className="grid gap-6 lg:grid-cols-2">
          <Section flush title="Needs attention" description="Comparisons that are still running or failed">
            {!a ? (
              <ListSkeleton rows={2} />
            ) : a.attention.length === 0 ? (
              <EmptyState icon={CheckCircle2} title="Nothing needs attention">
                Every comparison has finished. Failed ones would appear here so you can retry them.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {a.attention.map((c) => (
                  <li key={c.id}>
                    <Link to={`/projects/${c.projectId}`} className="flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-soft/50">
                      {c.status === 'FAILED' ? (
                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                      ) : (
                        <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-accent" aria-hidden />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">
                          {c.projectName}: v{c.oldVersion} → v{c.newVersion}
                        </span>
                        <span className="block truncate text-xs text-muted">
                          {c.status === 'FAILED' ? (c.errorMessage ?? 'The comparison failed. Open the project to retry.') : 'Still processing'} · {timeAgo(c.createdAt)}
                        </span>
                      </span>
                      <Badge tone={c.status === 'FAILED' ? 'red' : 'amber'}>{c.status === 'FAILED' ? 'Failed' : 'Processing'}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section flush title="Recent uploads" description="The latest document versions in your organisation">
            {!a ? (
              <ListSkeleton rows={3} />
            ) : a.recentDocuments.length === 0 ? (
              <EmptyState icon={FileText} title="No documents uploaded yet">
                Open a project and upload its first version to begin tracking changes.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {a.recentDocuments.map((d) => (
                  <li key={d.id}>
                    <Link to={`/projects/${d.projectId}`} className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-soft/50">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-soft text-sage">
                        <FileText className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{d.fileName}</span>
                        <span className="block truncate text-xs text-muted">
                          {d.projectName} · uploaded by {d.uploadedBy} · {timeAgo(d.createdAt)}
                        </span>
                      </span>
                      <Badge tone="blue">v{d.versionNumber}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <Section
          flush
          title="Recently updated projects"
          actions={
            <Link to="/projects" className="text-xs font-medium text-brand hover:underline">
              View all
            </Link>
          }
        >
          <ProjectTable projects={recentProjects} emptyAction={<Link to="/projects" className={buttonClass()}>Go to projects</Link>} />
        </Section>

        <AccessCheck />
      </div>
    </>
  )
}

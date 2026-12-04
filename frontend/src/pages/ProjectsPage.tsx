import { Plus, Search } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { errorMessage } from '../api/client'
import { createProject, listProjects, type Project } from '../api/projects'
import { useAuth } from '../auth/AuthContext'
import { ProjectTable } from '../components/ProjectTable'
import { Button } from '../components/ui/Button'
import { Alert } from '../components/ui/feedback'
import { Field, Input } from '../components/ui/forms'
import { PageHeader, Section } from '../components/ui/PageHeader'
import { useToast } from '../components/ui/Toast'

// All projects in the signed-in user's organisation. Designers can add projects.
export function ProjectsPage() {
  const { user } = useAuth()
  const { notify } = useToast()
  const canCreate = user?.role === 'DESIGNER'
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    listProjects()
      .then(setProjects)
      .catch((e) => setError(errorMessage(e, 'Could not load projects')))
  }, [])

  const visible = useMemo(() => {
    if (!projects) return null
    const q = query.trim().toLowerCase()
    return q ? projects.filter((p) => p.name.toLowerCase().includes(q) || (p.description ?? '').toLowerCase().includes(q)) : projects
  }, [projects, query])

  return (
    <>
      <PageHeader
        title="Projects"
        description={`Every project in ${user?.organisation.name}. Open one to see its document versions and comparisons.`}
        actions={
          canCreate && (
            <Button icon={<Plus className="size-4" />} onClick={() => setCreating((c) => !c)} aria-expanded={creating}>
              New project
            </Button>
          )
        }
      />

      <div className="space-y-5">
        {creating && (
          <NewProjectForm
            onCancel={() => setCreating(false)}
            onCreated={(p) => {
              setProjects((prev) => [...(prev ?? []), p].sort((a, b) => a.name.localeCompare(b.name)))
              setCreating(false)
              notify('success', `Project “${p.name}” created.`)
            }}
          />
        )}

        {error && <Alert>{error}</Alert>}

        <Section
          flush
          title={projects ? `${projects.length} ${projects.length === 1 ? 'project' : 'projects'}` : 'Projects'}
          actions={
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <Input
                type="search"
                aria-label="Search projects"
                placeholder="Search projects"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-9 pl-9"
              />
            </div>
          }
        >
          {!error && (
            <ProjectTable
              projects={visible}
              filtered={query.trim().length > 0}
              emptyAction={canCreate && <Button onClick={() => setCreating(true)}>Create the first project</Button>}
            />
          )}
        </Section>
      </div>
    </>
  )
}

function NewProjectForm({ onCreated, onCancel }: { onCreated: (p: Project) => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (name.trim().length < 2) return setError('Give the project a name of at least 2 characters.')
    setBusy(true)
    try {
      onCreated(await createProject({ name: name.trim(), description: description.trim() || undefined }))
    } catch (err) {
      setError(errorMessage(err, 'Could not create the project'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="New project">
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <Field label="Project name" error={error}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="e.g. Cedar Heights" autoFocus />
        </Field>
        <Field label="Description (optional)">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} placeholder="A short description" />
        </Field>
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" loading={busy}>
            Create project
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        </div>
      </form>
    </Section>
  )
}

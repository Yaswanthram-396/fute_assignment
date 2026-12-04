import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/client'
import { createProject, listProjects, type Project } from '../api/projects'
import { useAuth } from '../auth/AuthContext'

export function ProjectList() {
  const { user } = useAuth()
  const canCreate = user?.role === 'DESIGNER'
  const canOpen = user?.role !== 'MARKETING' // Marketing sees approved changes later, not raw documents

  const [projects, setProjects] = useState<Project[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    listProjects()
      .then((p) => !cancelled && setProjects(p))
      .catch((e) => !cancelled && setError(errorMessage(e, 'Could not load projects')))
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <h2 className="text-sm font-semibold">Projects</h2>
        {projects && <span className="text-xs text-slate-500">{projects.length} in {user?.organisation.name}</span>}
      </div>

      {error && <p className="px-5 py-4 text-sm text-red-700">{error}</p>}
      {!error && !projects && <p className="px-5 py-4 text-sm text-slate-500">Loading…</p>}
      {projects && projects.length === 0 && (
        <p className="px-5 py-4 text-sm text-slate-500">No projects yet.</p>
      )}

      {projects && projects.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {projects.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-4 px-5 py-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{p.name}</div>
                {p.description && <div className="truncate text-xs text-slate-500">{p.description}</div>}
              </div>
              <div className="flex shrink-0 items-center gap-4 text-sm">
                {canOpen && (
                  <span className="text-xs text-slate-500">
                    {p.documentCount} {p.documentCount === 1 ? 'version' : 'versions'}
                  </span>
                )}
                {canOpen && (
                  <Link
                    to={`/projects/${p.id}`}
                    className="rounded border border-slate-300 px-3 py-1 text-slate-700 hover:bg-slate-100"
                  >
                    Open
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {canCreate && (
        <NewProjectForm onCreated={(p) => setProjects((prev) => [...(prev ?? []), p].sort((a, b) => a.name.localeCompare(b.name)))} />
      )}
    </section>
  )
}

function NewProjectForm({ onCreated }: { onCreated: (p: Project) => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      onCreated(await createProject({ name }))
      setName('')
    } catch (err) {
      setError(errorMessage(err, 'Could not create project'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="border-t border-slate-100 px-5 py-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New project name"
          aria-label="New project name"
          maxLength={100}
          className="flex-1 rounded border border-slate-300 px-3 py-1.5 text-sm focus:border-slate-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || name.trim().length < 2}
          className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          Add project
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </form>
  )
}

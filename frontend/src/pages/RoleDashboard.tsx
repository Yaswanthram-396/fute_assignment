import { useEffect, useState } from 'react'
import { api, errorMessage } from '../api/client'
import { ROLE_LABEL, type Role } from '../auth/types'
import { ProjectList } from '../components/ProjectList'

interface DashboardData {
  greeting: string
  description: string
  organisation: { name: string; slug: string }
}

const ENDPOINT: Record<Role, string> = {
  DESIGNER: 'designer',
  REVIEWER: 'reviewer',
  MARKETING: 'marketing',
}

// One component renders all three dashboards for now. Each role calls its own
// backend endpoint; later phases replace the body with real features.
export function RoleDashboard({ role }: { role: Role }) {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    api
      .get<{ data: DashboardData }>(`/dashboard/${ENDPOINT[role]}`)
      .then((r) => !cancelled && setData(r.data.data))
      .catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [role])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{ROLE_LABEL[role]} dashboard</h1>
        {data && <p className="mt-1 text-sm text-slate-600">{data.description}</p>}
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        {error && <p className="text-sm text-red-700">{error}</p>}
        {!error && !data && <p className="text-sm text-slate-500">Loading…</p>}
        {data && (
          <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
            <Item label="Signed in">{data.greeting}</Item>
            <Item label="Organisation">{data.organisation.name}</Item>
            <Item label="Role">{ROLE_LABEL[role]}</Item>
          </dl>
        )}
      </section>

      <ProjectList />

      <AccessProbe />
    </div>
  )
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 font-medium">{children}</dd>
    </div>
  )
}

// Calls every role's endpoint with the current token so the backend's role
// enforcement is visible: only your own role returns 200, the others 403.
export function AccessProbe() {
  const [results, setResults] = useState<Record<string, number> | null>(null)
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    const out: Record<string, number> = {}
    for (const [role, path] of Object.entries(ENDPOINT)) {
      try {
        const r = await api.get(`/dashboard/${path}`)
        out[role] = r.status
      } catch (e) {
        out[role] = (e as { response?: { status?: number } }).response?.status ?? 0
      }
    }
    setResults(out)
    setBusy(false)
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold">Access check</h2>
          <p className="text-xs text-slate-500">Calls each role's API endpoint with your token.</p>
        </div>
        <button
          onClick={() => void run()}
          disabled={busy}
          className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-60"
        >
          Run check
        </button>
      </div>
      {results && (
        <table className="mt-4 w-full text-sm">
          <tbody>
            {Object.entries(results).map(([role, status]) => (
              <tr key={role} className="border-t border-slate-100">
                <td className="py-2">{ROLE_LABEL[role as Role]} endpoint</td>
                <td className="py-2 text-right">
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-medium ${
                      status === 200 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {status === 200 ? '200 allowed' : `${status} denied`}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

import { Lock } from 'lucide-react'
import { useState } from 'react'
import { api } from '../api/client'
import { ROLE_LABEL, type Role } from '../auth/types'
import { Badge } from './Badge'
import { Button } from './ui/Button'
import { Section } from './ui/PageHeader'

const ENDPOINT: Record<Role, string> = { DESIGNER: 'designer', REVIEWER: 'reviewer', MARKETING: 'marketing' }

// Calls every role's dashboard endpoint with the current token, so the backend's
// role enforcement is visible: only your own role returns 200, the others 403.
export function AccessCheck() {
  const [results, setResults] = useState<Record<string, number> | null>(null)
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    const out: Record<string, number> = {}
    for (const [role, path] of Object.entries(ENDPOINT)) {
      try {
        out[role] = (await api.get(`/dashboard/${path}`)).status
      } catch (e) {
        out[role] = (e as { response?: { status?: number } }).response?.status ?? 0
      }
    }
    setResults(out)
    setBusy(false)
  }

  return (
    <Section
      title="Access check"
      description="Calls each role's API endpoint with your session. The server, not the screen, decides."
      actions={
        <Button variant="secondary" size="sm" icon={<Lock className="size-3.5" />} onClick={() => void run()} loading={busy}>
          Run check
        </Button>
      }
    >
      {results ? (
        <ul className="divide-y divide-line text-sm">
          {Object.entries(results).map(([role, status]) => (
            <li key={role} className="flex items-center justify-between py-2 first:pt-0 last:pb-0">
              <span>{ROLE_LABEL[role as Role]} endpoint</span>
              <Badge tone={status === 200 ? 'green' : 'red'}>{status === 200 ? '200 allowed' : `${status} denied`}</Badge>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Run the check to see which endpoints your role may call.</p>
      )}
    </Section>
  )
}

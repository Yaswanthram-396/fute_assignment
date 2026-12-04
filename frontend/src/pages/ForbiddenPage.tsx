import { ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { ROLE_HOME } from '../auth/types'
import { buttonClass } from '../components/ui/Button'
import { EmptyState } from '../components/ui/feedback'
import { Section } from '../components/ui/PageHeader'

// Shown inside the app shell, so the user can still navigate or sign out.
export function ForbiddenPage() {
  const { user } = useAuth()
  return (
    <div className="mx-auto max-w-xl pt-8">
      <Section flush>
        <EmptyState
          icon={ShieldAlert}
          title="Access denied"
          action={
            <Link to={user ? ROLE_HOME[user.role] : '/login'} className={buttonClass()}>
              Go to my overview
            </Link>
          }
        >
          Your role does not have access to that page. The server enforces this on every request, not just on screen.
        </EmptyState>
      </Section>
    </div>
  )
}

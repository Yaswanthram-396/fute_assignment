import { Building, Menu } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { Logo } from './Logo'
import { NotificationPanel } from './NotificationPanel'
import { UserMenu } from './UserMenu'

// Sticky top bar: menu button (small screens), organisation identity,
// notification bell and the user menu (name, role, sign out).
export function TopNavigation({ onMenu }: { onMenu: () => void }) {
  const { user } = useAuth()
  if (!user) return null

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-6 lg:px-8">
      <button
        onClick={onMenu}
        aria-label="Open navigation"
        aria-controls="app-sidebar"
        className="-ml-1 rounded-lg p-2 text-muted hover:bg-soft hover:text-ink lg:hidden"
      >
        <Menu className="size-5" />
      </button>
      <div className="lg:hidden">
        <Logo />
      </div>

      <div className="hidden items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-1.5 lg:flex">
        <Building className="size-4 text-sage" aria-hidden />
        <span className="text-sm font-medium text-ink">{user.organisation.name}</span>
        <span className="text-xs text-muted">workspace</span>
      </div>

      <div className="ml-auto flex items-center gap-1">
        <NotificationPanel />
        <UserMenu />
      </div>
    </header>
  )
}

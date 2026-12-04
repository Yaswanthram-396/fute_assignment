import { Bell, Building2, CheckCheck, ClipboardCheck, LayoutDashboard, X, type LucideIcon } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import type { Role } from '../../auth/types'
import { useNotifications } from '../../notifications/NotificationsContext'
import { Logo } from './Logo'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  badge?: 'notifications'
}

// Role-specific navigation. Only items that lead to a working screen are listed.
// (Hiding links is a convenience; the API enforces access on every request.)
const NAV: Record<Role, NavItem[]> = {
  DESIGNER: [
    { to: '/designer', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/projects', label: 'Projects', icon: Building2 },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: 'notifications' },
  ],
  REVIEWER: [
    { to: '/reviewer', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/reviewer/reviews', label: 'Reviews', icon: ClipboardCheck },
    { to: '/projects', label: 'Projects', icon: Building2 },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: 'notifications' },
  ],
  MARKETING: [
    { to: '/marketing', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/marketing/changes', label: 'Approved changes', icon: CheckCheck },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: 'notifications' },
  ],
}

export function AppSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth()
  const { unreadCount } = useNotifications()
  if (!user) return null

  return (
    <>
      {/* Mobile backdrop */}
      {open && <div className="fixed inset-0 z-30 bg-ink/40 lg:hidden" onClick={onClose} aria-hidden />}

      <aside
        id="app-sidebar"
        aria-label="Main navigation"
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-surface transition-transform duration-200 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between px-5">
          <Logo />
          <button onClick={onClose} aria-label="Close navigation" className="rounded-lg p-1.5 text-muted hover:bg-soft lg:hidden">
            <X className="size-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV[user.role].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onClose}
              className={({ isActive }) =>
                `group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive ? 'bg-soft text-brand' : 'text-muted hover:bg-soft/70 hover:text-ink'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon className={`size-[18px] ${isActive ? 'text-brand' : 'text-sage group-hover:text-brand'}`} aria-hidden />
                  <span className="flex-1">{item.label}</span>
                  {item.badge === 'notifications' && unreadCount > 0 && (
                    <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-5 text-white">{unreadCount}</span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-line p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">Organisation</p>
          <p className="mt-1 text-sm font-medium text-ink">{user.organisation.name}</p>
        </div>
      </aside>
    </>
  )
}

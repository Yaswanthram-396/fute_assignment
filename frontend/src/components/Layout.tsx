import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { NotificationsProvider } from '../notifications/NotificationsContext'
import { AppSidebar } from './shell/AppSidebar'
import { TopNavigation } from './shell/TopNavigation'
import { Skeleton } from './ui/feedback'

// The shell every signed-in page shares: sidebar, top bar and a centred content
// column. Only the navigation items differ by role.
export function Layout() {
  const { user, status } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const { pathname } = useLocation()

  // Close the mobile menu after navigating, and when Escape is pressed.
  useEffect(() => setMenuOpen(false), [pathname])
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen])

  if (status === 'loading') {
    return (
      <div className="min-h-screen p-8" role="status" aria-label="Loading">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="mt-6 h-40 w-full" />
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />

  return (
    <NotificationsProvider>
      <div className="min-h-screen">
        <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:shadow-pop">
          Skip to content
        </a>
        <AppSidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
        <div className="lg:pl-64">
          <TopNavigation onMenu={() => setMenuOpen(true)} />
          <main id="content" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
            <Outlet />
          </main>
        </div>
      </div>
    </NotificationsProvider>
  )
}

import { ChevronDown, LogOut } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { ROLE_LABEL } from '../../auth/types'
import { initials } from '../../lib/format'
import { useDismiss } from '../../lib/useDismiss'

export function UserMenu() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(ref, open, close)
  if (!user) return null

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        className="flex items-center gap-2.5 rounded-lg p-1 pr-2 transition-colors hover:bg-soft"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-sage-soft text-xs font-semibold text-brand">
          {initials(user.name)}
        </span>
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-sm font-medium text-ink">{user.name}</span>
          <span className="block text-xs text-muted">{ROLE_LABEL[user.role]}</span>
        </span>
        <ChevronDown className="hidden size-4 text-muted sm:block" aria-hidden />
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-64 rounded-xl border border-line bg-surface shadow-pop">
          <div className="border-b border-line px-4 py-3">
            <p className="text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
            <p className="mt-2 text-xs text-muted">
              {ROLE_LABEL[user.role]} · {user.organisation.name}
            </p>
          </div>
          <div className="p-1.5">
            <button
              onClick={() => void logout()}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ink transition-colors hover:bg-soft"
            >
              <LogOut className="size-4 text-muted" aria-hidden /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

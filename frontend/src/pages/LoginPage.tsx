import { Eye, EyeOff, FileDiff, KeyRound, ShieldCheck, Users } from 'lucide-react'
import { useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { errorMessage } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { ROLE_HOME } from '../auth/types'
import { Badge } from '../components/Badge'
import { Logo } from '../components/shell/Logo'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/forms'
import { Alert } from '../components/ui/feedback'
import { initials } from '../lib/format'

const POINTS = [
  { icon: FileDiff, title: 'See exactly what changed', text: 'Every revision is compared with the last, with evidence from both versions.' },
  { icon: ShieldCheck, title: 'Nothing goes out unreviewed', text: 'Changes reach Marketing only after an authorised reviewer approves them.' },
  { icon: Users, title: 'Built for every team', text: 'Designers, reviewers and marketing each work in a view made for them.' },
]

// Test accounts for the assessment demo. They are seeded by `npm run db:seed`.
// Remove this block (and DEMO_PASSWORD) before the app holds real users.
const DEMO_PASSWORD = 'Password123!'
const DEMO_ACCOUNTS = [
  {
    organisation: 'Alpha',
    users: [
      { name: 'Alice Designer', email: 'designer@alpha.test', role: 'Designer' },
      { name: 'Arun Reviewer', email: 'reviewer@alpha.test', role: 'Reviewer' },
      { name: 'Maya Marketing', email: 'marketing@alpha.test', role: 'Marketing' },
    ],
  },
  {
    organisation: 'Beta',
    users: [
      { name: 'Bella Designer', email: 'designer@beta.test', role: 'Designer' },
      { name: 'Ben Reviewer', email: 'reviewer@beta.test', role: 'Reviewer' },
      { name: 'Bruno Marketing', email: 'marketing@beta.test', role: 'Marketing' },
    ],
  },
]

export function LoginPage() {
  const { user, status, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (status === 'authenticated' && user) return <Navigate to={ROLE_HOME[user.role]} replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setServerError(null)
    const next: typeof errors = {}
    if (!email.trim()) next.email = 'Enter your email address.'
    else if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = 'Enter a valid email address.'
    if (!password) next.password = 'Enter your password.'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setSubmitting(true)
    try {
      const u = await login(email.trim(), password)
      // Return to the page the user wanted only if their role may open it.
      const from = (location.state as { from?: string } | null)?.from
      navigate(from === ROLE_HOME[u.role] ? from : ROLE_HOME[u.role], { replace: true })
    } catch (err) {
      setServerError(errorMessage(err, 'Could not sign in. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="grid h-dvh grid-rows-[minmax(0,1fr)] overflow-hidden lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* Brand panel */}
      <aside className="relative hidden min-h-0 flex-col overflow-hidden bg-brand px-12 py-10 text-white lg:flex xl:px-16">
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(white 1px, transparent 1px), linear-gradient(90deg, white 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        <div className="relative">
          <Logo inverted />
        </div>
        <div className="relative my-auto w-full max-w-md py-8">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">
            When the design changes, everyone who needs to know, knows.
          </h2>
          <ul className="mt-10 space-y-6">
            {POINTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/10">
                  <Icon className="size-[18px]" aria-hidden />
                </div>
                <div>
                  <p className="text-sm font-medium">{title}</p>
                  <p className="mt-0.5 text-sm text-white/70">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/50">Project Change Desk</p>
      </aside>

      {/* Form */}
      <main className="flex min-h-0 flex-col overflow-y-auto px-6 py-8 sm:px-10">
        <div className="mx-auto my-auto flex max-h-full w-full max-w-[440px] flex-col">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <h1 className="text-2xl font-semibold text-ink">Sign in</h1>
          <p className="mt-1 text-sm text-muted">Use your work account to open your workspace.</p>

          <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
            {serverError && <Alert tone="error">{serverError}</Alert>}

            <Field label="Email" error={errors.email}>
              <Input
                type="email"
                autoComplete="username"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
              />
            </Field>

            <Field label="Password" error={errors.password}>
              <PasswordInput value={password} onChange={setPassword} visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />
            </Field>

            <Button type="submit" loading={submitting} className="w-full">
              {submitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          <section aria-labelledby="demo-accounts" className="mt-6 flex min-h-[15rem] flex-col rounded-xl border border-line bg-soft/60 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="demo-accounts" className="text-sm font-semibold text-ink">
                  Demo accounts
                </h2>
                <p className="mt-0.5 text-xs text-muted">Select one to fill in the form, then press Sign in.</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-1 text-xs text-muted">
                <KeyRound className="size-3.5 text-sage" aria-hidden />
                Password <code className="font-mono font-medium text-ink">{DEMO_PASSWORD}</code>
              </span>
            </div>

            <div className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
              {DEMO_ACCOUNTS.map((group) => (
                <div key={group.organisation}>
                  <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted">{group.organisation} organisation</p>
                  <ul className="space-y-1.5">
                    {group.users.map((u) => {
                      const selected = email === u.email
                      return (
                        <li key={u.email}>
                          <button
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              setEmail(u.email)
                              setPassword(DEMO_PASSWORD)
                              setErrors({})
                              setServerError(null)
                            }}
                            className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
                              selected ? 'border-brand bg-surface ring-1 ring-brand' : 'border-line bg-surface hover:border-sage'
                            }`}
                          >
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sage-soft text-xs font-semibold text-brand">
                              {initials(u.name)}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-ink">{u.name}</span>
                              <span className="block truncate text-xs text-muted">{u.email}</span>
                            </span>
                            <Badge tone="blue">{u.role}</Badge>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}

// Cloned with the id/aria props the Field adds, so it takes a plain props bag.
function PasswordInput({
  value,
  onChange,
  visible,
  onToggle,
  ...rest
}: {
  value: string
  onChange: (v: string) => void
  visible: boolean
  onToggle: () => void
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  return (
    <div className="relative">
      <Input
        type={visible ? 'text' : 'password'}
        autoComplete="current-password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pr-11"
        {...rest}
      />
      <button
        type="button"
        onClick={onToggle}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-muted hover:text-ink"
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  )
}

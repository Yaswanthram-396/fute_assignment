import { Eye, EyeOff, FileDiff, ShieldCheck, Users } from 'lucide-react'
import { useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { errorMessage } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { ROLE_HOME } from '../auth/types'
import { Logo } from '../components/shell/Logo'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/forms'
import { Alert } from '../components/ui/feedback'

const POINTS = [
  { icon: FileDiff, title: 'See exactly what changed', text: 'Every revision is compared with the last, with evidence from both versions.' },
  { icon: ShieldCheck, title: 'Nothing goes out unreviewed', text: 'Changes reach Marketing only after an authorised reviewer approves them.' },
  { icon: Users, title: 'Built for every team', text: 'Designers, reviewers and marketing each work in a view made for them.' },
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
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* Brand panel */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-brand p-12 text-white lg:flex">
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
        <div className="relative max-w-md">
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
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Logo />
          </div>
          <h1 className="text-2xl font-semibold text-ink">Sign in</h1>
          <p className="mt-1 text-sm text-muted">Use your work account to open your workspace.</p>

          <form onSubmit={onSubmit} noValidate className="mt-8 space-y-5">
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

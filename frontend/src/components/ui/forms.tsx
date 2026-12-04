import {
  cloneElement,
  useId,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'

const CONTROL =
  'block w-full rounded-lg border bg-surface px-3 text-sm text-ink placeholder:text-muted/70 transition-colors hover:border-sage focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:cursor-not-allowed disabled:bg-soft disabled:text-muted'

const controlClass = (invalid: boolean, extra = '') => `${CONTROL} ${invalid ? 'border-danger' : 'border-line'} ${extra}`

// Label + control + hint/error, wired together with ids so screen readers
// announce the label and the error message.
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string
  hint?: ReactNode
  error?: string | null
  children: ReactElement<{ id?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }>
}) {
  const id = useId()
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-ink">
        {label}
      </label>
      {cloneElement(children, { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  )
}

export function Input({ invalid = false, className = '', ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input className={controlClass(invalid || rest['aria-invalid'] === true, `h-10 ${className}`)} {...rest} />
}

export function Select({ invalid = false, className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select className={controlClass(invalid, `h-10 pr-8 ${className}`)} {...rest}>
      {children}
    </select>
  )
}

export function Textarea({ invalid = false, className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return <textarea className={controlClass(invalid || rest['aria-invalid'] === true, `py-2 ${className}`)} {...rest} />
}

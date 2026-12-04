const TONES = {
  slate: 'bg-slate-100 text-slate-700',
  amber: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
  green: 'bg-green-50 text-green-700',
  red: 'bg-red-50 text-red-700',
  blue: 'bg-blue-50 text-blue-700',
} as const

export function Badge({ tone = 'slate', children }: { tone?: keyof typeof TONES; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>
  )
}

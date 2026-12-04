// Tone names are semantic. They map onto the design tokens in index.css.
const TONES = {
  slate: 'bg-soft text-muted ring-1 ring-inset ring-line', // neutral
  green: 'bg-sage-soft text-brand', // approved / success
  amber: 'bg-accent-soft text-accent-ink', // pending / inferred (terracotta)
  red: 'bg-danger-soft text-danger', // rejected / failed
  blue: 'bg-soft text-brand ring-1 ring-inset ring-sage/40', // department / info
} as const

export type BadgeTone = keyof typeof TONES

export function Badge({ tone = 'slate', children }: { tone?: BadgeTone; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  )
}

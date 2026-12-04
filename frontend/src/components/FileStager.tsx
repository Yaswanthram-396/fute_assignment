import { ArrowDown, ArrowUp, FileText, UploadCloud, X } from 'lucide-react'
import { useRef, useState, type DragEvent } from 'react'
import { MAX_UPLOAD_MB } from '../api/projects'
import { formatBytes } from '../lib/format'
import { Badge } from './Badge'
import { Alert } from './ui/feedback'

const ACCEPTED = ['.txt', '.pdf']

// Quick checks so the user gets instant feedback. The backend repeats and
// enforces all of them; nothing here is a security control.
export function precheck(file: File): string | null {
  const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : ''
  if (!ACCEPTED.includes(ext)) return 'Only .txt and text-based .pdf files are supported.'
  if (file.size === 0) return 'That file is empty.'
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `That file is larger than ${MAX_UPLOAD_MB} MB.`
  return null
}

// Choose files and review them before anything is uploaded. The list is the
// upload order: the first file becomes `startVersion`, the next one after it,
// and so on. Nothing leaves the browser until the parent submits.
export function FileStager({
  files,
  onChange,
  startVersion,
  disabled = false,
}: {
  files: File[]
  onChange: (files: File[]) => void
  startVersion: number
  disabled?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [problems, setProblems] = useState<string[]>([])

  function add(picked: FileList | File[] | null) {
    const list = picked ? Array.from(picked) : []
    const accepted: File[] = []
    const rejected: string[] = []
    for (const f of list) {
      const problem = precheck(f)
      if (problem) rejected.push(`${f.name}: ${problem}`)
      else accepted.push(f)
    }
    setProblems(rejected)
    if (accepted.length) onChange([...files, ...accepted])
    if (inputRef.current) inputRef.current.value = '' // allow choosing the same file again
  }

  function move(from: number, to: number) {
    const next = [...files]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    onChange(next)
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    if (!disabled) add(e.dataTransfer.files)
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".txt,.pdf,text/plain,application/pdf"
        aria-label="Document files"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => add(e.target.files)}
      />

      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex w-full flex-col items-center rounded-xl border-2 border-dashed px-4 text-center transition-colors disabled:opacity-50 ${
          files.length ? 'py-4' : 'py-8'
        } ${dragging ? 'border-brand bg-soft' : 'border-line hover:border-sage hover:bg-soft/50'}`}
      >
        <UploadCloud className={files.length ? 'size-5 text-sage' : 'size-8 text-sage'} aria-hidden />
        <span className="mt-2 text-sm font-medium text-ink">{files.length ? 'Add more files' : 'Drop files here, or browse'}</span>
        <span className="mt-0.5 text-xs text-muted">.txt or .pdf · max {MAX_UPLOAD_MB} MB each</span>
      </button>

      {problems.length > 0 && (
        <div className="mt-3">
          <Alert tone="error">
            <ul className="space-y-0.5">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </Alert>
        </div>
      )}

      {files.length > 0 && (
        <ol className="mt-3 space-y-2" aria-label="Files ready to submit">
          {files.map((f, i) => (
            <li key={`${f.name}-${f.size}-${f.lastModified}-${i}`} className="flex items-center gap-3 rounded-xl border border-line bg-soft/50 p-2.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface text-sage">
                <FileText className="size-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{f.name}</p>
                <p className="text-xs text-muted">{formatBytes(f.size)}</p>
              </div>
              <Badge tone="blue">Will be v{startVersion + i}</Badge>
              {!disabled && (
                <div className="flex shrink-0 items-center">
                  <IconButton label={`Move ${f.name} earlier`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                    <ArrowUp className="size-4" />
                  </IconButton>
                  <IconButton label={`Move ${f.name} later`} disabled={i === files.length - 1} onClick={() => move(i, i + 1)}>
                    <ArrowDown className="size-4" />
                  </IconButton>
                  <IconButton label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))}>
                    <X className="size-4" />
                  </IconButton>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  )
}

import { FileText, UploadCloud, X } from 'lucide-react'
import { useRef, useState, type DragEvent } from 'react'
import { errorMessage } from '../api/client'
import { MAX_UPLOAD_MB, uploadDocument, type DocumentSummary } from '../api/projects'
import { formatBytes } from '../lib/format'
import { Button } from './ui/Button'
import { Alert } from './ui/feedback'
import { Section } from './ui/PageHeader'
import { useToast } from './ui/Toast'

const ACCEPTED = ['.txt', '.pdf']

// Quick checks so the user gets instant feedback. The backend repeats and
// enforces all of them; nothing here is a security control.
function precheck(file: File): string | null {
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
  if (!ACCEPTED.includes(ext)) return 'Only .txt and text-based .pdf files are supported.'
  if (file.size === 0) return 'That file is empty.'
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `That file is larger than ${MAX_UPLOAD_MB} MB.`
  return null
}

export function DocumentUpload({ projectId, onUploaded }: { projectId: string; onUploaded: (doc: DocumentSummary) => void }) {
  const { notify } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<number | null>(null) // null = not uploading
  const [dragging, setDragging] = useState(false)
  const busy = progress !== null

  function choose(f: File | null) {
    setFile(f)
    setError(f ? precheck(f) : null)
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    if (!busy) choose(e.dataTransfer.files?.[0] ?? null)
  }

  async function submit() {
    if (!file || busy || precheck(file)) return
    setError(null)
    setProgress(0)
    try {
      const doc = await uploadDocument(projectId, file, setProgress)
      notify('success', `Uploaded “${doc.fileName}” as version ${doc.versionNumber}.`)
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
      onUploaded(doc)
    } catch (err) {
      setError(errorMessage(err, 'Upload failed. Please try again.'))
    } finally {
      setProgress(null)
    }
  }

  return (
    <Section title="Upload a new version" description={`TXT or text-based PDF, up to ${MAX_UPLOAD_MB} MB. Earlier versions are always kept.`}>
      <input
        ref={inputRef}
        type="file"
        accept=".txt,.pdf,text/plain,application/pdf"
        aria-label="Document file"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => choose(e.target.files?.[0] ?? null)}
      />

      {!file ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex w-full flex-col items-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
            dragging ? 'border-brand bg-soft' : 'border-line hover:border-sage hover:bg-soft/50'
          }`}
        >
          <UploadCloud className="size-8 text-sage" aria-hidden />
          <span className="mt-3 text-sm font-medium text-ink">Drop a file here, or browse</span>
          <span className="mt-1 text-xs text-muted">.txt or .pdf · max {MAX_UPLOAD_MB} MB</span>
        </button>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-line bg-soft/50 p-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface text-sage">
            <FileText className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{file.name}</p>
            <p className="text-xs text-muted">{formatBytes(file.size)}</p>
          </div>
          {!busy && (
            <button
              type="button"
              onClick={() => {
                choose(null)
                if (inputRef.current) inputRef.current.value = ''
              }}
              aria-label="Remove selected file"
              className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      )}

      {busy && (
        <div className="mt-4" role="status" aria-live="polite">
          <div className="h-1.5 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-brand transition-[width] duration-200" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-muted">{progress < 100 ? `Uploading… ${progress}%` : 'Upload complete. Checking the document…'}</p>
        </div>
      )}

      {error && (
        <div className="mt-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      <Button onClick={() => void submit()} disabled={!file || !!precheck(file)} loading={busy} className="mt-4 w-full">
        {busy ? 'Uploading…' : 'Upload as next version'}
      </Button>
    </Section>
  )
}

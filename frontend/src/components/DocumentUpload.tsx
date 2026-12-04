import { useRef, useState, type FormEvent } from 'react'
import { errorMessage } from '../api/client'
import { MAX_UPLOAD_MB, uploadDocument, type DocumentSummary } from '../api/projects'

const ACCEPTED = ['.txt', '.pdf']

// Quick checks so the user gets instant feedback. The backend repeats and
// enforces all of them; nothing here is a security control.
function precheck(file: File): string | null {
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
  if (!ACCEPTED.includes(ext)) return 'Only .txt and text-based .pdf files are supported.'
  if (file.size === 0) return 'That file is empty.'
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `File is larger than ${MAX_UPLOAD_MB} MB.`
  return null
}

export function DocumentUpload({
  projectId,
  onUploaded,
}: {
  projectId: string
  onUploaded: (doc: DocumentSummary) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function choose(f: File | null) {
    setSuccess(null)
    setFile(f)
    setError(f ? precheck(f) : null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!file || busy) return
    setError(null)
    setSuccess(null)
    setBusy(true)
    try {
      const doc = await uploadDocument(projectId, file)
      setSuccess(`Uploaded "${doc.fileName}" as version ${doc.versionNumber}.`)
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
      onUploaded(doc)
    } catch (err) {
      setError(errorMessage(err, 'Upload failed. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-semibold">Upload a new version</h2>
      <p className="mt-1 text-xs text-slate-500">
        TXT or text-based PDF, up to {MAX_UPLOAD_MB} MB. Each upload becomes the next version; earlier versions are kept.
      </p>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          ref={inputRef}
          type="file"
          accept=".txt,.pdf,text/plain,application/pdf"
          aria-label="Document file"
          onChange={(e) => choose(e.target.files?.[0] ?? null)}
          className="block w-full text-sm text-slate-600 file:mr-3 file:rounded file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-sm file:text-slate-700 hover:file:bg-slate-100"
        />
        <button
          type="submit"
          disabled={!file || busy || precheck(file) !== null}
          className="shrink-0 rounded bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {busy ? 'Uploading…' : 'Upload'}
        </button>
      </div>

      {error && <p role="alert" className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {success && <p role="status" className="mt-3 rounded bg-green-50 px-3 py-2 text-sm text-green-700">{success}</p>}
    </form>
  )
}

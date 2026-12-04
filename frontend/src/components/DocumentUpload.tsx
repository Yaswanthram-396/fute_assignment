import { useState } from 'react'
import { errorMessage } from '../api/client'
import { MAX_UPLOAD_MB, uploadDocument } from '../api/projects'
import { FileStager } from './FileStager'
import { Button } from './ui/Button'
import { Alert } from './ui/feedback'
import { Section } from './ui/PageHeader'
import { useToast } from './ui/Toast'

// Staged upload: pick files, check the order, then press Submit. Files are sent
// one after another so each becomes the next version number, in the order shown.
export function DocumentUpload({ projectId, nextVersion, onUploaded }: { projectId: string; nextVersion: number; onUploaded: () => void }) {
  const { notify } = useToast()
  const [files, setFiles] = useState<File[]>([])
  const [error, setError] = useState<string | null>(null)
  const [current, setCurrent] = useState<{ index: number; total: number; percent: number } | null>(null)
  const busy = current !== null

  async function submit() {
    if (files.length === 0 || busy) return
    setError(null)
    const queue = [...files]
    const total = queue.length
    let done = 0
    try {
      for (const file of queue) {
        setCurrent({ index: done + 1, total, percent: 0 })
        await uploadDocument(projectId, file, (percent) => setCurrent({ index: done + 1, total, percent }))
        done += 1
        setFiles((prev) => prev.slice(1)) // uploaded files leave the list; failed ones stay
      }
      notify('success', total === 1 ? `Uploaded “${queue[0].name}”.` : `Uploaded ${total} files.`)
    } catch (err) {
      setError(
        `${errorMessage(err, 'Upload failed. Please try again.')}${done > 0 ? ` ${done} of ${total} files were saved; the rest are still in the list.` : ''}`,
      )
    } finally {
      setCurrent(null)
      if (done > 0) onUploaded()
    }
  }

  return (
    <Section
      title="Add versions"
      description={`TXT or text-based PDF, up to ${MAX_UPLOAD_MB} MB. Files are saved as consecutive versions in the order listed.`}
    >
      <FileStager files={files} onChange={setFiles} startVersion={nextVersion} disabled={busy} />

      {busy && current && (
        <div className="mt-4" role="status" aria-live="polite">
          <div className="h-1.5 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-brand transition-[width] duration-200" style={{ width: `${current.percent}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-muted">
            File {current.index} of {current.total}: {current.percent < 100 ? `uploading… ${current.percent}%` : 'checking the document…'}
          </p>
        </div>
      )}

      {error && (
        <div className="mt-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      <Button onClick={() => void submit()} disabled={files.length === 0} loading={busy} className="mt-4 w-full">
        {busy ? 'Submitting…' : files.length > 1 ? `Submit ${files.length} files` : 'Submit file'}
      </Button>
    </Section>
  )
}

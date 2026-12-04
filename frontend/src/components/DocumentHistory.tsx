import { ChevronDown, FileText, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { errorMessage } from '../api/client'
import { getDocument, removeDocument, type DocumentDetail, type DocumentSummary } from '../api/projects'
import { formatBytes, formatDateTime } from '../lib/format'
import { Badge } from './Badge'
import { ConfirmationDialog } from './ui/ConfirmationDialog'
import { EmptyState } from './ui/feedback'
import { Section } from './ui/PageHeader'
import { useToast } from './ui/Toast'

// `onChanged` is given only to Designers: it turns on the Remove button.
export function DocumentHistory({ documents, onChanged }: { documents: DocumentSummary[]; onChanged?: () => void }) {
  return (
    <Section flush title="Version history" description="Newest first. A version is never overwritten; one uploaded by mistake can be removed until it has been compared.">
      {documents.length === 0 ? (
        <EmptyState icon={FileText} title="No documents yet">
          Upload the first version of this project's document to start its history.
        </EmptyState>
      ) : (
        <ol className="divide-y divide-line">
          {documents.map((d, i) => (
            <DocumentVersionItem key={d.id} doc={d} latest={i === 0} onChanged={onChanged} />
          ))}
        </ol>
      )}
    </Section>
  )
}

// One version: its number, file details, who uploaded it, and its extracted text on demand.
export function DocumentVersionItem({ doc, latest, onChanged }: { doc: DocumentSummary; latest: boolean; onChanged?: () => void }) {
  const { notify } = useToast()
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [detail, setDetail] = useState<DocumentDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function toggle() {
    const next = !open
    setOpen(next)
    if (next && !detail) {
      setError(null)
      try {
        setDetail(await getDocument(doc.id))
      } catch (e) {
        setError(errorMessage(e, 'Could not load the document'))
      }
    }
  }

  async function remove() {
    setRemoving(true)
    try {
      await removeDocument(doc.id)
      notify('success', `Removed version ${doc.versionNumber} (${doc.fileName}).`)
      setConfirming(false)
      onChanged?.()
    } catch (e) {
      setConfirming(false)
      notify('error', errorMessage(e, 'Could not remove this version'))
    } finally {
      setRemoving(false)
    }
  }

  return (
    <li className="px-5 py-4">
      <div className="flex items-start gap-4">
        <span
          className={`flex size-10 shrink-0 items-center justify-center rounded-lg text-sm font-semibold ${
            latest ? 'bg-brand text-white' : 'bg-soft text-brand'
          }`}
        >
          v{doc.versionNumber}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="break-all text-sm font-medium">{doc.fileName}</span>
            {latest && <Badge tone="green">Latest</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {doc.fileType} · {formatBytes(doc.sizeBytes)} · uploaded by {doc.uploadedBy.name} · {formatDateTime(doc.createdAt)}
          </p>
        </div>
        <button
          onClick={() => void toggle()}
          aria-expanded={open}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand hover:bg-soft"
        >
          {open ? 'Hide text' : 'View text'}
          <ChevronDown className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
        {onChanged && (
          <button
            onClick={() => setConfirming(true)}
            aria-label={`Remove version ${doc.versionNumber}`}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-danger hover:bg-danger-soft"
          >
            <Trash2 className="size-3.5" aria-hidden />
            Remove
          </button>
        )}
      </div>

      <ConfirmationDialog
        open={confirming}
        title={`Remove version ${doc.versionNumber}?`}
        confirmLabel="Remove version"
        tone="danger"
        loading={removing}
        onConfirm={() => void remove()}
        onCancel={() => setConfirming(false)}
      >
        “{doc.fileName}” and its stored file will be deleted. This cannot be undone. A version that has already been compared cannot be removed.
      </ConfirmationDialog>

      {open && (
        <div className="mt-3 pl-14">
          {error && <p className="text-sm text-danger">{error}</p>}
          {!error && !detail && <p className="text-sm text-muted">Loading…</p>}
          {detail && (
            <pre className="scroll-thin max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-canvas p-3 text-xs leading-5 text-ink">
              {detail.content}
            </pre>
          )}
        </div>
      )}
    </li>
  )
}

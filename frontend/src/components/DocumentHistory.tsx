import { useState } from 'react'
import { errorMessage } from '../api/client'
import { getDocument, type DocumentDetail, type DocumentSummary } from '../api/projects'
import { formatBytes, formatDateTime } from '../lib/format'

export function DocumentHistory({ documents }: { documents: DocumentSummary[] }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<DocumentDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function toggle(id: string) {
    if (openId === id) {
      setOpenId(null)
      return
    }
    setOpenId(id)
    setDetail(null)
    setError(null)
    try {
      setDetail(await getDocument(id))
    } catch (e) {
      setError(errorMessage(e, 'Could not load the document'))
    }
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="text-sm font-semibold">Version history</h2>
      </div>

      {documents.length === 0 ? (
        <p className="px-5 py-4 text-sm text-slate-500">No documents uploaded yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">Version</th>
                <th className="px-3 py-2 font-medium">File</th>
                <th className="px-3 py-2 font-medium">Uploaded by</th>
                <th className="px-3 py-2 font-medium">Uploaded</th>
                <th className="px-5 py-2" />
              </tr>
            </thead>
            <tbody>
              {documents.map((d) => (
                <DocumentRow key={d.id} d={d} open={openId === d.id} onToggle={() => void toggle(d.id)} detail={detail} error={error} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function DocumentRow({
  d,
  open,
  onToggle,
  detail,
  error,
}: {
  d: DocumentSummary
  open: boolean
  onToggle: () => void
  detail: DocumentDetail | null
  error: string | null
}) {
  return (
    <>
      <tr className="border-t border-slate-100 align-top">
        <td className="px-5 py-3">
          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">v{d.versionNumber}</span>
        </td>
        <td className="px-3 py-3">
          <div className="break-all font-medium">{d.fileName}</div>
          <div className="text-xs text-slate-500">{d.fileType} · {formatBytes(d.sizeBytes)}</div>
        </td>
        <td className="px-3 py-3">{d.uploadedBy.name}</td>
        <td className="whitespace-nowrap px-3 py-3 text-slate-600">{formatDateTime(d.createdAt)}</td>
        <td className="px-5 py-3 text-right">
          <button onClick={onToggle} className="text-sm text-slate-700 underline-offset-2 hover:underline">
            {open ? 'Hide' : 'View text'}
          </button>
        </td>
      </tr>
      {open && (
        <tr className="bg-slate-50">
          <td colSpan={5} className="px-5 py-3">
            {error && <p className="text-sm text-red-700">{error}</p>}
            {!error && !detail && <p className="text-sm text-slate-500">Loading…</p>}
            {detail && detail.id === d.id && (
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded border border-slate-200 bg-white p-3 text-xs text-slate-800">
                {detail.content}
              </pre>
            )}
          </td>
        </tr>
      )}
    </>
  )
}

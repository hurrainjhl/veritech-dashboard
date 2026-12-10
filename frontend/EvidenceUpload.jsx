import { useRef, useState } from 'react'
import { UploadCloud, Loader2, Play } from 'lucide-react'

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}

function FileStatus({ status }) {
  const styles = {
    Queued: 'border-line text-mute',
    Processing: 'border-accent/40 bg-accent/10 text-accent',
    Processed: 'border-ok/40 bg-ok/10 text-ok',
  }
  return (
    <span className={`rounded-md border px-2 py-0.5 text-xs ${styles[status]}`}>{status}</span>
  )
}

export default function EvidenceUpload({ files, onFilesAdded, onProcess, isProcessing }) {
  const [isDragging, setIsDragging] = useState(false)
  const inputRef = useRef(null)
  const canProcess = !isProcessing && files.some((f) => f.status === 'Queued')

  const handleDrop = (e) => {
    e.preventDefault()
    setIsDragging(false)
    if (e.dataTransfer.files?.length) onFilesAdded(Array.from(e.dataTransfer.files))
  }

  const handleBrowse = (e) => {
    if (e.target.files?.length) onFilesAdded(Array.from(e.target.files))
    e.target.value = '' // allow picking the same file again
  }

  return (
    <section className="rounded-lg border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <h2 className="text-sm font-semibold text-ink">Evidence upload</h2>
        <button
          type="button"
          onClick={onProcess}
          disabled={!canProcess}
          className="flex items-center gap-2 rounded-lg bg-accent px-3.5 py-2 text-sm font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isProcessing ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
          Process Evidence
        </button>
      </div>

      <div className="p-5">
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-9 text-center transition-colors ${
            isDragging ? 'border-accent bg-accent/5' : 'border-line bg-sunken/50'
          }`}
        >
          <UploadCloud size={26} className={isDragging ? 'text-accent' : 'text-mute'} />
          <p className="mt-3 text-sm font-medium text-ink">Drop evidence here to start analysis</p>
          <p className="mt-1 text-xs text-mute">
            Disk images, documents, chats, logs and more. Nothing leaves this machine.
          </p>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-4 rounded-lg border border-line bg-panel px-3.5 py-1.5 text-sm text-ink transition-colors hover:border-accent"
          >
            Browse files
          </button>
          <input ref={inputRef} type="file" multiple className="hidden" onChange={handleBrowse} />
        </div>

        <div className="mt-5 overflow-hidden rounded-lg border border-line">
          <table className="w-full text-left text-sm">
            <thead className="bg-sunken text-xs text-mute">
              <tr>
                <th className="px-4 py-2.5 font-medium">File Name</th>
                <th className="px-4 py-2.5 font-medium">Size</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {files.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-sm text-mute">
                    No evidence uploaded yet.
                  </td>
                </tr>
              ) : (
                files.map((f) => (
                  <tr key={f.id}>
                    <td className="max-w-[260px] truncate px-4 py-2.5 text-ink" title={f.name}>
                      {f.name}
                    </td>
                    <td className="px-4 py-2.5 text-mute">{formatSize(f.size)}</td>
                    <td className="px-4 py-2.5 text-mute">{f.type}</td>
                    <td className="px-4 py-2.5">
                      <FileStatus status={f.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}

import { useEffect, useRef, useState } from 'react'
import Sidebar, { NAV_ITEMS } from './Sidebar'
import Header from './Header'
import EvidenceUpload from './EvidenceUpload'
import KnowledgeGraph from './KnowledgeGraph'
import AgentStatus, { AGENTS } from './AgentStatus'

const PROCESSING_MS = 3000

function Stat({ label, value }) {
  return (
    <div className="rounded-lg border border-line bg-panel px-5 py-4">
      <p className="text-xs text-mute">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-ink">{value}</p>
    </div>
  )
}

export default function Dashboard({ theme, setTheme, onLogout }) {
  const [active, setActive] = useState('dashboard')
  const [files, setFiles] = useState([])
  const [phase, setPhase] = useState('idle') // idle | processing | completed
  const timerRef = useRef(null)

  useEffect(() => () => clearTimeout(timerRef.current), [])

  const handleFilesAdded = (incoming) => {
    const added = incoming.map((file) => ({
      id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
      name: file.name,
      size: file.size,
      type: file.type || (file.name.includes('.') ? file.name.split('.').pop().toUpperCase() : 'Unknown'),
      status: 'Queued',
    }))
    setFiles((prev) => [...prev, ...added])
  }

  const handleProcess = () => {
    setPhase('processing')
    setFiles((prev) => prev.map((f) => (f.status === 'Queued' ? { ...f, status: 'Processing' } : f)))

    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      setFiles((prev) => prev.map((f) => (f.status === 'Processing' ? { ...f, status: 'Processed' } : f)))
      setPhase('completed')
    }, PROCESSING_MS)
  }

  const showMain = active === 'dashboard' || active === 'evidence'
  const activeLabel = NAV_ITEMS.find((i) => i.id === active)?.label

  return (
    <div className="flex h-screen overflow-hidden bg-app">
      <Sidebar active={active} onSelect={setActive} onLogout={onLogout} />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header theme={theme} setTheme={setTheme} />

        <main className="flex-1 overflow-y-auto p-6">
          {showMain ? (
            <div className="mx-auto max-w-[1400px] space-y-6">
              <div className="grid grid-cols-3 gap-4">
                <Stat label="Evidence items" value={files.length} />
                <Stat label="Files processed" value={files.filter((f) => f.status === 'Processed').length} />
                <Stat label="Active agents" value={phase === 'processing' ? AGENTS.length : 0} />
              </div>

              <div className="grid grid-cols-3 items-start gap-6">
                <div className="col-span-2 space-y-6">
                  <EvidenceUpload
                    files={files}
                    onFilesAdded={handleFilesAdded}
                    onProcess={handleProcess}
                    isProcessing={phase === 'processing'}
                  />
                  <KnowledgeGraph hasData={phase === 'completed'} />
                </div>
                <AgentStatus status={phase} />
              </div>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center">
              <div className="text-center">
                <h2 className="text-base font-semibold text-ink">{activeLabel}</h2>
                <p className="mt-1 text-sm text-mute">This section isn't built yet.</p>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

import { Check, Loader2 } from 'lucide-react'

export const AGENTS = [
  'Entity Extraction',
  'Timeline Construction',
  'Communication Analysis',
  'Location Analysis',
  'Financial Analysis',
  'Steganography Detection',
  'Encrypted File Detection',
  'Vault Application Detection',
]

function StatusBadge({ status }) {
  if (status === 'processing') {
    return (
      <span className="flex items-center gap-1.5 text-xs font-medium text-accent">
        <Loader2 size={14} className="animate-spin" />
        Processing...
      </span>
    )
  }
  if (status === 'completed') {
    return (
      <span className="flex items-center gap-1.5 text-xs font-medium text-ok">
        <Check size={14} />
        Completed
      </span>
    )
  }
  return (
    <span className="flex items-center gap-1.5 text-xs text-mute">
      <span className="h-2 w-2 rounded-full bg-mute/50" />
      Idle
    </span>
  )
}

export default function AgentStatus({ status }) {
  return (
    <section className="rounded-lg border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <h2 className="text-sm font-semibold text-ink">Agent status</h2>
        <span className="text-xs text-mute">{AGENTS.length} agents</span>
      </div>
      <ul className="divide-y divide-line">
        {AGENTS.map((name) => (
          <li key={name} className="flex items-center justify-between px-5 py-3">
            <span className="text-sm text-ink">{name}</span>
            <StatusBadge status={status} />
          </li>
        ))}
      </ul>
    </section>
  )
}

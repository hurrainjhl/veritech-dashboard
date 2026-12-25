import { Check, Loader2, Circle } from 'lucide-react'

export const AGENTS = [
  { name: 'Entity Extraction' },
  { name: 'Timeline Reconstruction' },
  { name: 'Communication Analysis' },
  { name: 'Location Analysis' },
  { name: 'Financial Analysis' },
  { name: 'Steganography Analysis' },
  { name: 'Encrypted File Analysis' },
  { name: 'Vault App Analysis' },
]

type Phase = 'idle' | 'processing' | 'completed'
type AgentState = 'idle' | 'processing' | 'completed' | 'failed'

function StatusBadge({ state }: { state: AgentState }) {
  if (state === 'failed') {
    return <span className="text-xs font-medium text-red-400">Failed</span>
  }
  if (state === 'processing') {
    return (
      <span className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--color-gold)' }}>
        <Loader2 size={12} className="animate-spin" />
        Processing
      </span>
    )
  }
  if (state === 'completed') {
    return (
      <span className="flex items-center gap-1.5 text-xs font-medium text-success">
        <Check size={12} />
        Completed
      </span>
    )
  }
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <Circle size={8} className="opacity-40" />
      Idle
    </span>
  )
}

interface AgentStatusProps {
  status: Phase
}

export default function AgentStatus({ status }: AgentStatusProps) {
  // This dashboard runs a browser-local preview, not the eight backend agents.
  // Their per-case execution state is shown in the authoritative Case Workspace.
  const agentStates = AGENTS.map(() => 'idle' as AgentState)
  const completedCount = agentStates.filter((s) => s === 'completed').length
  const processingCount = agentStates.filter((s) => s === 'processing').length
  const failedCount = agentStates.filter((s) => s === 'failed').length

  return (
    <section
      className="rounded-xl border overflow-hidden"
      style={{
        borderColor: 'var(--color-border)',
        background: 'var(--color-surface)',
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-5 py-4 border-b"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <div>
          <h2 className="text-sm font-semibold text-foreground">Agent Status</h2>
          <p className="mt-1 text-[10px] text-muted-foreground">Per-case execution is reported in the Case Workspace, not by this local preview.</p>
        </div>
        <div className="flex items-center gap-2">
          {processingCount > 0 && (
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded"
              style={{ background: 'rgba(232,184,75,0.15)', color: 'var(--color-gold)' }}
            >
              {processingCount} running
            </span>
          )}
          {completedCount > 0 && (
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded"
              style={{ background: 'rgba(34,197,94,0.12)', color: '#22c55e' }}
            >
              {completedCount}/{AGENTS.length}
            </span>
          )}
          {failedCount > 0 && (
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded"
              style={{ background: 'rgba(239,68,68,0.12)', color: '#ef4444' }}
            >
              {failedCount} failed
            </span>
          )}
          {processingCount === 0 && completedCount === 0 && (
            <span className="text-xs text-muted-foreground">{AGENTS.length} agents</span>
          )}
        </div>
      </div>

      {/* Agent list */}
      <ul className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
        {AGENTS.map((agent, i) => {
          const state = agentStates[i]
          return (
            <li
              key={agent.name}
              className="flex items-center justify-between px-5 py-3 transition-colors"
              style={{
                background:
                  state === 'processing'
                    ? 'rgba(232,184,75,0.04)'
                    : state === 'completed'
                    ? 'rgba(34,197,94,0.03)'
                    : 'transparent',
              }}
            >
              <div className="flex items-center gap-2.5">
                {/* Progress dot */}
                <span
                  className={`h-1.5 w-1.5 rounded-full flex-shrink-0 transition-colors ${
                    state === 'completed'
                      ? 'bg-success'
                      : state === 'processing'
                      ? 'animate-pulse'
                      : 'bg-muted-foreground/20'
                  }`}
                  style={
                    state === 'processing'
                      ? { background: 'var(--color-gold)' }
                      : undefined
                  }
                />
                <span className="text-sm text-foreground">{agent.name}</span>
              </div>
              <StatusBadge state={state} />
            </li>
          )
        })}
      </ul>

      {/* Footer summary */}
      {status !== 'idle' && (
        <div
          className="px-5 py-3 text-[11px] border-t"
          style={{ borderColor: 'var(--color-border)', color: '#6b7280' }}
        >
          {failedCount > 0
            ? `${failedCount} analysis step${failedCount === 1 ? '' : 's'} failed.`
            : status === 'completed'
            ? 'Local preview complete. Backend agent execution is tracked in the case workspace.'
            : 'This dashboard preview does not report backend agent execution status.'}
        </div>
      )}
    </section>
  )
}

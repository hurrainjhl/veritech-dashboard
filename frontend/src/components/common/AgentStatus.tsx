import { useEffect, useState } from 'react'
import { Check, Loader2, Circle } from 'lucide-react'

export const AGENTS = [
  { name: 'Entity Extraction',          delayMs: 0    },
  { name: 'Timeline Construction',      delayMs: 400  },
  { name: 'Communication Analysis',     delayMs: 800  },
  { name: 'Location Analysis',          delayMs: 1200 },
  { name: 'Financial Analysis',         delayMs: 1600 },
  { name: 'Steganography Detection',    delayMs: 2000 },
  { name: 'Encrypted File Detection',   delayMs: 2400 },
  { name: 'Vault Application Detection',delayMs: 2800 },
]

type Phase = 'idle' | 'processing' | 'completed'
type AgentState = 'idle' | 'processing' | 'completed'

function StatusBadge({ state }: { state: AgentState }) {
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
  const [agentStates, setAgentStates] = useState<AgentState[]>(
    AGENTS.map(() => 'idle')
  )

  useEffect(() => {
    // Reset all to idle whenever status changes
    setAgentStates(AGENTS.map(() => 'idle'))

    if (status === 'idle') return

    const timers: ReturnType<typeof setTimeout>[] = []

    AGENTS.forEach((agent, i) => {
      // Start processing after staggered delay
      timers.push(
        setTimeout(() => {
          setAgentStates((prev) => {
            const next = [...prev]
            next[i] = 'processing'
            return next
          })
        }, agent.delayMs)
      )

      // Complete 800ms after starting
      timers.push(
        setTimeout(() => {
          setAgentStates((prev) => {
            const next = [...prev]
            // If the overall phase went back to idle, don't mark completed
            next[i] = 'completed'
            return next
          })
        }, agent.delayMs + 800)
      )
    })

    return () => timers.forEach(clearTimeout)
  }, [status])

  const completedCount = agentStates.filter((s) => s === 'completed').length
  const processingCount = agentStates.filter((s) => s === 'processing').length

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
        <h2 className="text-sm font-semibold text-foreground">Agent Status</h2>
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
          {status === 'completed'
            ? `All ${AGENTS.length} agents completed successfully.`
            : `Agents processing evidence — ${completedCount}/${AGENTS.length} done.`}
        </div>
      )}
    </section>
  )
}

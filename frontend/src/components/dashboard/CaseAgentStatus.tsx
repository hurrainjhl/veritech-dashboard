import {
  Users,
  Clock,
  Brain,
  MapPin,
  Wallet,
  ScanEye,
  LockKeyhole,
  Smartphone,
  CheckCircle2,
  Loader2,
  Circle,
  AlertTriangle,
  XCircle,
  PowerOff,
} from 'lucide-react';
import type { AgentStatusDetail } from '../../services/api';

export interface AgentRowItem {
  name: string;
  description: string;
  status: string;
  details?: string | null;
  assignedModel?: string | null;
}

// Canonical keys MUST match backend/app/services/agent_registry.py DISPLAY_NAME_BY_KEY.
const DEFAULT_AGENTS: Array<{
  key: string;
  name: string;
  description: string;
  Icon: typeof Users;
}> = [
  {
    key: 'Entity Extraction',
    name: 'Entity Extraction',
    description: 'Extracts people, IPs, emails & wallets',
    Icon: Users,
  },
  {
    key: 'Timeline Reconstruction',
    name: 'Timeline Reconstruction',
    description: 'Aligns timestamps across evidence',
    Icon: Clock,
  },
  {
    key: 'Communication Analysis',
    name: 'Communication Analysis',
    description: 'Literal indicators plus DistilBERT SST-2 sentiment',
    Icon: Brain,
  },
  {
    key: 'Location Analysis',
    name: 'Location Analysis',
    description: 'Extracts explicit place and EXIF GPS mentions',
    Icon: MapPin,
  },
  {
    key: 'Financial Analysis',
    name: 'Financial Analysis',
    description: 'Extracts transactions and evidence-backed anomalies',
    Icon: Wallet,
  },
  {
    key: 'Steganography Analysis',
    name: 'Steganography Analysis',
    description: 'Reviews image-parser indicators only',
    Icon: ScanEye,
  },
  {
    key: 'Encrypted File Analysis',
    name: 'Encrypted File Analysis',
    description: 'Entropy/RF classifier plus optional LLM summary',
    Icon: LockKeyhole,
  },
  {
    key: 'Vault App Analysis',
    name: 'Vault App Analysis',
    description: 'Vault-app indicators (RF blocked pending schema)',
    Icon: Smartphone,
  },
];

interface CaseAgentStatusProps {
  agentStatuses?: Record<string, string>;
  agentDetails?: AgentStatusDetail[];
}

function normalizeStatus(raw: string | undefined): string {
  const value = (raw || 'pending').toLowerCase();
  if (value === 'processing') return 'running';
  return value;
}

export function CaseAgentStatus({
  agentStatuses = {},
  agentDetails = [],
}: CaseAgentStatusProps) {
  const detailsByName = new Map<string, AgentStatusDetail>();
  for (const item of agentDetails) {
    detailsByName.set(item.agent_name, item);
  }

  const rows = DEFAULT_AGENTS.map((agent) => {
    const detailRecord = detailsByName.get(agent.key);
    const status = normalizeStatus(agentStatuses[agent.key] || detailRecord?.status);
    return {
      ...agent,
      status,
      details: detailRecord?.details ?? null,
      assignedModel: detailRecord?.assigned_model ?? null,
    };
  });

  const completedCount = rows.filter((r) => r.status === 'completed').length;
  const readyCount = rows.filter((r) => r.status === 'ready').length;
  const unavailableCount = rows.filter((r) => r.status === 'unavailable').length;
  const failedCount = rows.filter((r) => r.status === 'failed').length;

  return (
    <section className="rounded-xl border shadow-sm overflow-hidden" style={{ background: "var(--color-surface)", borderColor: "var(--color-border)" }}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b" style={{ borderColor: "var(--color-border)", background: "var(--color-surface-2)" }}>
        <div>
          <h2 className="text-sm font-semibold text-foreground">Agent Status</h2>
          <p className="text-[11px] text-muted-foreground">8 AI Forensic Agents</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {completedCount > 0 && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              {completedCount}/8 Done
            </span>
          )}
          {readyCount > 0 && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
              {readyCount} Ready
            </span>
          )}
          {unavailableCount > 0 && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
              {unavailableCount} Unavailable
            </span>
          )}
          {failedCount > 0 && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-500/15 text-rose-400 border border-rose-500/30">
              {failedCount} Failed
            </span>
          )}
          {completedCount === 0 && readyCount === 0 && unavailableCount === 0 && failedCount === 0 && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
              0/8 Done
            </span>
          )}
        </div>
      </div>

      {/* 8 Agent Rows */}
      <ul className="divide-y" style={{ borderColor: "var(--color-border)" }}>
        {rows.map((agent) => {
          const Icon = agent.Icon;
          const isCompleted = agent.status === 'completed';
          const isReady = agent.status === 'ready';
          const isRunning = agent.status === 'running';
          const isInitializing = agent.status === 'initializing';
          const isUnavailable = agent.status === 'unavailable';
          const isFailed = agent.status === 'failed';

          const accentBg = isCompleted
            ? 'rgba(16, 185, 129, 0.12)'
            : isReady
            ? 'rgba(56, 189, 248, 0.12)'
            : isRunning || isInitializing
            ? 'rgba(245, 176, 65, 0.14)'
            : isUnavailable
            ? 'rgba(245, 158, 11, 0.12)'
            : isFailed
            ? 'rgba(244, 63, 94, 0.12)'
            : 'rgba(51, 65, 85, 0.35)';

          const accentBorder = isCompleted
            ? 'rgba(16, 185, 129, 0.3)'
            : isReady
            ? 'rgba(56, 189, 248, 0.3)'
            : isRunning || isInitializing
            ? 'rgba(245, 176, 65, 0.4)'
            : isUnavailable
            ? 'rgba(245, 158, 11, 0.35)'
            : isFailed
            ? 'rgba(244, 63, 94, 0.35)'
            : 'rgba(71, 85, 105, 0.5)';

          const accentColor = isCompleted
            ? '#34D399'
            : isReady
            ? '#38BDF8'
            : isRunning || isInitializing
            ? '#F5B041'
            : isUnavailable
            ? '#FBBF24'
            : isFailed
            ? '#FB7185'
            : '#94A3B8';

          return (
            <li
              key={agent.key}
              className="px-4 py-3 transition-colors hover:bg-surface-2 border-b last:border-b-0" style={{ borderColor: "var(--color-border)" }}
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 border"
                    style={{
                      backgroundColor: accentBg,
                      borderColor: accentBorder,
                      color: accentColor,
                    }}
                  >
                    <Icon size={14} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {agent.name}
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate">
                      {agent.description}
                    </p>
                  </div>
                </div>

                <div className="flex-shrink-0">
                  {isCompleted ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                      <CheckCircle2 size={12} />
                      COMPLETED
                    </span>
                  ) : isReady ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-300">
                      <CheckCircle2 size={12} />
                      READY
                    </span>
                  ) : isInitializing ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#F5B041]">
                      <Loader2 size={11} className="animate-spin" />
                      INITIALIZING
                    </span>
                  ) : isRunning ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#F5B041]">
                      <Loader2 size={11} className="animate-spin" />
                      RUNNING
                    </span>
                  ) : isUnavailable ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                      <PowerOff size={11} />
                      UNAVAILABLE
                    </span>
                  ) : isFailed ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-400">
                      <XCircle size={11} />
                      FAILED
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                      <Circle size={9} />
                      PENDING
                    </span>
                  )}
                </div>
              </div>

              {(agent.details || agent.assignedModel) && (
                <div className="mt-1 pl-9 space-y-0.5">
                  {agent.details && (
                    <p
                      className={`text-[10px] leading-snug flex items-start gap-1 ${
                        isFailed
                          ? 'text-rose-300/90'
                          : isUnavailable
                          ? 'text-amber-200/90'
                          : 'text-muted-foreground'
                      }`}
                    >
                      {(isFailed || isUnavailable) && (
                        <AlertTriangle size={10} className="flex-shrink-0 mt-0.5" />
                      )}
                      <span className="break-words">{agent.details}</span>
                    </p>
                  )}
                  {agent.assignedModel && (
                    <p className="text-[9px] text-muted-foreground font-mono truncate">
                      Model: {agent.assignedModel}
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

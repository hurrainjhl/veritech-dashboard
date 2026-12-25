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
    <section className="rounded-lg border shadow-sm overflow-hidden" style={{ background: "var(--color-surface)", borderColor: "var(--color-border)" }}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b" style={{ borderColor: "var(--color-border)", background: "var(--color-surface-2)" }}>
        <div>
          <h2 className="text-sm font-semibold text-foreground">Agent status</h2>
          <p className="text-[11px] text-muted-foreground">Eight registered analysis agents</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {completedCount > 0 && (
            <span className="rounded border px-2 py-0.5 text-[10px] font-semibold" style={{ background: 'var(--color-surface-2)', color: 'var(--color-success)', borderColor: 'var(--color-success)' }}>
              {completedCount}/8 Done
            </span>
          )}
          {readyCount > 0 && (
            <span className="rounded border px-2 py-0.5 text-[10px] font-semibold" style={{ background: 'var(--color-surface-2)', color: 'var(--color-info)', borderColor: 'var(--color-info)' }}>
              {readyCount} Ready
            </span>
          )}
          {unavailableCount > 0 && (
            <span className="rounded border px-2 py-0.5 text-[10px] font-semibold" style={{ background: 'var(--color-surface-2)', color: 'var(--color-warning)', borderColor: 'var(--color-warning)' }}>
              {unavailableCount} Unavailable
            </span>
          )}
          {failedCount > 0 && (
            <span className="rounded border px-2 py-0.5 text-[10px] font-semibold" style={{ background: 'var(--color-surface-2)', color: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}>
              {failedCount} Failed
            </span>
          )}
          {completedCount === 0 && readyCount === 0 && unavailableCount === 0 && failedCount === 0 && (
            <span className="rounded border px-2 py-0.5 text-[10px] font-semibold" style={{ background: 'var(--color-surface-2)', color: 'var(--color-muted-foreground)', borderColor: 'var(--color-border)' }}>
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

          const accentColor = isCompleted
            ? 'var(--color-success)'
            : isReady
            ? 'var(--color-info)'
            : isRunning || isInitializing
            ? 'var(--color-warning)'
            : isUnavailable
            ? 'var(--color-warning)'
            : isFailed
            ? 'var(--color-danger)'
            : 'var(--color-muted-foreground)';
          const accentBg = 'var(--color-surface-2)';
          const accentBorder = isCompleted || isReady || isRunning || isInitializing || isUnavailable || isFailed
            ? accentColor
            : 'var(--color-border)';

          return (
            <li
              key={agent.key}
              className="px-4 py-3 transition-colors hover:bg-surface-2 border-b last:border-b-0" style={{ borderColor: "var(--color-border)" }}
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0 border"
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
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold" style={{ color: 'var(--color-success)' }}>
                      <CheckCircle2 size={12} />
                      COMPLETED
                    </span>
                  ) : isReady ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold" style={{ color: 'var(--color-info)' }}>
                      <CheckCircle2 size={12} />
                      READY
                    </span>
                  ) : isInitializing ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold" style={{ color: 'var(--color-warning)' }}>
                      <Loader2 size={11} className="animate-spin" />
                      INITIALIZING
                    </span>
                  ) : isRunning ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold" style={{ color: 'var(--color-warning)' }}>
                      <Loader2 size={11} className="animate-spin" />
                      RUNNING
                    </span>
                  ) : isUnavailable ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold" style={{ color: 'var(--color-warning)' }}>
                      <PowerOff size={11} />
                      UNAVAILABLE
                    </span>
                  ) : isFailed ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold" style={{ color: 'var(--color-danger)' }}>
                      <XCircle size={11} />
                      FAILED
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px]" style={{ color: 'var(--color-muted-foreground)' }}>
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
                          ? 'text-danger'
                          : isUnavailable
                          ? 'text-warning'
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

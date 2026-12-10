import {
  Users,
  Clock,
  Network,
  Image as ImageIcon,
  Mic,
  Brain,
  GitCompare,
  FileCheck2,
  CheckCircle2,
  Loader2,
  Circle,
} from 'lucide-react';

export interface AgentRowItem {
  name: string;
  description: string;
  status: string; // 'completed' | 'running' | 'pending' | 'failed'
}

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
    key: 'Network Analysis',
    name: 'Network Analysis',
    description: 'Maps connections & graph relations',
    Icon: Network,
  },
  {
    key: 'Image Forensics',
    name: 'Image Forensics',
    description: 'Reads EXIF metadata & GPS tags',
    Icon: ImageIcon,
  },
  {
    key: 'Audio Transcription',
    name: 'Audio Transcription',
    description: 'Transcribes voice & call recordings',
    Icon: Mic,
  },
  {
    key: 'Sentiment & Behavioral',
    name: 'Sentiment & Behavioral',
    description: 'Scores threat language & intent',
    Icon: Brain,
  },
  {
    key: 'Cross-Case Matching',
    name: 'Cross-Case Matching',
    description: 'Correlates entities across cases',
    Icon: GitCompare,
  },
  {
    key: 'Report Generation',
    name: 'Report Generation',
    description: 'Compiles court-ready PDF & JSON',
    Icon: FileCheck2,
  },
];

interface CaseAgentStatusProps {
  agentStatuses?: Record<string, string>;
}

export function CaseAgentStatus({ agentStatuses = {} }: CaseAgentStatusProps) {
  const rows = DEFAULT_AGENTS.map((agent) => {
    const rawStatus = (agentStatuses[agent.key] || 'completed').toLowerCase();
    return {
      ...agent,
      status: rawStatus,
    };
  });

  const completedCount = rows.filter((r) => r.status === 'completed').length;

  return (
    <section className="rounded-xl border border-slate-800 bg-[#0F172A] shadow-lg overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/70">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Agent Status</h2>
          <p className="text-[11px] text-slate-400">8 AI Forensic Agents</p>
        </div>
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
          {completedCount}/8 Done
        </span>
      </div>

      {/* 8 Agent Rows */}
      <ul className="divide-y divide-slate-800/80">
        {rows.map((agent) => {
          const Icon = agent.Icon;
          const isCompleted = agent.status === 'completed';
          const isRunning = agent.status === 'running' || agent.status === 'processing';

          return (
            <li
              key={agent.name}
              className="flex items-center justify-between gap-2.5 px-4 py-2.5 hover:bg-slate-800/40 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 border"
                  style={{
                    backgroundColor: isCompleted
                      ? 'rgba(16, 185, 129, 0.12)'
                      : isRunning
                      ? 'rgba(245, 176, 65, 0.14)'
                      : 'rgba(51, 65, 85, 0.35)',
                    borderColor: isCompleted
                      ? 'rgba(16, 185, 129, 0.3)'
                      : isRunning
                      ? 'rgba(245, 176, 65, 0.4)'
                      : 'rgba(71, 85, 105, 0.5)',
                    color: isCompleted ? '#34D399' : isRunning ? '#F5B041' : '#94A3B8',
                  }}
                >
                  <Icon size={14} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-100 truncate">
                    {agent.name}
                  </p>
                  <p className="text-[10px] text-slate-400 truncate">
                    {agent.description}
                  </p>
                </div>
              </div>

              <div className="flex-shrink-0">
                {isCompleted ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                    <CheckCircle2 size={13} className="text-emerald-400" />
                    Completed
                  </span>
                ) : isRunning ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#F5B041]">
                    <Loader2 size={12} className="animate-spin" />
                    Running
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                    <Circle size={10} />
                    Pending
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

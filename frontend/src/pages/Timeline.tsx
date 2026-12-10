import { useParams, Link } from 'react-router-dom';
import { Card } from '../components/common/Card';
import { Clock, User, FileText, ShieldAlert, Network, Info } from 'lucide-react';
import { useForensics } from '../context/ForensicsContext';
import { useCases } from '../context/CaseContext';
import type { TimelineEvent } from '../lib/forensics';

function getEventIcon(type: TimelineEvent['type'], severity: TimelineEvent['severity']) {
  const color =
    severity === 'critical' ? '#ef4444' :
    severity === 'warning'  ? '#f59e0b' :
    'var(--color-gold)';

  const icons = {
    upload:     <FileText   size={18} style={{ color }} />,
    extraction: <User       size={18} style={{ color }} />,
    alert:      <ShieldAlert size={18} style={{ color: '#ef4444' }} />,
    analysis:   <Network    size={18} style={{ color }} />,
    finding:    <Info       size={18} style={{ color }} />,
  };
  return icons[type] ?? icons.analysis;
}

function formatTimestamp(timestamp: string) {
  const date = new Date(timestamp);
  return {
    date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    time: date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

const SEVERITY_STYLES: Record<TimelineEvent['severity'], { border: string; bg: string }> = {
  info:     { border: 'var(--color-border)',           bg: 'var(--color-surface)'        },
  warning:  { border: 'rgba(245,158,11,0.3)',          bg: 'rgba(245,158,11,0.04)'       },
  critical: { border: 'rgba(239,68,68,0.35)',          bg: 'rgba(239,68,68,0.06)'        },
};

export function Timeline() {
  const { id } = useParams<{ id: string }>();
  const { activeCase } = useCases();
  const { getResult } = useForensics();

  const caseId = id ?? activeCase?.id ?? 'offline-default';
  const result = getResult(caseId);

  return (
    <div className="space-y-6" style={{ animation: 'fadein 0.4s ease' }}>
      <div>
        <h1 className="text-3xl font-bold text-foreground tracking-tight">Investigation Timeline</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Chronological event log — Case #{caseId.slice(0, 8)}
        </p>
      </div>

      <Card>
        {!result ? (
          <div className="text-center py-14 flex flex-col items-center gap-3">
            <Clock size={36} style={{ color: '#374151' }} />
            <p className="text-sm text-muted-foreground">
              No timeline data yet. Upload and process evidence first.
            </p>
            <Link
              to="/"
              className="text-sm font-semibold"
              style={{ color: 'var(--color-gold)' }}
            >
              Go to Dashboard →
            </Link>
          </div>
        ) : result.timeline.length === 0 ? (
          <p className="text-muted-foreground text-center py-8">No events found.</p>
        ) : (
          <div className="relative">
            {/* Timeline spine */}
            <div
              className="absolute left-8 top-0 bottom-0 w-px"
              style={{ background: 'var(--color-border)' }}
            />

            <div className="space-y-5">
              {result.timeline.map((event) => {
                const { date, time } = formatTimestamp(event.timestamp);
                const style = SEVERITY_STYLES[event.severity];
                return (
                  <div key={event.id} className="relative pl-16">
                    {/* Icon circle */}
                    <div
                      className="absolute left-0 w-16 flex justify-center"
                    >
                      <div
                        className="w-12 h-12 rounded-full flex items-center justify-center border"
                        style={{
                          background: style.bg,
                          borderColor: style.border,
                        }}
                      >
                        {getEventIcon(event.type, event.severity)}
                      </div>
                    </div>

                    {/* Content */}
                    <div
                      className="rounded-lg p-4 border hover:opacity-90 transition-opacity"
                      style={{ background: style.bg, borderColor: style.border }}
                    >
                      <div className="flex items-start justify-between mb-1.5">
                        <h3 className="font-semibold text-foreground text-sm">{event.title}</h3>
                        <div className="text-right flex-shrink-0 ml-3">
                          <p className="text-xs font-medium text-foreground">{date}</p>
                          <p className="text-[11px] text-muted-foreground">{time}</p>
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {event.description}
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        <span
                          className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded"
                          style={{
                            background:
                              event.severity === 'critical' ? 'rgba(239,68,68,0.15)' :
                              event.severity === 'warning'  ? 'rgba(245,158,11,0.12)' :
                              'rgba(107,114,128,0.15)',
                            color:
                              event.severity === 'critical' ? '#ef4444' :
                              event.severity === 'warning'  ? '#f59e0b' :
                              '#9ca3af',
                          }}
                        >
                          {event.severity}
                        </span>
                        <span
                          className="text-[10px] text-muted-foreground capitalize px-2 py-0.5 rounded"
                          style={{ background: 'rgba(107,114,128,0.1)' }}
                        >
                          {event.type}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

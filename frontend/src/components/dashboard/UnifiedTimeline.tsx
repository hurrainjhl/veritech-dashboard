import { useState, useRef } from 'react';
import {
  Mail,
  MapPin,
  CreditCard,
  Smartphone,
  FileText,
  ShieldAlert,
  Maximize,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react';

export interface UnifiedTimelineEvent {
  id: string;
  timestamp: string;
  event_type: string;
  title?: string;
  description: string;
  source?: string;
  category?: 'email' | 'location' | 'financial' | 'device' | 'alert' | 'file';
}

interface UnifiedTimelineProps {
  events: UnifiedTimelineEvent[];
  loading?: boolean;
}

function classifyEvent(ev: UnifiedTimelineEvent): {
  category: 'email' | 'location' | 'financial' | 'device' | 'alert' | 'file';
  color: string;
  bg: string;
  dotColor: string;
  Icon: typeof Mail;
  label: string;
} {
  const t = `${ev.category || ''} ${ev.event_type || ''} ${ev.title || ''} ${ev.description || ''}`.toLowerCase();

  if (t.includes('email') || t.includes('mail') || t.includes('message') || t.includes('call') || t.includes('signal')) {
    return {
      category: 'email',
      color: '#60A5FA',
      bg: 'rgba(59, 130, 246, 0.16)',
      dotColor: '#3B82F6',
      Icon: Mail,
      label: ev.event_type || 'Communication',
    };
  }
  if (t.includes('location') || t.includes('gps') || t.includes('ping') || t.includes('tower') || t.includes('warehouse')) {
    return {
      category: 'location',
      color: '#34D399',
      bg: 'rgba(16, 185, 129, 0.16)',
      dotColor: '#10B981',
      Icon: MapPin,
      label: ev.event_type || 'Location',
    };
  }
  if (t.includes('crypto') || t.includes('financial') || t.includes('transaction') || t.includes('btc') || t.includes('payment') || t.includes('bank')) {
    return {
      category: 'financial',
      color: '#F5B041',
      bg: 'rgba(245, 176, 65, 0.18)',
      dotColor: '#F5B041',
      Icon: CreditCard,
      label: ev.event_type || 'Financial',
    };
  }
  if (t.includes('alert') || t.includes('deletion') || t.includes('threat') || t.includes('breach')) {
    return {
      category: 'alert',
      color: '#F87171',
      bg: 'rgba(239, 68, 68, 0.16)',
      dotColor: '#EF4444',
      Icon: ShieldAlert,
      label: ev.event_type || 'Alert',
    };
  }
  if (t.includes('device') || t.includes('boot') || t.includes('iphone') || t.includes('phone')) {
    return {
      category: 'device',
      color: '#A78BFA',
      bg: 'rgba(139, 92, 246, 0.16)',
      dotColor: '#8B5CF6',
      Icon: Smartphone,
      label: ev.event_type || 'Device',
    };
  }
  return {
    category: 'file',
    color: '#94A3B8',
    bg: 'rgba(148, 163, 184, 0.16)',
    dotColor: '#94A3B8',
    Icon: FileText,
    label: ev.event_type || 'Artifact',
  };
}

function formatTimestamp(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function UnifiedTimeline({ events, loading = false }: UnifiedTimelineProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const scrollByAmount = (dx: number) => {
    scrollRef.current?.scrollBy({ left: dx, behavior: 'smooth' });
  };

  const containerClass = isFullscreen
    ? 'fixed inset-0 z-50 flex flex-col p-6'
    : 'relative rounded-xl border shadow-sm overflow-hidden';

  return (
    <section className={containerClass} style={{ background: "var(--color-surface)", borderColor: "var(--color-border)", color: "var(--color-foreground)" }}>
      {/* Widget Header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b" style={{ borderColor: "var(--color-border)", background: "var(--color-surface-2)" }}>
        <div className="flex items-center gap-3">
          <div
            className="w-2.5 h-2.5 rounded-full"
            style={{ backgroundColor: '#F5B041', boxShadow: '0 0 8px #F5B041' }}
          />
          <div>
            <h2 className="text-sm font-semibold text-foreground tracking-tight">
              Unified Timeline
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Chronological forensic reconstruction · {events.length} event{events.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scrollByAmount(-280)}
            className="p-1.5 rounded-lg border text-muted-foreground hover:text-foreground transition cursor-pointer" style={{ background: "var(--color-surface)", borderColor: "var(--color-border)" }}
            aria-label="Scroll timeline left"
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            onClick={() => scrollByAmount(280)}
            className="p-1.5 rounded-lg border text-muted-foreground hover:text-foreground transition cursor-pointer" style={{ background: "var(--color-surface)", borderColor: "var(--color-border)" }}
            aria-label="Scroll timeline right"
          >
            <ChevronRight size={14} />
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className="p-1.5 rounded-lg border transition cursor-pointer hover:border-gold" style={{ background: "var(--color-surface)", borderColor: "var(--color-border)", color: "var(--color-gold)" }}
            title={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
            aria-label={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize size={15} />}
          </button>
        </div>
      </div>

      {/* Horizontal Scrolling Area */}
      <div
        ref={scrollRef}
        className={`overflow-x-auto px-6 py-5 ${isFullscreen ? 'flex-1 flex items-center' : ''}`}
      >
        {loading ? (
          <div className="py-10 text-center text-xs text-muted-foreground w-full">
            Reconstructing forensic timeline...
          </div>
        ) : events.length === 0 ? (
          <div className="py-10 text-center text-xs text-muted-foreground w-full">
            No timeline events found yet. Upload and analyze evidence to populate the timeline.
          </div>
        ) : (
          <div
            className="relative flex items-start gap-5 pt-10 pb-2"
            style={{ minWidth: `${Math.max(events.length * 250, 720)}px` }}
          >
            {/* Horizontal middle line running behind dots */}
            <div
              className="absolute left-0 right-0 h-0.5"
              style={{
                top: '48px',
                background: "linear-gradient(90deg, transparent, var(--color-gold) 15%, var(--color-gold) 85%, transparent)",
              }}
            />

            {events.map((ev) => {
              const meta = classifyEvent(ev);
              const Icon = meta.Icon;
              const isSelected = selectedId === ev.id;
              const cardTitle = ev.title || meta.label;

              return (
                <div
                  key={ev.id}
                  onClick={() => setSelectedId(isSelected ? null : ev.id)}
                  className="relative flex flex-col items-center flex-shrink-0 w-56 cursor-pointer group"
                >
                  {/* Icon inside colored box above the line */}
                  <div
                    className="mb-2.5 w-8 h-8 rounded-lg flex items-center justify-center border transition-transform group-hover:scale-110"
                    style={{
                      backgroundColor: meta.bg,
                      borderColor: `${meta.dotColor}66`,
                      color: meta.color,
                    }}
                  >
                    <Icon size={15} />
                  </div>

                  {/* Colored dot on the horizontal line */}
                  <div
                    className="relative z-10 w-3.5 h-3.5 rounded-full border-2 transition-transform group-hover:scale-125"
                    style={{
                      borderColor: "var(--color-surface)",
                      backgroundColor: meta.dotColor,
                      boxShadow: `0 0 10px ${meta.dotColor}`,
                    }}
                  />

                  {/* Small vertical connector */}
                  <div className="w-px h-3" style={{ background: "var(--color-border)" }} />

                  {/* Event Card under the dot */}
                  <div
                    className={`w-full rounded-lg border p-3 transition-all ${
                      isSelected
                        ? 'shadow-md'
                        : 'hover:shadow-sm'
                    }`}
                    style={{ background: "var(--color-surface-2)", borderColor: isSelected ? "var(--color-gold)" : "var(--color-border)" }}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span
                        className="text-[10px] font-semibold uppercase tracking-wider truncate"
                        style={{ color: meta.color }}
                      >
                        {meta.label}
                      </span>
                      <span className="text-[10px] text-muted-foreground font-mono flex items-center gap-1 flex-shrink-0">
                        <Clock size={9} />
                        {formatTimestamp(ev.timestamp)}
                      </span>
                    </div>

                    <h3 className="text-xs font-semibold text-foreground truncate" title={cardTitle}>
                      {cardTitle}
                    </h3>

                    <p className="text-[11px] text-muted-foreground mt-1 line-clamp-2 leading-relaxed">
                      {ev.description}
                    </p>
                    {ev.source && (
                      <p className="mt-2 truncate border-t pt-1.5 text-[10px] text-muted-foreground" style={{ borderColor: 'var(--color-border)' }} title={ev.source}>
                        Source: {ev.source}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

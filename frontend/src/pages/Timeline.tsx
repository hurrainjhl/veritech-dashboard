import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CalendarDays,
  Clock3,
  CircleDollarSign,
  Info,
  Mail,
  MapPin,
} from 'lucide-react';
import { useForensics } from '../context/ForensicsContext';
import { useCases } from '../context/CaseContext';
import { getEvidenceTimeline, type ExtractedEntity, type TimelineEvent } from '../lib/forensics';
import { api } from '../services/api';

type TimelineCategory = 'Email' | 'Location Ping' | 'Financial / Transaction' | 'Event';

interface LitigationEvent {
  event: TimelineEvent;
  sourceFile?: string;
  category: TimelineCategory;
  color: string;
  Icon: typeof CalendarDays;
}

function classifyEvent(event: TimelineEvent, entities: ExtractedEntity[], backendSourceFile?: string): LitigationEvent {
  const entityId = event.id.replace(/^timeline-/, '');
  const dateEntity = entities.find((entity) => entity.id === entityId);
  const related = dateEntity?.sourceFile
    ? entities.filter((entity) => entity.sourceFile === dateEntity.sourceFile)
    : [];
  const sourceFile = dateEntity?.sourceFile ?? backendSourceFile;
  const eventText = `${event.title} ${event.description}`.toLowerCase();
  const hasType = (type: ExtractedEntity['type']) => related.some((entity) => entity.type === type);

  if (hasType('Location') || /location|gps|coordinate|geofence|travel/.test(eventText)) {
    return { event, sourceFile, category: 'Location Ping', color: '#22c55e', Icon: MapPin };
  }
  if (hasType('Crypto Wallet') || /financial|transaction|transfer|payment|wallet|bank/.test(eventText)) {
    return { event, sourceFile, category: 'Financial / Transaction', color: '#eab308', Icon: CircleDollarSign };
  }
  if (hasType('Email') || /email|message|sms|call|communication/.test(eventText)) {
    return { event, sourceFile, category: 'Email', color: '#3b82f6', Icon: Mail };
  }
  return { event, sourceFile, category: 'Event', color: '#a855f7', Icon: CalendarDays };
}

function formatEvidenceDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { date: value, time: '' };
  return {
    date: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
    time: date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

function EventCard({ item }: { item: LitigationEvent }) {
  const { date, time } = formatEvidenceDate(item.event.timestamp);
  const Icon = item.Icon;

  return (
    <article
      className="w-full rounded-xl border p-4 shadow-lg"
      style={{
        background: 'linear-gradient(145deg, var(--color-surface), var(--color-surface-2))',
        borderColor: `${item.color}66`,
        boxShadow: `0 8px 26px ${item.color}12`,
      }}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold"
          style={{ background: `${item.color}1c`, color: item.color }}
        >
          <Icon size={12} />
          {item.category}
        </span>
        <span className="rounded border px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-muted-foreground" style={{ borderColor: 'var(--color-border)' }}>
          Evidence
        </span>
      </div>
      <h2 className="text-sm font-semibold text-foreground">Evidence timestamp</h2>
      <p className="mt-2 text-lg font-bold leading-tight" style={{ color: item.color }}>{date}</p>
      {time && <p className="mt-0.5 font-mono text-xs text-muted-foreground">{time}</p>}
      {item.sourceFile && <p className="mt-3 break-all text-[11px] text-muted-foreground">Source file: {item.sourceFile}</p>}
      <p className="mt-3 border-t pt-2 text-[10px] leading-relaxed text-muted-foreground" style={{ borderColor: 'var(--color-border)' }}>
        Parsed date/time from evidence. This is not a file upload or processing time.
      </p>
    </article>
  );
}

export function Timeline() {
  const { id } = useParams<{ id: string }>();
  const { activeCase } = useCases();
  const { getResult } = useForensics();
  const caseId = id ?? activeCase?.id ?? 'offline-default';
  const result = getResult(caseId);
  const [backendEvents, setBackendEvents] = useState<Array<{ event: TimelineEvent; sourceFile?: string }>>([]);
  const [loading, setLoading] = useState(Boolean(id || activeCase?.id));
  const [dataSource, setDataSource] = useState<'backend' | 'local-fallback' | 'unavailable' | 'none'>('none');
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!id && !activeCase?.id) {
      setBackendEvents([]);
      setDataSource('none');
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    setLoadError(null);
    api.getTimeline<{ events?: Array<Record<string, unknown>>; status?: string; message?: string }>(caseId)
      .then((response) => {
        if (!active) return;
        const rows = Array.isArray(response?.events) ? response.events : [];
        setBackendEvents(rows.flatMap((raw, index) => {
          const timestamp = String(raw.timestamp ?? '');
          if (!timestamp || Number.isNaN(Date.parse(timestamp))) return [];
          const description = String(raw.description ?? '').trim();
          if (!description) return [];
          return [{
            event: {
              id: String(raw.id ?? `backend-timeline-${index}`),
              timestamp,
              type: 'finding' as const,
              title: String(raw.event_type ?? 'Evidence event'),
              description,
              severity: 'info' as const,
            },
            sourceFile: typeof raw.source === 'string' ? raw.source : undefined,
          }];
        }));
        setDataSource('backend');
        if (response?.status === 'unavailable' || response?.status === 'no_evidence') {
          setLoadError(response.message ?? (response.status === 'no_evidence' ? 'No persisted timeline events are available for this case.' : 'The backend timeline is unavailable.'));
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setBackendEvents([]);
        setDataSource(result ? 'local-fallback' : 'unavailable');
        setLoadError(error instanceof Error ? error.message : 'Unable to load the persisted timeline.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [caseId, id, activeCase?.id, result]);

  const events = dataSource === 'backend'
    ? backendEvents.map(({ event, sourceFile }) => classifyEvent(event, [], sourceFile))
    : dataSource === 'local-fallback' && result
      ? getEvidenceTimeline(result.entities).map((event) => classifyEvent(event, result.entities))
      : [];

  return (
    <div className="space-y-6 animate-fadein">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Investigation Timeline</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Evidence-derived chronology · Case #{caseId.slice(0, 8)}
            {dataSource === 'backend' ? ' · Backend-persisted' : dataSource === 'local-fallback' ? ' · Browser-local fallback' : ''}
          </p>
        </div>
        {events.length > 0 && (
          <span className="inline-flex items-center gap-2 self-start rounded-full border px-3 py-1.5 text-xs text-muted-foreground sm:self-auto" style={{ borderColor: 'var(--color-border)' }}>
            <Clock3 size={13} /> {events.length} parsed timestamp{events.length === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {loadError && (
        <p className="text-xs" style={{ color: 'var(--color-muted-foreground)' }} role="status">{loadError}{dataSource === 'local-fallback' ? ' Showing unverified browser-local results.' : ''}</p>
      )}
      {loading ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border py-14 text-center" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
          <Clock3 size={32} style={{ color: 'var(--color-muted-foreground)' }} />
          <p className="text-sm text-muted-foreground">Loading persisted timeline events…</p>
        </div>
      ) : dataSource === 'unavailable' ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border py-14 text-center" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
          <Clock3 size={32} style={{ color: 'var(--color-muted-foreground)' }} />
          <p className="text-sm text-muted-foreground">The backend timeline could not be loaded.</p>
        </div>
      ) : dataSource === 'none' ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border py-14 text-center" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
          <Clock3 size={36} style={{ color: '#64748b' }} />
          <p className="text-sm text-muted-foreground">No timeline data yet. Upload and process evidence first.</p>
          <Link to="/" className="text-sm font-semibold" style={{ color: 'var(--color-gold)' }}>Go to Dashboard →</Link>
        </div>
      ) : events.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border py-12 text-center" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
          <CalendarDays size={32} style={{ color: '#64748b' }} />
          <p className="text-sm font-medium text-foreground">No evidence timestamps found</p>
          <p className="text-xs text-muted-foreground">The timeline only plots parseable dates extracted from this case's evidence.</p>
        </div>
      ) : (
        <section className="overflow-hidden rounded-xl border" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
          <div className="border-b px-5 py-4" style={{ borderColor: 'var(--color-border)' }}>
            <p className="text-sm font-semibold text-foreground">Evidence chronology</p>
            <p className="mt-1 text-xs text-muted-foreground">Events are sorted by parsed evidence time. Scroll horizontally to review the full sequence.</p>
          </div>
          <div className="overflow-x-auto px-6 py-5">
            <div className="relative flex w-max items-start">
              <div
                className="absolute left-[145px] right-[145px] top-[278px] h-1 rounded-full"
                style={{ background: 'linear-gradient(90deg, rgba(148,163,184,0.55), rgba(245,176,65,0.72), rgba(148,163,184,0.55))' }}
                aria-hidden="true"
              />
              {events.map((item, index) => {
                const isAbove = index % 2 === 0;
                return (
                  <div key={item.event.id} className="relative h-[560px] w-[290px] shrink-0">
                    {isAbove ? (
                      <>
                        <div className="absolute inset-x-3 top-0 flex h-[235px] items-end pb-0">
                          <EventCard item={item} />
                        </div>
                        <div className="absolute left-1/2 top-[235px] h-[45px] w-px -translate-x-1/2" style={{ background: `${item.color}aa` }} />
                      </>
                    ) : (
                      <>
                        <div className="absolute left-1/2 top-[280px] h-[45px] w-px -translate-x-1/2" style={{ background: `${item.color}aa` }} />
                        <div className="absolute inset-x-3 top-[325px] bottom-0">
                          <EventCard item={item} />
                        </div>
                      </>
                    )}
                    <span
                      className="absolute left-1/2 top-[270px] z-10 h-[18px] w-[18px] -translate-x-1/2 rounded-full border-[3px]"
                      style={{ background: item.color, borderColor: 'var(--color-surface)', boxShadow: `0 0 0 3px ${item.color}55, 0 0 16px ${item.color}88` }}
                      aria-label={`${item.category} timestamp`}
                    />
                    <span className="absolute left-1/2 top-[295px] -translate-x-1/2 font-mono text-[9px] text-muted-foreground">
                      {formatEvidenceDate(item.event.timestamp).date}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 border-t px-5 py-3" style={{ borderColor: 'var(--color-border)' }}>
            {[
              { label: 'Email', color: '#3b82f6', Icon: Mail },
              { label: 'Location Ping', color: '#22c55e', Icon: MapPin },
              { label: 'Financial / Transaction', color: '#eab308', Icon: CircleDollarSign },
              { label: 'Event', color: '#a855f7', Icon: CalendarDays },
            ].map(({ label, color, Icon }) => (
              <span key={label} className="inline-flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <Icon size={12} style={{ color }} /> {label}
              </span>
            ))}
            <span className="ml-auto inline-flex items-center gap-1 text-[10px] text-muted-foreground">
              <Info size={11} /> Category uses same-file entity context; it does not prove a direct link.
            </span>
          </div>
        </section>
      )}
    </div>
  );
}

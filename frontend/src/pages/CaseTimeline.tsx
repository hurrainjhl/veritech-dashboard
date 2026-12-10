/**
 * CaseTimeline — horizontal litigation-style visual timeline.
 *
 * Layout:
 *   • A thick horizontal gold bar runs across the vertical centre.
 *   • Month/date markers sit directly on the bar.
 *   • Event cards alternate above and below the bar.
 *   • A vertical stem connects each card to the bar.
 *   • A diamond marker sits at the stem's base on the bar.
 *
 * Data comes from ForensicsContext (the same ParsedResult that feeds
 * the dashboard), so it's always in sync.
 */

import { useParams, Link } from 'react-router-dom'
import { useRef, useState } from 'react'
import { useForensics } from '../context/ForensicsContext'
import { useCases } from '../context/CaseContext'
import { getEvidenceTimeline, type TimelineEvent } from '../lib/forensics'
import {
  UploadCloud,
  FileText,
  Network,
  ShieldAlert,
  Info,
  Clock,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'

// ─── Colour / icon helpers ────────────────────────────────────────────────────

const SEVERITY_COLORS = {
  info:     { accent: '#6b7280', glow: 'rgba(107,114,128,0.2)',  card: 'rgba(255,255,255,0.03)', stem: '#374151' },
  warning:  { accent: '#f59e0b', glow: 'rgba(245,158,11,0.18)', card: 'rgba(245,158,11,0.04)',  stem: '#78350f' },
  critical: { accent: '#ef4444', glow: 'rgba(239,68,68,0.22)',  card: 'rgba(239,68,68,0.06)',   stem: '#7f1d1d' },
}

const TYPE_COLORS: Record<TimelineEvent['type'], string> = {
  upload:     '#e8b84b',
  extraction: '#3b82f6',
  alert:      '#ef4444',
  analysis:   '#22c55e',
  finding:    '#a855f7',
}

function EventIcon({ type, size = 14 }: { type: TimelineEvent['type']; size?: number }) {
  const color = TYPE_COLORS[type] ?? '#6b7280'
  const icons = {
    upload:     <UploadCloud size={size} style={{ color }} />,
    extraction: <FileText    size={size} style={{ color }} />,
    alert:      <ShieldAlert size={size} style={{ color }} />,
    analysis:   <Network     size={size} style={{ color }} />,
    finding:    <Info        size={size} style={{ color }} />,
  }
  return icons[type] ?? icons.analysis
}

function formatLabel(iso: string) {
  const d = new Date(iso)
  return {
    time: d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
    date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    year: d.getFullYear().toString(),
  }
}

// ─── Diamond marker ───────────────────────────────────────────────────────────

function Diamond({ color, glow }: { color: string; glow: string }) {
  return (
    <div
      className="w-4 h-4 rotate-45 rounded-sm flex-shrink-0"
      style={{
        background: color,
        boxShadow: `0 0 10px ${glow}, 0 0 4px ${color}`,
        border: `2px solid ${color}`,
      }}
    />
  )
}

// ─── Single event card ────────────────────────────────────────────────────────

interface EventCardProps {
  event: TimelineEvent
  position: 'above' | 'below'
  isFirst: boolean
  isLast: boolean
}

function EventCard({ event, position }: EventCardProps) {
  const sc = SEVERITY_COLORS[event.severity]
  const { time, date } = formatLabel(event.timestamp)
  const isAbove = position === 'above'

  return (
    <div
      className="relative flex flex-col items-center"
      style={{ minWidth: 220, maxWidth: 260 }}
    >
      {/* Card — above the line */}
      {isAbove && (
        <div
          className="rounded-xl border p-4 w-full text-left shadow-lg mb-0"
          style={{
            background: sc.card,
            borderColor: sc.accent + '40',
            boxShadow: `0 4px 24px ${sc.glow}`,
          }}
        >
          <CardContent event={event} time={time} date={date} accent={sc.accent} />
        </div>
      )}

      {/* Stem + diamond */}
      <div className="flex flex-col items-center" style={{ height: isAbove ? 56 : 56 }}>
        <div
          className="w-px flex-1"
          style={{ background: `linear-gradient(${isAbove ? 'to bottom' : 'to top'}, ${sc.stem}, ${sc.accent})` }}
        />
        <Diamond color={sc.accent} glow={sc.glow} />
        {!isAbove && <div className="w-px flex-1" style={{ background: `linear-gradient(to bottom, ${sc.accent}, ${sc.stem})` }} />}
      </div>

      {/* Card — below the line */}
      {!isAbove && (
        <div
          className="rounded-xl border p-4 w-full text-left shadow-lg mt-0"
          style={{
            background: sc.card,
            borderColor: sc.accent + '40',
            boxShadow: `0 4px 24px ${sc.glow}`,
          }}
        >
          <CardContent event={event} time={time} date={date} accent={sc.accent} />
        </div>
      )}
    </div>
  )
}

function CardContent({
  event,
  time,
  date,
  accent,
}: {
  event: TimelineEvent
  time: string
  date: string
  accent: string
}) {
  return (
    <>
      {/* Type badge + time */}
      <div className="flex items-center justify-between mb-2">
        <div
          className="flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider"
          style={{ background: accent + '18', color: accent }}
        >
          <EventIcon type={event.type} size={10} />
          {event.type}
        </div>
        <span className="text-[10px] text-muted-foreground font-mono flex items-center gap-1">
          <Clock size={9} />
          {time}
        </span>
      </div>

      {/* Date */}
      <div className="text-[11px] font-bold mb-1" style={{ color: accent }}>
        {date}
      </div>

      {/* Title */}
      <p className="text-sm font-semibold text-foreground leading-snug mb-1">
        {event.title}
      </p>

      {/* Description */}
      <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-3">
        {event.description}
      </p>
    </>
  )
}

// ─── Date marker on the bar ───────────────────────────────────────────────────

function DateMarker({ label }: { label: string }) {
  return (
    <div
      className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[9px] font-bold uppercase tracking-widest px-2 py-0.5 rounded"
      style={{
        background: 'var(--color-surface)',
        color: 'var(--color-gold)',
        border: '1px solid rgba(232,184,75,0.3)',
      }}
    >
      {label}
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────

export function CaseTimeline() {
  const { id } = useParams<{ id: string }>()
  const { activeCase } = useCases()
  const { getResult } = useForensics()

  const caseId = id ?? activeCase?.id ?? 'offline-default'
  const result = getResult(caseId)
  const events = result ? getEvidenceTimeline(result.entities) : []

  const scrollRef = useRef<HTMLDivElement>(null)
  const [canScrollLeft, setCanScrollLeft]   = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(true)

  const updateScrollState = () => {
    const el = scrollRef.current
    if (!el) return
    setCanScrollLeft(el.scrollLeft > 0)
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 4)
  }

  const scroll = (dir: 'left' | 'right') => {
    scrollRef.current?.scrollBy({ left: dir === 'right' ? 320 : -320, behavior: 'smooth' })
    setTimeout(updateScrollState, 350)
  }

  if (!result || events.length === 0) {
    return (
      <div className="space-y-6 animate-fadein">
        <TimelineHeader caseId={caseId} />
        <div
          className="rounded-xl border flex flex-col items-center justify-center py-20 gap-4"
          style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
        >
          <Clock size={40} style={{ color: '#374151' }} />
          <p className="text-sm text-muted-foreground">No evidence timestamps were found.</p>
          <Link
            to="/"
            className="text-sm font-semibold"
            style={{ color: 'var(--color-gold)' }}
          >
            Upload and process evidence on the Dashboard →
          </Link>
        </div>
      </div>
    )
  }

  // Build date labels: group events by date and show a marker at the first
  // event of each unique date.
  const dateLabelSet = new Set<string>()
  const dateLabels = events.map((ev) => {
    const d = new Date(ev.timestamp)
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    if (dateLabelSet.has(label)) return null
    dateLabelSet.add(label)
    return label
  })

  return (
    <div className="space-y-6 animate-fadein">
      <TimelineHeader caseId={caseId} eventCount={events.length} result={result} />

      {/* Legend */}
      <div className="flex flex-wrap gap-3">
        {(Object.keys(TYPE_COLORS) as TimelineEvent['type'][]).map((type) => (
          <div key={type} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ background: TYPE_COLORS[type] }}
            />
            <span className="capitalize">{type}</span>
          </div>
        ))}
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground ml-2 pl-2 border-l" style={{ borderColor: 'var(--color-border)' }}>
          <span className="w-3 h-3 rotate-45 rounded-sm" style={{ background: 'var(--color-gold)', display: 'inline-block' }} />
          Event marker
        </div>
      </div>

      {/* Timeline scroll container */}
      <div
        className="relative rounded-xl border overflow-hidden"
        style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
      >
        {/* Scroll buttons */}
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => scroll('left')}
            className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full flex items-center justify-center transition-opacity hover:opacity-100 opacity-80"
            style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}
          >
            <ChevronLeft size={16} style={{ color: 'var(--color-gold)' }} />
          </button>
        )}
        {canScrollRight && events.length > 3 && (
          <button
            type="button"
            onClick={() => scroll('right')}
            className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full flex items-center justify-center transition-opacity hover:opacity-100 opacity-80"
            style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}
          >
            <ChevronRight size={16} style={{ color: 'var(--color-gold)' }} />
          </button>
        )}

        {/* Scrollable inner */}
        <div
          ref={scrollRef}
          onScroll={updateScrollState}
          className="overflow-x-auto pb-6 pt-6"
          style={{ scrollbarWidth: 'thin' }}
        >
          {/* The whole timeline sits in a row centred around the horizontal bar */}
          <div
            className="relative flex items-center"
            style={{ minWidth: `${events.length * 260 + 120}px`, paddingLeft: 60, paddingRight: 60 }}
          >

            {/* ── Horizontal gold bar ── */}
            <div
              className="absolute left-0 right-0"
              style={{
                top: '50%',
                transform: 'translateY(-50%)',
                height: 4,
                background: 'linear-gradient(90deg, transparent, var(--color-gold) 4%, var(--color-gold) 96%, transparent)',
                boxShadow: '0 0 16px rgba(232,184,75,0.35)',
                zIndex: 0,
              }}
            />

            {/* ── Event columns ── */}
            <div className="relative flex gap-6 z-10">
              {events.map((ev, idx) => (
                <div key={ev.id} className="relative flex flex-col items-center" style={{ width: 240 }}>
                  {/* Date marker (shown for first event of each date) */}
                  {dateLabels[idx] && (
                    <div
                      className="absolute z-20"
                      style={{
                        top: '50%',
                        transform: 'translateY(-50%)',
                        left: '50%',
                        marginLeft: -50,
                        marginTop: -24,
                      }}
                    >
                      <DateMarker label={dateLabels[idx]!} />
                    </div>
                  )}

                  {/* Card goes above for even indexes, below for odd */}
                  <EventCard
                    event={ev}
                    position={idx % 2 === 0 ? 'above' : 'below'}
                    isFirst={idx === 0}
                    isLast={idx === events.length - 1}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Scroll hint fade */}
        {events.length > 3 && (
          <div
            className="absolute right-0 top-0 bottom-0 w-16 pointer-events-none"
            style={{
              background: 'linear-gradient(to left, var(--color-surface), transparent)',
            }}
          />
        )}
      </div>

      {/* Detail list below — same events in a readable vertical format */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
      >
        <div
          className="px-5 py-4 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--color-border)' }}
        >
          <h3 className="text-sm font-semibold text-foreground">Event Detail Log</h3>
          <span className="text-xs text-muted-foreground">{events.length} events</span>
        </div>
        <div className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
          {events.map((ev, idx) => {
            const sc = SEVERITY_COLORS[ev.severity]
            const { time, date } = formatLabel(ev.timestamp)
            return (
              <div key={ev.id} className="flex items-start gap-4 px-5 py-4">
                {/* Index */}
                <span
                  className="flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold"
                  style={{ background: sc.accent + '18', color: sc.accent, border: `1px solid ${sc.accent}30` }}
                >
                  {idx + 1}
                </span>
                {/* Icon */}
                <div className="flex-shrink-0 mt-0.5">
                  <EventIcon type={ev.type} size={16} />
                </div>
                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold text-foreground">{ev.title}</p>
                    <div className="flex-shrink-0 text-right">
                      <p className="text-xs font-medium" style={{ color: sc.accent }}>{date}</p>
                      <p className="text-[11px] text-muted-foreground">{time}</p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    {ev.description}
                  </p>
                  <div className="flex items-center gap-2 mt-2">
                    <span
                      className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded"
                      style={{ background: sc.accent + '18', color: sc.accent }}
                    >
                      {ev.severity}
                    </span>
                    <span
                      className="text-[10px] text-muted-foreground capitalize px-2 py-0.5 rounded"
                      style={{ background: 'rgba(107,114,128,0.1)' }}
                    >
                      {ev.type}
                    </span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ─── Header ───────────────────────────────────────────────────────────────────

function TimelineHeader({
  caseId,
  eventCount,
  result,
}: {
  caseId: string
  eventCount?: number
  result?: ReturnType<typeof useForensics>['results'][string]
}) {
  const criticalCount = result?.timeline.filter((e) => e.severity === 'critical').length ?? 0

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h1 className="text-3xl font-bold text-foreground tracking-tight">Case Timeline</h1>
        <p className="text-muted-foreground mt-1 text-sm flex items-center gap-2">
          <Clock size={14} />
          Visual litigation timeline · Case #{caseId.slice(0, 8)}
          {eventCount !== undefined && (
            <span className="text-muted-foreground">· {eventCount} events</span>
          )}
        </p>
      </div>
      <div className="flex items-center gap-3">
        {criticalCount > 0 && (
          <span
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold"
            style={{ background: 'rgba(239,68,68,0.12)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.25)' }}
          >
            <ShieldAlert size={12} />
            {criticalCount} critical
          </span>
        )}
        <Link
          to="/"
          className="text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors hover:opacity-80"
          style={{ borderColor: 'var(--color-border)', color: 'var(--color-gold)' }}
        >
          ← Dashboard
        </Link>
      </div>
    </div>
  )
}

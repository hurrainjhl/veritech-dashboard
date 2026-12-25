import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AlertTriangle, CalendarClock, CheckCircle2, Clock3, Download,
  FileCheck2, FileText, Network, RefreshCw, ShieldCheck, Users,
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { useCases } from '../context/CaseContext';
import { useForensics } from '../context/ForensicsContext';
import { useToast } from '../context/ToastContext';
import { getEvidenceTimeline } from '../lib/forensics';
import { api } from '../services/api';

type ReportEntity = {
  id: string;
  name: string;
  type: string;
  source: string;
  confidence?: string;
};
type ReportEvent = { id: string; timestamp: string; type: string; description: string; source?: string };
type GraphNode = { id: string; label: string; group: string };
type GraphLink = { source: string; target: string; label: string };
type SummaryRecord = Record<string, unknown>;
type SourceState = 'loading' | 'backend' | 'partial' | 'local-fallback' | 'unavailable';

const GROUP_COLORS: Record<string, string> = {
  case: '#d97706', email: '#2563eb', ip: '#dc2626', phone: '#16a34a',
  wallet: '#b45309', person: '#7c3aed', url: '#0891b2', hash: '#4b5563',
  datetime: '#6d28d9', location: '#0f766e', unknown: '#64748b',
};

function safeText(value: unknown, fallback = ''): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  return fallback;
}

function GraphSnapshot({ nodes, links }: { nodes: GraphNode[]; links: GraphLink[] }) {
  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const root = nodes.find((node) => node.id === 'node-case');
    const others = nodes.filter((node) => node.id !== 'node-case');
    if (root) map.set(root.id, { x: 500, y: 275 });
    others.forEach((node, index) => {
      const angle = (index / Math.max(others.length, 1)) * Math.PI * 2;
      const radius = node.id.startsWith('hub-') ? 145 : 235;
      map.set(node.id, { x: 500 + Math.cos(angle) * radius, y: 275 + Math.sin(angle) * radius * 0.72 });
    });
    return map;
  }, [nodes]);

  return (
    <svg viewBox="0 0 1000 550" role="img" aria-label="Persisted case graph snapshot" className="h-full w-full">
      {links.map((link, index) => {
        const source = positions.get(link.source);
        const target = positions.get(link.target);
        if (!source || !target) return null;
        return <line key={link.source + '-' + link.target + '-' + index} x1={source.x} y1={source.y} x2={target.x} y2={target.y} stroke="var(--color-muted-foreground)" strokeOpacity="0.55" strokeWidth="1.5" />;
      })}
      {nodes.map((node) => {
        const point = positions.get(node.id);
        if (!point) return null;
        const color = GROUP_COLORS[node.group] ?? GROUP_COLORS.unknown;
        const isRoot = node.id === 'node-case';
        const isHub = node.id.startsWith('hub-');
        const label = node.label.length > 30 ? node.label.slice(0, 27) + '...' : node.label;
        return (
          <g key={node.id}>
            <circle cx={point.x} cy={point.y} r={isRoot ? 26 : isHub ? 20 : 13} fill={color} fillOpacity="0.14" stroke={color} strokeWidth={isRoot ? 3 : 2} />
            <text x={point.x} y={point.y + (isRoot ? 42 : isHub ? 34 : 26)} textAnchor="middle" fontSize={isRoot || isHub ? 13 : 11} fill="var(--color-foreground)">{label}</text>
          </g>
        );
      })}
    </svg>
  );
}

function normalizeEntityType(raw: unknown): string {
  const type = safeText(raw, 'unknown').toLowerCase();
  if (type.includes('person') || type === 'name') return 'Person';
  if (type.includes('location') || type.includes('gps') || type.includes('coordinate')) return 'Location';
  if (type.includes('email') || type.includes('mail')) return 'Email';
  if (type.includes('ip')) return 'IP address';
  if (type.includes('phone')) return 'Phone';
  if (type.includes('wallet') || type.includes('crypto')) return 'Wallet';
  if (type.includes('date') || type.includes('time')) return 'Date/time';
  if (type.includes('url') || type.includes('domain')) return 'URL';
  if (type.includes('hash')) return 'Hash';
  if (type.includes('org')) return 'Organization';
  return safeText(raw, 'Unknown');
}

function mapEntities(response: Record<string, unknown>): ReportEntity[] {
  const rows = Array.isArray(response.entities) ? response.entities : [];
  return rows.flatMap((raw, index) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return [];
    const entity = raw as Record<string, unknown>;
    const properties = typeof entity.properties === 'object' && entity.properties !== null
      ? entity.properties as Record<string, unknown> : {};
    return [{
      id: safeText(entity.id, 'entity-' + index),
      name: safeText(entity.name, 'Unknown entity'),
      type: normalizeEntityType(entity.type),
      source: safeText(entity.source_file ?? properties.source_file, 'Source not supplied'),
      confidence: properties.confidence === undefined ? undefined : safeText(properties.confidence),
    }];
  });
}

function mapTimeline(response: Record<string, unknown>): ReportEvent[] {
  const rows = Array.isArray(response.events) ? response.events : [];
  return rows.flatMap((raw, index) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return [];
    const event = raw as Record<string, unknown>;
    const timestamp = safeText(event.timestamp);
    const description = safeText(event.description);
    if (!timestamp || Number.isNaN(Date.parse(timestamp)) || !description) return [];
    return [{
      id: safeText(event.id, 'event-' + index),
      timestamp,
      type: safeText(event.event_type, 'Evidence event'),
      description,
      source: typeof event.source === 'string' ? event.source : undefined,
    }];
  }).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
}

function mapGraph(response: Record<string, unknown>): { nodes: GraphNode[]; links: GraphLink[] } {
  const rawNodes = Array.isArray(response.nodes) ? response.nodes : [];
  const rawEdges = Array.isArray(response.edges) ? response.edges : [];
  const nodes = rawNodes.flatMap((raw, index) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return [];
    const node = raw as Record<string, unknown>;
    const data = typeof node.data === 'object' && node.data !== null ? node.data as Record<string, unknown> : {};
    const id = safeText(node.id, 'graph-node-' + index);
    const rawType = data.entity_type ?? node.type;
    return [{ id, label: safeText(data.label ?? node.label, id), group: normalizeEntityType(rawType).toLowerCase().replace(/[^a-z]/g, '') }];
  });
  const links = rawEdges.flatMap((raw) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return [];
    const edge = raw as Record<string, unknown>;
    if (!edge.source || !edge.target) return [];
    return [{ source: String(edge.source), target: String(edge.target), label: safeText(edge.label, 'RELATED_TO') }];
  });
  return { nodes, links };
}

function summaryText(summaries: SummaryRecord[]): string {
  const parts = summaries.flatMap((summary) => {
    const value = summary.summary ?? summary.executive_summary ?? summary.analysis_summary ?? summary.message;
    return typeof value === 'string' && value.trim() && value !== 'Analysis not yet complete' ? [value.trim()] : [];
  });
  return [...new Set(parts)].join('\n\n');
}

function Metric({ icon: Icon, label, value, detail }: { icon: typeof FileText; label: string; value: string | number; detail: string }) {
  return (
    <div className="rounded-2xl border p-4 sm:p-5" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ background: 'var(--color-gold-dim)', color: 'var(--color-gold)' }}><Icon size={17} /></span>
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight text-foreground">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}

export function Reports() {
  const { activeCase } = useCases();
  const { results } = useForensics();
  const { notify } = useToast();
  const graphRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sourceState, setSourceState] = useState<SourceState>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [entities, setEntities] = useState<ReportEntity[]>([]);
  const [events, setEvents] = useState<ReportEvent[]>([]);
  const [summaries, setSummaries] = useState<SummaryRecord[]>([]);
  const [graph, setGraph] = useState<{ nodes: GraphNode[]; links: GraphLink[] }>({ nodes: [], links: [] });

  const localResult = activeCase ? results[activeCase.id] : undefined;

  useEffect(() => {
    let active = true;
    if (!activeCase) {
      setEntities([]);
      setEvents([]);
      setSummaries([]);
      setGraph({ nodes: [], links: [] });
      setSourceState('unavailable');
      setLoading(false);
      return () => { active = false; };
    }

    setLoading(true);
    setSourceState('loading');
    setLoadError(null);
    Promise.allSettled([
      api.getEntities<Record<string, unknown>>(activeCase.id),
      api.getTimeline<Record<string, unknown>>(activeCase.id),
      api.getSummary<Record<string, unknown>>(activeCase.id),
      api.getGraph<Record<string, unknown>>(activeCase.id),
    ]).then((results) => {
      if (!active) return;
      const [entityResult, timelineResult, summaryResult, graphResult] = results;
      const fulfilledCount = results.filter((item) => item.status === 'fulfilled').length;
      if (fulfilledCount === 0) throw new Error('All persisted report sources are unavailable.');

      const nextEntities = entityResult.status === 'fulfilled' ? mapEntities(entityResult.value) : [];
      const nextEvents = timelineResult.status === 'fulfilled' ? mapTimeline(timelineResult.value) : [];
      const nextSummaries = summaryResult.status === 'fulfilled' && Array.isArray(summaryResult.value.summaries)
        ? summaryResult.value.summaries.filter((item): item is SummaryRecord => typeof item === 'object' && item !== null && !Array.isArray(item))
        : [];
      const nextGraph = graphResult.status === 'fulfilled' ? mapGraph(graphResult.value) : { nodes: [], links: [] };

      setEntities(nextEntities);
      setEvents(nextEvents);
      setSummaries(nextSummaries);
      setGraph(nextGraph);
      setSourceState(fulfilledCount === results.length ? 'backend' : 'partial');
      if (fulfilledCount !== results.length) {
        setLoadError('Some persisted report sources could not be loaded. Sections below use only the sources that responded successfully; missing sections are not filled from local previews.');
      }
      if (fulfilledCount === results.length && nextEntities.length === 0 && nextEvents.length === 0 && nextSummaries.length === 0) {
        setLoadError('The backend returned successfully, but no persisted findings or timeline events are currently available for this case.');
      }
    }).catch((error: unknown) => {
      if (!active) return;
      if (localResult) {
        const localEntities = localResult.entities.map((entity) => ({
          id: entity.id, name: entity.value, type: normalizeEntityType(entity.type),
          source: entity.sourceFile || localResult.fileName || 'Browser-local preview',
          confidence: entity.confidence,
        }));
        const localEvents = getEvidenceTimeline(localResult.entities).map((event) => ({
          id: event.id, timestamp: event.timestamp, type: 'Local extracted timestamp',
          description: event.description, source: 'Browser-local preview',
        }));
        setEntities(localEntities);
        setEvents(localEvents);
        setSummaries([]);
        setGraph({
          nodes: localResult.graphNodes.map((node) => ({ ...node })),
          links: localResult.graphLinks.map((link) => ({ ...link })),
        });
        setSourceState('local-fallback');
      } else {
        setEntities([]);
        setEvents([]);
        setSummaries([]);
        setGraph({ nodes: [], links: [] });
        setSourceState('unavailable');
      }
      setLoadError(error instanceof Error ? error.message : 'Unable to load report data.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [activeCase?.id, localResult]);

  const summary = summaryText(summaries);
  const isPersisted = sourceState === 'backend' || sourceState === 'partial';
  const generatedAt = useMemo(() => new Date().toLocaleString(), [sourceState, activeCase?.id]);
  const sourceLabel = sourceState === 'backend' ? 'Backend-persisted records'
    : sourceState === 'partial' ? 'Partial backend sources'
      : sourceState === 'local-fallback' ? 'Browser-local fallback'
        : sourceState === 'loading' ? 'Loading report sources' : 'Unavailable';

  const generateReport = async () => {
    if (!activeCase || sourceState === 'loading' || sourceState === 'unavailable') {
      notify('Wait for report data to load before exporting.', 'error');
      return;
    }
    setExporting(true);
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const margin = 16;
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const contentWidth = pageWidth - margin * 2;
      let y = margin;
      const addText = (text: string, fontSize = 10, bold = false) => {
        pdf.setFont('helvetica', bold ? 'bold' : 'normal');
        pdf.setFontSize(fontSize);
        const lines = pdf.splitTextToSize(text, contentWidth) as string[];
        for (const line of lines) {
          if (y > pageHeight - margin) { pdf.addPage(); y = margin; }
          pdf.text(line, margin, y);
          y += fontSize * 0.45 + 1.5;
        }
      };
      const addSection = (title: string) => { y += 3; addText(title, 13, true); y += 1; };

      addText('VERITECH PRELIMINARY FORENSIC REPORT', 17, true);
      addText('Generated: ' + new Date().toLocaleString(), 9);
      addText('Data source: ' + sourceLabel, 9);
      addText('This report is an analytical aid, not a court-admissibility determination or a substitute for investigator validation.', 9);
      addSection('Case Details');
      addText('Case: ' + activeCase.case_name);
      addText('Case number: ' + (activeCase.case_number ?? activeCase.id));
      addText('Investigator: ' + activeCase.investigator);
      addText('Type: ' + activeCase.case_type + ' | Status: ' + activeCase.status);
      addText('Opened: ' + activeCase.date_opened);
      addSection('Persisted Case Summary');
      addText(summary || 'No narrative summary was supplied by the persisted summary endpoint.');
      addSection('Extracted Entities (' + entities.length + ')');
      if (!entities.length) addText('No entities were returned by the available source.');
      entities.forEach((entity) => addText('[' + entity.type + '] ' + entity.name + ' — source: ' + entity.source));
      addSection('Evidence Timeline (' + events.length + ')');
      if (!events.length) addText('No timeline events were returned by the available source.');
      events.forEach((event) => addText(new Date(event.timestamp).toLocaleString() + ' — ' + event.description + (event.source ? ' — source: ' + event.source : '')));
      addSection('Knowledge Graph');
      addText('Nodes: ' + graph.nodes.length + ' | Edges: ' + graph.links.length);
      if (graphRef.current && graph.nodes.length) {
        const canvas = await html2canvas(graphRef.current, { backgroundColor: null, scale: 1.5, logging: false });
        const image = canvas.toDataURL('image/png');
        const maxHeight = 85;
        const imageScale = Math.min(contentWidth / canvas.width, maxHeight / canvas.height);
        const imageWidth = canvas.width * imageScale;
        const imageHeight = canvas.height * imageScale;
        if (y + imageHeight > pageHeight - margin) { pdf.addPage(); y = margin; }
        pdf.addImage(image, 'PNG', margin, y, imageWidth, imageHeight);
        y += imageHeight + 4;
      } else {
        addText('No graph snapshot was returned by the available graph source.');
      }
      addSection('Source and Limitations');
      addText('This export reflects the report data visible at generation time. It does not independently validate evidence authenticity, attribution, physical proximity, intent, or the correctness of extracted artifacts. Review original evidence, hashes, parser outputs, and chain-of-custody records before relying on findings.');
      const fileBase = (activeCase.case_number ?? activeCase.id).replace(/[^a-zA-Z0-9_-]/g, '_');
      pdf.save('VERITECH-' + fileBase + '-preliminary-report.pdf');
      notify('Preliminary report PDF exported. Review the source and limitations section before use.', 'success');
    } catch (error: unknown) {
      notify(error instanceof Error ? 'Report export failed: ' + error.message : 'Report export failed.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const sourceTone = sourceState === 'backend' ? 'badge-success' : sourceState === 'partial' ? 'badge-warning' : sourceState === 'local-fallback' ? 'badge-warning' : 'badge-info';

  return (
    <div className="space-y-6 animate-fadein">
      <header className="relative overflow-hidden rounded-3xl border p-6 sm:p-8" style={{ background: 'linear-gradient(125deg, var(--color-surface), var(--color-surface-2))', borderColor: 'var(--color-border)' }}>
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full opacity-10" style={{ background: 'var(--color-gold)', filter: 'blur(55px)' }} />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-foreground)' }}>
              <FileCheck2 size={13} /> Investigation documentation
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Forensic Reports</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">Compile a reviewable snapshot of persisted case findings, evidence chronology and graph context.</p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
              <span className={'rounded-full px-3 py-1 font-medium ' + sourceTone}>{sourceLabel}</span>
              {activeCase && <span className="rounded-full border px-3 py-1 text-muted-foreground" style={{ borderColor: 'var(--color-border)' }}>{activeCase.case_number ?? activeCase.id}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void generateReport()} disabled={exporting || loading || !activeCase || sourceState === 'unavailable'} className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold shadow-lg disabled:cursor-not-allowed disabled:opacity-50" style={{ background: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}>
              <Download size={16} /> {exporting ? 'Preparing PDF…' : 'Export preliminary PDF'}
            </button>
          </div>
        </div>
      </header>

      {!activeCase ? (
        <section className="rounded-2xl border p-10 text-center" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
          <FileText size={36} className="mx-auto mb-3 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Select an investigation case to prepare its report.</p>
        </section>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric icon={FileText} label="Entities" value={entities.length} detail="Returned by the entity source" />
            <Metric icon={CalendarClock} label="Timeline events" value={events.length} detail="Parseable persisted timestamps" />
            <Metric icon={Network} label="Graph structure" value={graph.nodes.length + ' / ' + graph.links.length} detail="Nodes / edges returned" />
            <Metric icon={Activity} label="Summary records" value={summaries.length} detail="Persisted evidence summaries" />
          </section>

          {loadError && (
            <div className="flex items-start gap-3 rounded-xl border p-4 text-sm" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }} role="status">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" style={{ color: 'var(--color-warning)' }} />
              <p className="text-muted-foreground">{loadError}</p>
            </div>
          )}

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.8fr)]">
            <div className="space-y-5">
              <section className="rounded-2xl border p-5 sm:p-6" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Case overview</p>
                    <h2 className="mt-1 text-xl font-semibold text-foreground">{activeCase.case_name}</h2>
                    <p className="mt-1 text-xs text-muted-foreground">{activeCase.case_number ?? activeCase.id} · {activeCase.case_type} · {activeCase.status}</p>
                  </div>
                  <span className="rounded-lg border px-3 py-2 text-xs text-muted-foreground" style={{ borderColor: 'var(--color-border)' }}>Lead: {activeCase.investigator}</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl p-4" style={{ background: 'var(--color-surface-2)' }}>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Case opened</p>
                    <p className="mt-1 text-sm font-medium text-foreground">{activeCase.date_opened || 'Not supplied'}</p>
                  </div>
                  <div className="rounded-xl p-4" style={{ background: 'var(--color-surface-2)' }}>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Report generated</p>
                    <p className="mt-1 text-sm font-medium text-foreground">{generatedAt}</p>
                  </div>
                </div>
                <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--color-border)' }}>
                  <h3 className="text-sm font-semibold text-foreground">Analysis summary</h3>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{summary || (loading ? 'Loading persisted case summaries…' : 'No narrative summary was supplied by the persisted summary endpoint.')}</p>
                </div>
              </section>

              <section className="rounded-2xl border p-5 sm:p-6" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div><h2 className="text-base font-semibold text-foreground">Extracted entities</h2><p className="mt-1 text-xs text-muted-foreground">Backend records only unless the source is explicitly marked as local fallback.</p></div>
                  <span className="rounded-full px-2.5 py-1 text-xs" style={{ background: 'var(--color-surface-2)', color: 'var(--color-muted-foreground)' }}>{entities.length} records</span>
                </div>
                {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading entities…</p> : entities.length ? (
                  <div className="max-h-[420px] overflow-auto">
                    <table className="w-full min-w-[480px] text-left">
                      <thead className="sticky top-0" style={{ background: 'var(--color-surface-2)' }}><tr className="text-[10px] uppercase tracking-wider text-muted-foreground"><th className="px-3 py-3 font-semibold">Entity</th><th className="px-3 py-3 font-semibold">Type</th><th className="px-3 py-3 font-semibold">Source</th></tr></thead>
                      <tbody>{entities.map((entity) => <tr key={entity.id} className="border-t" style={{ borderColor: 'var(--color-border)' }}><td className="max-w-[240px] break-all px-3 py-3 text-xs font-medium text-foreground">{entity.name}</td><td className="px-3 py-3 text-xs text-muted-foreground">{entity.type}</td><td className="max-w-[180px] break-all px-3 py-3 text-xs text-muted-foreground">{entity.source}</td></tr>)}</tbody>
                    </table>
                  </div>
                ) : <p className="py-8 text-center text-sm text-muted-foreground">No entities returned by the available source.</p>}
              </section>

              <section className="rounded-2xl border p-5 sm:p-6" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="text-base font-semibold text-foreground">Evidence chronology</h2><p className="mt-1 text-xs text-muted-foreground">Dates extracted from evidence, not upload or processing times.</p></div><Clock3 size={18} className="text-muted-foreground" /></div>
                {events.length ? <ol className="space-y-4">{events.map((event) => <li key={event.id} className="relative border-l pl-4" style={{ borderColor: 'var(--color-border)' }}><span className="absolute -left-[5px] top-1 h-2 w-2 rounded-full" style={{ background: 'var(--color-gold)' }} /><p className="font-mono text-xs text-foreground">{new Date(event.timestamp).toLocaleString()}</p><p className="mt-1 text-sm text-muted-foreground">{event.description}</p><p className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">{event.type}{event.source ? ' · ' + event.source : ''}</p></li>)}</ol> : <p className="py-6 text-center text-sm text-muted-foreground">No timeline events returned by the available source.</p>}
              </section>
            </div>

            <aside className="space-y-5">
              <section className="rounded-2xl border p-5" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                <div className="mb-3 flex items-center justify-between"><h2 className="text-base font-semibold text-foreground">Knowledge graph</h2><Network size={17} className="text-muted-foreground" /></div>
                <p className="mb-3 text-xs text-muted-foreground">{graph.nodes.length} nodes · {graph.links.length} edges</p>
                <div ref={graphRef} className="h-[300px] overflow-hidden rounded-xl border" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}>
                  {graph.nodes.length ? <GraphSnapshot nodes={graph.nodes} links={graph.links} /> : <div className="flex h-full items-center justify-center px-5 text-center text-xs text-muted-foreground">No persisted graph snapshot available.</div>}
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">Graph edges describe stored graph relationships or evidence grouping. They are not, by themselves, proof of a real-world relationship.</p>
              </section>

              <section className="rounded-2xl border p-5" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                <div className="mb-3 flex items-center gap-2"><ShieldCheck size={17} style={{ color: 'var(--color-success)' }} /><h2 className="text-base font-semibold text-foreground">Source integrity</h2></div>
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2"><span className="text-muted-foreground">Data source</span><span className="font-medium text-foreground">{sourceLabel}</span></div>
                  <div className="flex items-center justify-between gap-2"><span className="text-muted-foreground">Entity records</span><span className="font-medium text-foreground">{sourceState === 'backend' || sourceState === 'partial' ? 'Persisted API' : sourceState === 'local-fallback' ? 'Local preview' : 'Unavailable'}</span></div>
                  <div className="flex items-center justify-between gap-2"><span className="text-muted-foreground">Risk assessment</span><span className="font-medium text-muted-foreground">Not inferred by report</span></div>
                </div>
                <div className="mt-4 rounded-xl p-3 text-[11px] leading-relaxed" style={{ background: 'var(--color-surface-2)', color: 'var(--color-muted-foreground)' }}>This is a preliminary analytical export. It does not certify authenticity, attribution, proximity, intent, or legal admissibility. Validate original evidence, hashes, parser output and chain-of-custody records.</div>
              </section>

              <section className="rounded-2xl border p-5" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                <div className="mb-3 flex items-center gap-2"><Users size={17} className="text-muted-foreground" /><h2 className="text-base font-semibold text-foreground">Report checklist</h2></div>
                <ul className="space-y-2 text-xs text-muted-foreground">
                  <li className="flex items-center gap-2"><CheckCircle2 size={14} style={{ color: isPersisted ? 'var(--color-success)' : 'var(--color-muted-foreground)' }} /> Backend source status displayed</li>
                  <li className="flex items-center gap-2"><CheckCircle2 size={14} style={{ color: entities.length ? 'var(--color-success)' : 'var(--color-muted-foreground)' }} /> Entity section reflects available records</li>
                  <li className="flex items-center gap-2"><CheckCircle2 size={14} style={{ color: events.length ? 'var(--color-success)' : 'var(--color-muted-foreground)' }} /> Chronology reflects available events</li>
                  <li className="flex items-center gap-2"><CheckCircle2 size={14} style={{ color: 'var(--color-success)' }} /> Limitations included in export</li>
                </ul>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

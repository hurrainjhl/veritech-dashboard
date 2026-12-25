import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  AlertCircle, AlertTriangle, CalendarClock, CheckCircle2, Clock3,
  Database, Download, FileCheck2, FileText, HardDrive, History, Network,
  RefreshCw, ShieldCheck,
} from 'lucide-react';
import { useCases } from '../context/CaseContext';
import { useToast } from '../context/ToastContext';
import { api } from '../services/api';
import type { ApiAuditEvent, ApiEvidenceRecord, CaseReportListItem, CaseReportReceipt } from '../services/api';

type ReportEntity = {
  id: string;
  name: string;
  type: string;
  source: string;
  evidenceId: string;
};
type ReportEvent = {
  id: string;
  timestamp: string;
  type: string;
  description: string;
  source?: string;
};
type GraphNode = { id: string; label: string; group: string };
type GraphLink = { source: string; target: string; label: string };
type SummaryRecord = Record<string, unknown>;
type SourceState = 'loading' | 'backend' | 'partial' | 'unavailable';

function safeText(value: unknown, fallback = ''): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value !== null && typeof value === 'object') {
    try { return JSON.stringify(value) ?? fallback; } catch { return fallback; }
  }
  return fallback;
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
      evidenceId: safeText(entity.evidence_id, safeText(entity.id).split('_')[0] || 'Evidence reference not supplied'),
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
    return [{ id, label: safeText(data.label ?? node.label, id), group: normalizeEntityType(rawType).toLowerCase() }];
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

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value < 0) return 'Not recorded';
  if (value < 1000) return value + ' B';
  if (value < 1000 * 1000) return (value / 1000).toFixed(1) + ' KB';
  if (value < 1000 * 1000 * 1000) return (value / 1000000).toFixed(1) + ' MB';
  return (value / 1000000000).toFixed(2) + ' GB';
}

function formatDate(value?: string | null): string {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function statusTone(status?: string | null): CSSProperties {
  const value = (status || 'unknown').toLowerCase();
  const color = value === 'identified' || value === 'parsed' || value === 'completed' || value === 'match' || value === 'applied'
    ? 'var(--color-success)'
    : value === 'type_mismatch' || value === 'corrupt' || value === 'failed' || value === 'mismatch'
      ? 'var(--color-danger)'
      : value === 'unsupported' || value === 'unknown' || value === 'unavailable' || value === 'legacy_unverified'
        ? 'var(--color-warning)'
        : 'var(--color-muted-foreground)';
  return { color, borderColor: color, background: 'var(--color-surface-2)' };
}

function StatusTag({ value }: { value?: string | null }) {
  const label = (value || 'unknown').replace(/_/g, ' ');
  return <span className="inline-flex rounded border px-2 py-1 text-[10px] font-semibold uppercase tracking-wide" style={statusTone(value)}>{label}</span>;
}

function Metric({ icon: Icon, label, value, detail }: { icon: typeof FileText; label: string; value: string | number; detail: string }) {
  return (
    <div className="rounded-lg border p-4" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
        <Icon size={17} className="text-muted-foreground" />
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight text-foreground">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}

function GraphSnapshot({ nodes, links }: { nodes: GraphNode[]; links: GraphLink[] }) {
  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    nodes.forEach((node, index) => {
      const angle = (index / Math.max(nodes.length, 1)) * Math.PI * 2;
      const radius = node.group === 'case' ? 0 : 190;
      map.set(node.id, { x: 500 + Math.cos(angle) * radius, y: 275 + Math.sin(angle) * radius * 0.72 });
    });
    return map;
  }, [nodes]);

  return (
    <svg viewBox="0 0 1000 550" role="img" aria-label="Saved case graph" className="h-full w-full">
      {links.map((link, index) => {
        const source = positions.get(link.source);
        const target = positions.get(link.target);
        if (!source || !target) return null;
        return <line key={link.source + '-' + link.target + '-' + index} x1={source.x} y1={source.y} x2={target.x} y2={target.y} stroke="var(--color-muted-foreground)" strokeOpacity="0.55" strokeWidth="1.5" />;
      })}
      {nodes.map((node) => {
        const point = positions.get(node.id);
        if (!point) return null;
        const color = node.group.includes('person') ? 'var(--color-info)'
          : node.group.includes('location') ? 'var(--color-success)'
            : node.group.includes('transaction') ? 'var(--color-warning)'
              : 'var(--color-gold)';
        const label = node.label.length > 30 ? node.label.slice(0, 27) + '...' : node.label;
        return (
          <g key={node.id}>
            <circle cx={point.x} cy={point.y} r={node.group === 'case' ? 25 : 13} fill="var(--color-surface-2)" stroke={color} strokeWidth="2" />
            <text x={point.x} y={point.y + 26} textAnchor="middle" fontSize="11" fill="var(--color-foreground)">{label}</text>
          </g>
        );
      })}
    </svg>
  );
}

function downloadBlob(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1500);
}

export function Reports() {
  const { activeCase } = useCases();
  const { notify } = useToast();
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [sourceState, setSourceState] = useState<SourceState>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [entities, setEntities] = useState<ReportEntity[]>([]);
  const [events, setEvents] = useState<ReportEvent[]>([]);
  const [summaries, setSummaries] = useState<SummaryRecord[]>([]);
  const [graph, setGraph] = useState<{ nodes: GraphNode[]; links: GraphLink[] }>({ nodes: [], links: [] });
  const [evidence, setEvidence] = useState<ApiEvidenceRecord[]>([]);
  const [auditEvents, setAuditEvents] = useState<ApiAuditEvent[]>([]);
  const [reportHistory, setReportHistory] = useState<CaseReportListItem[]>([]);
  const [latestReceipt, setLatestReceipt] = useState<CaseReportReceipt | null>(null);

  useEffect(() => {
    let active = true;
    if (!activeCase) {
      setEntities([]);
      setEvents([]);
      setSummaries([]);
      setGraph({ nodes: [], links: [] });
      setEvidence([]);
      setAuditEvents([]);
      setReportHistory([]);
      setLatestReceipt(null);
      setSourceState('unavailable');
      setLoading(false);
      return () => { active = false; };
    }

    setLoading(true);
    setLatestReceipt(null);
    setSourceState('loading');
    setLoadError(null);
    Promise.allSettled([
      api.getEntities<Record<string, unknown>>(activeCase.id),
      api.getTimeline<Record<string, unknown>>(activeCase.id),
      api.getSummary<Record<string, unknown>>(activeCase.id),
      api.getGraph<Record<string, unknown>>(activeCase.id),
      api.getEvidence(activeCase.id),
      api.getAuditHistory(activeCase.id),
      api.getCaseReports(activeCase.id),
    ]).then((results) => {
      if (!active) return;
      const [entityResult, timelineResult, summaryResult, graphResult, evidenceResult, auditResult, reportsResult] = results;
      const fulfilledCount = results.filter((item) => item.status === 'fulfilled').length;
      if (fulfilledCount === 0) throw new Error('Could not load saved case records from the backend.');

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
      setEvidence(evidenceResult.status === 'fulfilled' ? evidenceResult.value : []);
      setAuditEvents(auditResult.status === 'fulfilled' ? auditResult.value.events : []);
      setReportHistory(reportsResult.status === 'fulfilled' ? reportsResult.value.reports : []);
      setSourceState(fulfilledCount === results.length ? 'backend' : 'partial');
      if (fulfilledCount !== results.length) {
        setLoadError('Some saved case records could not be loaded. Missing sections are left empty and are not replaced with browser-preview data.');
      }
    }).catch((error: unknown) => {
      if (!active) return;
      setEntities([]);
      setEvents([]);
      setSummaries([]);
      setGraph({ nodes: [], links: [] });
      setEvidence([]);
      setAuditEvents([]);
      setReportHistory([]);
      setSourceState('unavailable');
      setLoadError(error instanceof Error ? error.message : 'Could not load the case report.');
    }).finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [activeCase?.id]);

  const summary = summaryText(summaries);
  const sourceLabel = sourceState === 'backend' ? 'Saved backend records'
    : sourceState === 'partial' ? 'Some saved records unavailable'
      : sourceState === 'loading' ? 'Loading saved case records' : 'Saved case records unavailable';

  const exportReport = async () => {
    if (!activeCase || sourceState === 'loading' || sourceState === 'unavailable') {
      notify('Wait until saved case records have loaded before generating a report.', 'error');
      return;
    }
    setExporting(true);
    try {
      const receipt = await api.generateCaseReport(activeCase.id);
      setLatestReceipt(receipt);
      const pdfResponse = await api.downloadCaseReportFile(activeCase.id, receipt.report_id, 'pdf');
      downloadBlob(await pdfResponse.blob(), 'VERITECH-' + (activeCase.case_number || activeCase.id) + '-Report-v' + receipt.report_version + '.pdf');
      const hasWarnings = receipt.integrity.mismatched > 0
        || receipt.integrity.unavailable > 0
        || receipt.limitations.length > 0;
      notify(
        hasWarnings
          ? 'Report generated. Review the evidence validation, integrity and scope limitations.'
          : 'Version ' + receipt.report_version + ' report generated and downloaded.',
        hasWarnings ? 'warning' : 'success',
      );
      const reports = await api.getCaseReports(activeCase.id);
      setReportHistory(reports.reports);
    } catch (error: unknown) {
      notify(error instanceof Error ? 'Report generation failed: ' + error.message : 'Report generation failed.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const downloadReport = async (reportId: string, version: number, format: 'pdf' | 'json') => {
    if (!activeCase) return;
    try {
      const response = await api.downloadCaseReportFile(activeCase.id, reportId, format);
      downloadBlob(
        await response.blob(),
        'VERITECH-' + (activeCase.case_number || activeCase.id) + '-Report-v' + version + (format === 'pdf' ? '.pdf' : '.json'),
      );
    } catch (error: unknown) {
      notify(error instanceof Error ? 'Download failed: ' + error.message : 'Download failed.', 'error');
    }
  };

  const sourceTone = sourceState === 'backend' ? 'badge-success'
    : sourceState === 'partial' ? 'badge-warning' : 'badge-info';

  return (
    <div className="space-y-5">
      <header className="rounded-lg border p-5 sm:p-6" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <FileCheck2 size={14} /> Investigation documentation
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Forensic reports</h1>
            <p className="mt-1 text-sm text-muted-foreground">Generate a versioned report from evidence, findings and audit records saved for the selected case.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className={'rounded border px-2 py-1 ' + sourceTone}>{sourceLabel}</span>
              {activeCase && <span className="rounded border px-2 py-1 text-muted-foreground" style={{ borderColor: 'var(--color-border)' }}>{activeCase.case_number ?? activeCase.id}</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void exportReport()}
            disabled={exporting || loading || !activeCase || sourceState === 'unavailable'}
            className="inline-flex items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            style={{ background: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}
          >
            {exporting ? <RefreshCw size={16} className="animate-spin" /> : <Download size={16} />}
            {exporting ? 'Generating report…' : 'Generate & download PDF'}
          </button>
        </div>
      </header>

      {!activeCase ? (
        <section className="rounded-lg border p-10 text-center" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
          <FileText size={34} className="mx-auto mb-3 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Select an investigation case to prepare its report.</p>
        </section>
      ) : (
        <>
          {loadError && (
            <div className="flex items-start gap-3 rounded-lg border p-4 text-sm" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }} role="status">
              <AlertTriangle size={17} className="mt-0.5 shrink-0" style={{ color: 'var(--color-warning)' }} />
              <p className="text-muted-foreground">{loadError}</p>
            </div>
          )}

          <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Metric icon={HardDrive} label="Evidence items" value={evidence.length} detail="Saved in this case" />
            <Metric icon={FileText} label="Entities" value={entities.length} detail="Backend records" />
            <Metric icon={CalendarClock} label="Timeline" value={events.length} detail="Parser-backed events" />
            <Metric icon={Network} label="Graph" value={graph.nodes.length + ' / ' + graph.links.length} detail="Nodes / edges" />
            <Metric icon={History} label="Audit events" value={auditEvents.length} detail="Saved case history" />
          </section>

          <section className="rounded-lg border p-5" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Case information</h2>
                <p className="mt-1 text-xs text-muted-foreground">Values are read from the selected case record.</p>
              </div>
              <span className="text-xs text-muted-foreground">{activeCase.case_number ?? activeCase.id}</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                ['Case name', activeCase.case_name],
                ['Investigator', activeCase.investigator],
                ['Case type', activeCase.case_type],
                ['Status / priority', activeCase.status + ' / ' + activeCase.priority],
              ].map(([label, value]) => (
                <div key={label} className="rounded-md p-3" style={{ background: 'var(--color-surface-2)' }}>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
                  <p className="mt-1 break-words text-sm font-medium text-foreground">{value}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--color-border)' }}>
              <h3 className="text-sm font-semibold text-foreground">Recorded analysis summary</h3>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{summary || (loading ? 'Loading saved summaries…' : 'No analysis summary is recorded for this case.')}</p>
            </div>
          </section>

          <section className="rounded-lg border" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
            <div className="flex items-center justify-between gap-3 border-b p-4" style={{ borderColor: 'var(--color-border)' }}>
              <div>
                <h2 className="text-sm font-semibold text-foreground">Evidence inventory</h2>
                <p className="mt-1 text-xs text-muted-foreground">Original filename, recorded SHA-256 and current backend validation/analysis state.</p>
              </div>
              <span className="text-xs text-muted-foreground">{evidence.length} items</span>
            </div>
            {evidence.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left">
                  <thead style={{ background: 'var(--color-surface-2)' }}>
                    <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-3 py-3 font-semibold">Evidence</th>
                      <th className="px-3 py-3 font-semibold">Size</th>
                      <th className="px-3 py-3 font-semibold">Validation</th>
                      <th className="px-3 py-3 font-semibold">Analysis</th>
                      <th className="px-3 py-3 font-semibold">SHA-256</th>
                      <th className="px-3 py-3 font-semibold">Read-only</th>
                    </tr>
                  </thead>
                  <tbody>
                    {evidence.map((item) => (
                      <tr key={item.id} className="border-t align-top" style={{ borderColor: 'var(--color-border)' }}>
                        <td className="max-w-[230px] px-3 py-3">
                          <p className="break-all text-xs font-semibold text-foreground">{item.original_filename}</p>
                          <p className="mt-1 font-mono text-[10px] text-muted-foreground">{item.id}</p>
                          <p className="mt-1 text-[10px] text-muted-foreground">{item.detected_format || item.file_category || 'Format not identified'}</p>
                          {item.validation_details && <p className="mt-1 max-w-[220px] text-[10px] text-muted-foreground">{item.validation_details}</p>}
                        </td>
                        <td className="px-3 py-3 text-xs text-foreground">{formatBytes(item.file_size_bytes)}</td>
                        <td className="px-3 py-3"><StatusTag value={item.validation_status || 'legacy_unverified'} /></td>
                        <td className="px-3 py-3"><StatusTag value={item.analysis_status} /></td>
                        <td className="max-w-[190px] break-all px-3 py-3 font-mono text-[10px] text-muted-foreground">{item.sha256_hash}</td>
                        <td className="px-3 py-3">
                          <StatusTag value={item.is_read_only ? 'applied' : 'not_confirmed'} />
                          {item.read_only_warning && <p className="mt-1 max-w-[130px] text-[10px] text-muted-foreground">{item.read_only_warning}</p>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="p-6 text-center text-sm text-muted-foreground">{loading ? 'Loading evidence inventory…' : 'No evidence records are saved for this case.'}</p>}
            <p className="border-t px-4 py-3 text-[11px] text-muted-foreground" style={{ borderColor: 'var(--color-border)' }}>SHA-256 values shown here were recorded at ingestion. The report-generation action performs a fresh recheck of the stored evidence files.</p>
          </section>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.85fr)]">
            <div className="space-y-5">
              <section className="rounded-lg border p-5" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div><h2 className="text-sm font-semibold text-foreground">Extracted entities</h2><p className="mt-1 text-xs text-muted-foreground">Only entities returned by the saved case APIs are shown.</p></div>
                  <span className="text-xs text-muted-foreground">{entities.length} records</span>
                </div>
                {entities.length ? (
                  <div className="max-h-[360px] overflow-auto">
                    <table className="w-full min-w-[520px] text-left">
                      <thead className="sticky top-0" style={{ background: 'var(--color-surface-2)' }}><tr className="text-[10px] uppercase tracking-wider text-muted-foreground"><th className="px-3 py-2 font-semibold">Entity</th><th className="px-3 py-2 font-semibold">Type</th><th className="px-3 py-2 font-semibold">Source file</th><th className="px-3 py-2 font-semibold">Evidence ID</th></tr></thead>
                      <tbody>{entities.map((entity) => <tr key={entity.id} className="border-t" style={{ borderColor: 'var(--color-border)' }}><td className="max-w-[190px] break-all px-3 py-2 text-xs font-medium text-foreground">{entity.name}</td><td className="px-3 py-2 text-xs text-muted-foreground">{entity.type}</td><td className="max-w-[150px] break-all px-3 py-2 text-xs text-muted-foreground">{entity.source}</td><td className="max-w-[120px] break-all px-3 py-2 font-mono text-[10px] text-muted-foreground">{entity.evidenceId}</td></tr>)}</tbody>
                    </table>
                  </div>
                ) : <p className="py-6 text-center text-sm text-muted-foreground">No entities are recorded for this case.</p>}
              </section>

              <section className="rounded-lg border p-5" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="text-sm font-semibold text-foreground">Evidence chronology</h2><p className="mt-1 text-xs text-muted-foreground">Dates extracted from evidence, not upload or processing times.</p></div><Clock3 size={17} className="text-muted-foreground" /></div>
                {events.length ? <ol className="space-y-4">{events.map((event) => <li key={event.id} className="relative border-l pl-4" style={{ borderColor: 'var(--color-border)' }}><span className="absolute -left-[5px] top-1 h-2 w-2 rounded-full" style={{ background: 'var(--color-gold)' }} /><p className="font-mono text-xs text-foreground">{formatDate(event.timestamp)}</p><p className="mt-1 text-sm text-muted-foreground">{event.description}</p><p className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">{event.type}{event.source ? ' · ' + event.source : ''}</p></li>)}</ol> : <p className="py-6 text-center text-sm text-muted-foreground">No parser-backed timeline events are recorded for this case.</p>}
              </section>

              <section className="rounded-lg border p-5" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                <div className="mb-3 flex items-center justify-between gap-3"><div><h2 className="text-sm font-semibold text-foreground">Saved audit history</h2><p className="mt-1 text-xs text-muted-foreground">Evidence receipt, validation and processing events from the case audit log.</p></div><History size={17} className="text-muted-foreground" /></div>
                {auditEvents.length ? <div className="max-h-[320px] space-y-2 overflow-auto">{auditEvents.slice(0, 20).map((event) => <div key={event.id} className="rounded-md border p-3" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface-2)' }}><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold text-foreground">{event.action.replace(/_/g, ' ')}</span><span className="text-[10px] text-muted-foreground">{formatDate(event.timestamp)}</span></div><p className="mt-1 break-words text-[10px] text-muted-foreground">{Object.entries(event.details || {}).map(([key, value]) => key + ': ' + safeText(value)).join(' · ')}</p></div>)}</div> : <p className="py-5 text-center text-sm text-muted-foreground">No audit events are recorded for this case.</p>}
              </section>
            </div>

            <aside className="space-y-5">
              <section className="rounded-lg border p-4" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold text-foreground">Saved knowledge graph</h2><Network size={17} className="text-muted-foreground" /></div>
                <p className="mb-3 text-xs text-muted-foreground">{graph.nodes.length} nodes · {graph.links.length} edges</p>
                <div className="h-[270px] overflow-hidden rounded-md border" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}>
                  {graph.nodes.length ? <GraphSnapshot nodes={graph.nodes} links={graph.links} /> : <div className="flex h-full items-center justify-center px-5 text-center text-xs text-muted-foreground">No graph information is available for this case.</div>}
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">Graph relationships are displayed as recorded. They do not independently establish real-world association.</p>
              </section>

              <section className="rounded-lg border p-4" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                <div className="mb-3 flex items-center gap-2"><ShieldCheck size={16} style={{ color: 'var(--color-gold)' }} /><h2 className="text-sm font-semibold text-foreground">Report safeguards</h2></div>
                <ul className="space-y-2 text-xs text-muted-foreground">
                  <li className="flex items-start gap-2"><CheckCircle2 size={14} className="mt-0.5 shrink-0" /> Uses saved case evidence and audit records.</li>
                  <li className="flex items-start gap-2"><CheckCircle2 size={14} className="mt-0.5 shrink-0" /> Recomputes stored-file SHA-256 at generation.</li>
                  <li className="flex items-start gap-2"><CheckCircle2 size={14} className="mt-0.5 shrink-0" /> Records a versioned JSON manifest and PDF.</li>
                  <li className="flex items-start gap-2"><AlertCircle size={14} className="mt-0.5 shrink-0" style={{ color: 'var(--color-warning)' }} /> Does not certify legal admissibility or examiner opinion.</li>
                </ul>
              </section>

              <section className="rounded-lg border p-4" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-sm font-semibold text-foreground">Report versions</h2><span className="text-xs text-muted-foreground">{reportHistory.length}</span></div>
                {reportHistory.length ? <div className="space-y-2">{reportHistory.map((report) => <div key={report.report_id} className="rounded-md border p-3" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface-2)' }}><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-foreground">Version {report.report_version}</span><span className="text-[10px] text-muted-foreground">{formatDate(report.generated_at)}</span></div><p className="mt-1 break-all font-mono text-[9px] text-muted-foreground">{report.pdf_sha256 || report.report_id}</p><div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={() => void downloadReport(report.report_id, report.report_version, 'pdf')} className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-medium text-foreground" style={{ borderColor: 'var(--color-border)' }}><Download size={11} /> PDF</button><button type="button" onClick={() => void downloadReport(report.report_id, report.report_version, 'json')} className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-medium text-foreground" style={{ borderColor: 'var(--color-border)' }}><Database size={11} /> JSON</button></div></div>)}</div> : <p className="py-4 text-center text-xs text-muted-foreground">No reports have been generated for this case.</p>}
              </section>

              {latestReceipt && (
                <section className="rounded-lg border p-4" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
                  <h2 className="text-sm font-semibold text-foreground">Latest report integrity receipt</h2>
                  <div className="mt-3 space-y-2 text-xs">
                    <div className="flex justify-between gap-2"><span className="text-muted-foreground">Hash matches</span><StatusTag value={String(latestReceipt.integrity.matched) + ' matched'} /></div>
                    <div className="flex justify-between gap-2"><span className="text-muted-foreground">Mismatches</span><StatusTag value={String(latestReceipt.integrity.mismatched) + ' mismatched'} /></div>
                    <div className="flex justify-between gap-2"><span className="text-muted-foreground">Unavailable</span><StatusTag value={String(latestReceipt.integrity.unavailable) + ' unavailable'} /></div>
                  </div>
                  <p className="mt-3 break-all text-[10px] text-muted-foreground">PDF SHA-256: {latestReceipt.pdf_sha256}</p>
                  <p className="mt-1 break-all text-[10px] text-muted-foreground">JSON SHA-256: {latestReceipt.json_sha256}</p>
                  {latestReceipt.limitations.length > 0 && <div className="mt-3 border-t pt-3" style={{ borderColor: 'var(--color-border)' }}><p className="mb-2 text-xs font-semibold text-foreground">Report limitations</p><ul className="list-disc space-y-1 pl-4 text-[10px] text-muted-foreground">{latestReceipt.limitations.slice(0, 8).map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
                </section>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

import { useMemo, useRef, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { useCases } from '../context/CaseContext';
import { useForensics } from '../context/ForensicsContext';
import { useToast } from '../context/ToastContext';
import { getEvidenceTimeline } from '../lib/forensics';

const GROUP_COLORS: Record<string, string> = {
  case: '#d97706',
  email: '#2563eb',
  ip: '#dc2626',
  phone: '#16a34a',
  wallet: '#b45309',
  person: '#7c3aed',
  url: '#0891b2',
  hash: '#4b5563',
  datetime: '#6d28d9',
  location: '#0f766e',
};

function GraphSnapshot({
  nodes,
  links,
}: {
  nodes: Array<{ id: string; label: string; group: string }>;
  links: Array<{ source: string; target: string; label: string }>;
}) {
  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const others = nodes.filter((node) => node.id !== 'node-case');
    map.set('node-case', { x: 500, y: 275 });
    others.forEach((node, index) => {
      const isHub = node.id.startsWith('hub-');
      const sameGroupIndex = others.slice(0, index).filter((item) => item.id.startsWith('hub-') === isHub).length;
      const count = others.filter((item) => item.id.startsWith('hub-') === isHub).length;
      const angle = (sameGroupIndex / Math.max(count, 1)) * Math.PI * 2;
      const radius = isHub ? 135 : 235;
      map.set(node.id, {
        x: 500 + Math.cos(angle) * radius,
        y: 275 + Math.sin(angle) * radius * 0.72,
      });
    });
    return map;
  }, [nodes]);

  return (
    <svg
      viewBox="0 0 1000 550"
      role="img"
      aria-label="Knowledge graph snapshot"
      className="h-full w-full"
      style={{ background: '#ffffff' }}
    >
      {links.map((link, index) => {
        const source = positions.get(link.source);
        const target = positions.get(link.target);
        if (!source || !target) return null;
        return (
          <line
            key={`${link.source}-${link.target}-${index}`}
            x1={source.x}
            y1={source.y}
            x2={target.x}
            y2={target.y}
            stroke="#94a3b8"
            strokeWidth={link.label === 'contains' ? 2 : 1}
          />
        );
      })}
      {nodes.map((node) => {
        const point = positions.get(node.id);
        if (!point) return null;
        const color = GROUP_COLORS[node.group] ?? '#475569';
        const hub = node.id.startsWith('hub-');
        const root = node.id === 'node-case';
        const label = node.label.length > 30 ? `${node.label.slice(0, 27)}...` : node.label;
        return (
          <g key={node.id}>
            <circle
              cx={point.x}
              cy={point.y}
              r={root ? 26 : hub ? 20 : 13}
              fill={color}
              fillOpacity={0.14}
              stroke={color}
              strokeWidth={root ? 3 : 2}
            />
            <text
              x={point.x}
              y={point.y + (root ? 42 : hub ? 34 : 26)}
              textAnchor="middle"
              fontSize={root || hub ? 13 : 11}
              fill="#1f2937"
            >
              {label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function Reports() {
  const { activeCase } = useCases();
  const { results } = useForensics();
  const { notify } = useToast();
  const graphRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);

  const result = activeCase ? results[activeCase.id] : undefined;
  const timeline = useMemo(
    () => result ? getEvidenceTimeline(result.entities) : [],
    [result],
  );

  const generateReport = async () => {
    if (!activeCase || !result) {
      notify('Select a case with processed evidence before generating a report.', 'error');
      return;
    }
    if (!graphRef.current) {
      notify('The knowledge graph preview is not ready yet.', 'error');
      return;
    }

    setExporting(true);
    try {
      const graphCanvas = await html2canvas(graphRef.current, {
        backgroundColor: '#ffffff',
        scale: 2,
        logging: false,
      });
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
          if (y > pageHeight - margin) {
            pdf.addPage();
            y = margin;
          }
          pdf.text(line, margin, y);
          y += fontSize * 0.45 + 1.5;
        }
      };
      const addSection = (title: string) => {
        y += 3;
        addText(title, 13, true);
        y += 1;
      };

      addText('VERITECH FORENSIC CASE REPORT', 18, true);
      addText(`Generated ${new Date().toLocaleString()}`, 9);
      addSection('Case Details');
      addText(`Case: ${activeCase.case_name}`);
      addText(`Case number: ${activeCase.case_number ?? activeCase.id}`);
      addText(`Investigator: ${activeCase.investigator}`);
      addText(`Type: ${activeCase.case_type} | Status: ${activeCase.status}`);
      addText(`Opened: ${activeCase.date_opened}`);

      addSection('Case Analysis Summary');
      addText(`Risk level: ${result.riskLevel}`);
      addText(result.summary || activeCase.description || 'No case summary is available.');

      addSection(`Extracted Entities (${result.entities.length})`);
      if (result.entities.length === 0) addText('No entities were extracted.');
      for (const entity of result.entities) {
        addText(`[${entity.type}] ${entity.value} — ${entity.occurrences} occurrence(s); ${entity.confidence} confidence`);
      }

      addSection('Knowledge Graph Snapshot');
      const graphImage = graphCanvas.toDataURL('image/png');
      const maxImageWidth = contentWidth;
      const maxImageHeight = 95;
      const scale = Math.min(
        maxImageWidth / graphCanvas.width,
        maxImageHeight / graphCanvas.height,
      );
      const imageWidth = graphCanvas.width * scale;
      const imageHeight = graphCanvas.height * scale;
      if (y + imageHeight > pageHeight - margin) {
        pdf.addPage();
        y = margin;
      }
      pdf.addImage(graphImage, 'PNG', margin, y, imageWidth, imageHeight);
      y += imageHeight + 4;

      addSection(`Evidence Timeline (${timeline.length} timestamps)`);
      if (timeline.length === 0) addText('No evidence date/time entities were extracted.');
      for (const event of timeline) {
        addText(`${new Date(event.timestamp).toLocaleString()} — ${event.description}`);
      }

      const fileBase = (activeCase.case_number ?? activeCase.id).replace(/[^a-zA-Z0-9_-]/g, '_');
      pdf.save(`VERITECH-${fileBase}-report.pdf`);
      notify('Courtroom report PDF generated.', 'success');
    } catch (error: unknown) {
      notify(error instanceof Error ? `Report export failed: ${error.message}` : 'Report export failed.', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fadein">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground tracking-tight">Reports</h1>
          <p className="mt-1 text-sm text-muted-foreground">Generate a printable case report from saved local analysis.</p>
        </div>
        <button
          type="button"
          onClick={() => void generateReport()}
          disabled={exporting || !activeCase || !result}
          className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          style={{ background: 'var(--color-gold)', color: '#111' }}
        >
          <Download size={16} />
          {exporting ? 'Generating PDF...' : 'Generate Courtroom Report'}
        </button>
      </header>

      {!activeCase || !result ? (
        <section
          className="rounded-xl border p-10 text-center"
          style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
        >
          <FileText size={36} className="mx-auto mb-3 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Select a case and process its evidence to preview a report.</p>
        </section>
      ) : (
        <article
          className="space-y-5 rounded-xl border p-6"
          style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
        >
          <section>
            <h2 className="text-lg font-semibold text-foreground">{activeCase.case_name}</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {activeCase.case_number ?? activeCase.id} · {activeCase.investigator} · {activeCase.case_type}
            </p>
          </section>
          <section>
            <h3 className="text-sm font-semibold text-foreground">Case Analysis Summary</h3>
            <p className="mt-2 text-sm text-muted-foreground">{result.summary}</p>
            <p className="mt-2 text-xs text-muted-foreground">Risk level: {result.riskLevel}</p>
          </section>
          <section>
            <h3 className="text-sm font-semibold text-foreground">Knowledge Graph Snapshot</h3>
            <div
              ref={graphRef}
              className="mt-2 h-80 overflow-hidden rounded-lg border"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <GraphSnapshot nodes={result.graphNodes} links={result.graphLinks} />
            </div>
          </section>
          <section>
            <h3 className="text-sm font-semibold text-foreground">
              Extracted Entities ({result.entities.length})
            </h3>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {result.entities.slice(0, 40).map((entity) => (
                <li
                  key={entity.id}
                  className="rounded-md border px-3 py-2 text-xs"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <span className="font-semibold text-foreground">[{entity.type}]</span>{' '}
                  <span className="break-all text-muted-foreground">{entity.value}</span>
                </li>
              ))}
            </ul>
            {result.entities.length > 40 && (
              <p className="mt-2 text-xs text-muted-foreground">
                The PDF contains all {result.entities.length} entities; preview shows the first 40.
              </p>
            )}
          </section>
          <section>
            <h3 className="text-sm font-semibold text-foreground">
              Evidence Timeline ({timeline.length} timestamps)
            </h3>
            <ol className="mt-2 space-y-2">
              {timeline.map((event) => (
                <li key={event.id} className="border-l-2 pl-3 text-xs" style={{ borderColor: 'var(--color-gold)' }}>
                  <span className="font-medium text-foreground">{new Date(event.timestamp).toLocaleString()}</span>
                  <span className="ml-2 text-muted-foreground">{event.description}</span>
                </li>
              ))}
              {timeline.length === 0 && <li className="text-xs text-muted-foreground">No evidence timestamps found.</li>}
            </ol>
          </section>
        </article>
      )}
    </div>
  );
}

/**
 * NetworkGraph — Communication / Flow visualisation
 * ──────────────────────────────────────────────────
 * Uses react-force-graph (ForceGraph2D) which renders on a <canvas>
 * element — much smoother than SVG for large graphs.
 *
 * Layout:
 *   • Central "hub" nodes for each entity category (IP, Email, …)
 *   • Individual entity nodes orbit their hub
 *   • Directed links show data flow (Email → IP, Suspect → Wallet, …)
 *   • Node labels are always visible (canvas text)
 *   • Hover highlights a node and its direct neighbours
 *   • Fullscreen toggle via FullscreenWrapper
 *
 * Falls back to a "no data" placeholder if no evidence is processed.
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import ForceGraph2D from 'react-force-graph-2d';
import {
  Network,
  Wifi,
  Mail,
  Hash,
  Users,
  Globe,
  Smartphone,
  Info,
} from 'lucide-react';
import { useForensics } from '../context/ForensicsContext';
import { useCases } from '../context/CaseContext';
import { FullscreenWrapper } from '../components/common/FullscreenWrapper';
import type { ExtractedEntity } from '../lib/forensics';

// ─── Colour palette (matches KnowledgeGraph) ─────────────────────────────────

const TYPE_COLOR: Record<string, string> = {
  'Email':          '#3b82f6',
  'IP Address':     '#ef4444',
  'Phone Number':   '#22c55e',
  'Crypto Wallet':  '#f59e0b',
  'Name':           '#a855f7',
  'URL':            '#06b6d4',
  'Hash (MD5/SHA)': '#6b7280',
  'Date/Time':      '#8b5cf6',
  'Location':       '#14b8a6',
  '__hub':          '#e8b84b',
  '__root':         '#e8b84b',
};

function colorOf(node: FGNode): string {
  if (node.kind === 'root') return '#e8b84b';
  if (node.kind === 'hub')  return TYPE_COLOR['__hub'];
  return TYPE_COLOR[node.entityType ?? ''] ?? '#6b7280';
}

function sizeOf(node: FGNode): number {
  if (node.kind === 'root') return 10;
  if (node.kind === 'hub')  return 7;
  return 4 + Math.min((node.occurrences ?? 1) * 1.5, 8);
}

// ─── Graph data model ─────────────────────────────────────────────────────────

interface FGNode {
  id: string;
  label: string;
  kind: 'root' | 'hub' | 'entity';
  entityType?: string;
  occurrences?: number;
  // force-graph adds these at runtime:
  x?: number;
  y?: number;
}

interface FGLink {
  source: string;
  target: string;
  label: string;
  curvature?: number;
}

interface GraphData {
  nodes: FGNode[];
  links: FGLink[];
}

function buildGraphData(entities: ExtractedEntity[], caseLabel: string): GraphData {
  const nodes: FGNode[] = [];
  const links: FGLink[] = [];

  // Root node
  nodes.push({ id: '__root', label: caseLabel, kind: 'root' });

  // Hubs per type
  const typesFound = [...new Set(entities.map((e) => e.type))];
  for (const type of typesFound) {
    const hubId = `hub_${type}`;
    const count = entities.filter((e) => e.type === type).length;
    nodes.push({ id: hubId, label: `${type} (${count})`, kind: 'hub', entityType: type });
    links.push({ source: '__root', target: hubId, label: 'contains' });
  }

  // Entity nodes (cap per type to keep graph readable)
  const seen = new Map<string, number>();
  for (const ent of entities) {
    const hubId = `hub_${ent.type}`;
    const soFar = seen.get(ent.type) ?? 0;
    if (soFar >= 12) continue;
    seen.set(ent.type, soFar + 1);

    const nodeId = `ent_${ent.id}`;
    const truncLabel = ent.value.length > 28 ? ent.value.slice(0, 25) + '…' : ent.value;
    nodes.push({
      id: nodeId,
      label: truncLabel,
      kind: 'entity',
      entityType: ent.type,
      occurrences: ent.occurrences,
    });
    links.push({
      source: hubId,
      target: nodeId,
      label: ent.type,
      curvature: 0.1,
    });
  }

  // Cross-links: Email → IP (simulates communication flow)
  const emails = entities.filter((e) => e.type === 'Email').slice(0, 3);
  const ips    = entities.filter((e) => e.type === 'IP Address').slice(0, 3);
  for (const email of emails) {
    for (const ip of ips) {
      links.push({
        source: `ent_${email.id}`,
        target: `ent_${ip.id}`,
        label: 'contacted',
        curvature: 0.25,
      });
    }
  }

  // Wallet → Email (financial flow)
  const wallets = entities.filter((e) => e.type === 'Crypto Wallet').slice(0, 2);
  for (const w of wallets) {
    if (emails[0]) {
      links.push({
        source: `ent_${w.id}`,
        target: `ent_${emails[0].id}`,
        label: 'funds_from',
        curvature: 0.3,
      });
    }
  }

  return { nodes, links };
}

// ─── Main component ───────────────────────────────────────────────────────────

export function NetworkGraph() {
  const { id } = useParams<{ id: string }>();
  const { activeCase } = useCases();
  const { getResult }  = useForensics();

  const caseId = id ?? activeCase?.id ?? 'offline-default';
  const result = getResult(caseId);

  const [graphData, setGraphData]   = useState<GraphData>({ nodes: [], links: [] });
  const [hoveredNode, setHoveredNode] = useState<FGNode | null>(null);
  const [highlightNodes, setHighlight] = useState<Set<string>>(new Set());
  const fgRef = useRef<any>(null);

  useEffect(() => {
    if (!result) {
      setGraphData({ nodes: [], links: [] });
      return;
    }
    const label = result.fileName || `Case ${caseId.slice(0, 8)}`;
    setGraphData(buildGraphData(result.entities, label));
  }, [result, caseId]);

  // Highlight node + direct neighbours on hover
  const handleNodeHover = useCallback((node: FGNode | null) => {
    setHoveredNode(node);
    if (!node) { setHighlight(new Set()); return; }
    const neighbours = new Set<string>([node.id]);
    for (const l of graphData.links) {
      const src = typeof l.source === 'object' ? (l.source as FGNode).id : l.source;
      const tgt = typeof l.target === 'object' ? (l.target as FGNode).id : l.target;
      if (src === node.id) neighbours.add(tgt);
      if (tgt === node.id) neighbours.add(src);
    }
    setHighlight(neighbours);
  }, [graphData.links]);

  const paintNode = useCallback((node: FGNode, ctx: CanvasRenderingContext2D) => {
    const r     = sizeOf(node);
    const color = colorOf(node);
    const hov   = highlightNodes.size > 0 && !highlightNodes.has(node.id);
    const x = node.x ?? 0;
    const y = node.y ?? 0;

    // Glow
    if (highlightNodes.has(node.id) || highlightNodes.size === 0) {
      ctx.shadowBlur  = 12;
      ctx.shadowColor = color;
    } else {
      ctx.shadowBlur = 0;
    }

    // Circle
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle   = hov ? '#1a1a1a' : color + (hov ? '40' : 'cc');
    ctx.strokeStyle = hov ? '#374151' : color;
    ctx.lineWidth   = 1.5;
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur  = 0;

    // Label
    if (!hov || highlightNodes.has(node.id)) {
      ctx.font         = node.kind === 'root' ? 'bold 10px Inter,sans-serif' : '9px Inter,sans-serif';
      ctx.textAlign    = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle    = hov ? '#374151' : (node.kind === 'entity' ? '#e5e7eb' : color);
      ctx.fillText(node.label, x, y + r + 2);
    }
  }, [highlightNodes]);

  const graphPanel = (height: number) => (
    <div className="w-full overflow-hidden" style={{ height, background: '#080810' }}>
      {graphData.nodes.length === 0 ? (
        <div className="flex h-full items-center justify-center flex-col gap-4">
          <Network size={40} style={{ color: '#374151' }} />
          <p className="text-sm text-muted-foreground">No network data yet.</p>
          <Link to="/" className="text-sm font-semibold" style={{ color: 'var(--color-gold)' }}>
            Process evidence on the Dashboard →
          </Link>
        </div>
      ) : (
        <ForceGraph2D
          ref={fgRef}
          graphData={graphData}
          width={undefined}   // fills container
          height={height}
          backgroundColor="#080810"
          nodeCanvasObject={paintNode}
          nodeCanvasObjectMode={() => 'replace'}
          nodeRelSize={1}
          linkColor={(l: FGLink) => {
            const src = typeof l.source === 'object' ? (l.source as FGNode).id : l.source;
            const tgt = typeof l.target === 'object' ? (l.target as FGNode).id : l.target;
            const dim = highlightNodes.size > 0 &&
              !highlightNodes.has(src) && !highlightNodes.has(tgt);
            return dim ? '#1f2937' : l.label === 'contacted' ? '#e8b84b80' : '#37415180';
          }}
          linkWidth={(l: FGLink) =>
            l.label === 'contacted' ? 2 : l.label === 'contains' ? 1.5 : 1
          }
          linkDirectionalArrowLength={4}
          linkDirectionalArrowRelPos={1}
          linkCurvature={(l: FGLink) => l.curvature ?? 0}
          onNodeHover={handleNodeHover}
          cooldownTicks={80}
          d3AlphaDecay={0.02}
          d3VelocityDecay={0.3}
        />
      )}
    </div>
  );

  return (
    <div className="space-y-6 animate-fadein">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground tracking-tight">Network Graph</h1>
          <p className="text-sm text-muted-foreground mt-1 flex items-center gap-2">
            <Wifi size={14} />
            Communication flow visualisation · Case #{caseId.slice(0, 8)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        {/* Graph */}
        <div className="lg:col-span-3">
          <FullscreenWrapper
            title="Network Graph"
            subtitle="Force-directed communication flow"
            normalHeight={580}
          >
            {({ isFullscreen }) => graphPanel(isFullscreen ? window.innerHeight - 56 : 580 - 48)}
          </FullscreenWrapper>
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Hovered node detail */}
          {hoveredNode && (
            <div
              className="rounded-xl border p-4"
              style={{
                background: 'var(--color-surface)',
                borderColor: (TYPE_COLOR[hoveredNode.entityType ?? '__hub'] ?? '#374151') + '50',
              }}
            >
              <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                Hovered
              </p>
              <p className="text-sm font-semibold text-foreground break-all">
                {hoveredNode.label}
              </p>
              {hoveredNode.entityType && (
                <span
                  className="text-[10px] font-bold mt-1.5 inline-block px-2 py-0.5 rounded"
                  style={{
                    background: (TYPE_COLOR[hoveredNode.entityType] ?? '#374151') + '20',
                    color: TYPE_COLOR[hoveredNode.entityType] ?? '#9ca3af',
                  }}
                >
                  {hoveredNode.entityType}
                </span>
              )}
              {hoveredNode.occurrences != null && (
                <p className="text-xs text-muted-foreground mt-1">×{hoveredNode.occurrences} occurrences</p>
              )}
            </div>
          )}

          {/* Legend */}
          <div
            className="rounded-xl border p-4"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
              Node Types
            </p>
            <div className="space-y-2">
              {[
                { type: 'Email',          icon: Mail,       label: 'Email' },
                { type: 'IP Address',     icon: Wifi,       label: 'IP Address' },
                { type: 'Crypto Wallet',  icon: Hash,       label: 'Crypto Wallet' },
                { type: 'Name',           icon: Users,      label: 'Person / Name' },
                { type: 'URL',            icon: Globe,      label: 'URL' },
                { type: 'Phone Number',   icon: Smartphone, label: 'Phone Number' },
                { type: 'Location',       icon: Network,     label: 'GPS Location' },
              ].map(({ type, icon: Icon, label }) => (
                <div key={type} className="flex items-center gap-2">
                  <span
                    className="w-3 h-3 rounded-full flex-shrink-0"
                    style={{ background: TYPE_COLOR[type] ?? '#6b7280' }}
                  />
                  <Icon size={11} style={{ color: TYPE_COLOR[type] ?? '#6b7280' }} />
                  <span className="text-xs text-foreground">{label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Flow legend */}
          <div
            className="rounded-xl border p-4"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
              Edge Types
            </p>
            <div className="space-y-2.5">
              {[
                { color: '#e8b84b', label: 'contacted', desc: 'Communication flow' },
                { color: '#374151', label: 'contains',  desc: 'Category grouping'  },
                { color: '#6b7280', label: 'funds_from',desc: 'Financial flow'     },
              ].map(({ color, label, desc }) => (
                <div key={label} className="flex items-start gap-2">
                  <div className="mt-1.5 w-6 h-0.5 flex-shrink-0 rounded" style={{ background: color }} />
                  <div>
                    <span className="text-xs font-mono text-foreground">{label}</span>
                    <p className="text-[10px] text-muted-foreground">{desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div
            className="rounded-xl border p-3 flex items-start gap-2 text-xs"
            style={{ background: 'rgba(59,130,246,0.05)', borderColor: 'rgba(59,130,246,0.2)', color: '#93c5fd' }}
          >
            <Info size={13} className="flex-shrink-0 mt-0.5" />
            Hover a node to highlight its direct connections.
          </div>
        </div>
      </div>
    </div>
  );
}

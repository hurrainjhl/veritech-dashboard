import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import ForceGraph2D from 'react-force-graph-2d';
import type { ForceGraphMethods, LinkObject, NodeObject } from 'react-force-graph-2d';
import {
  Globe,
  Hash,
  Info,
  Mail,
  MapPin,
  Network,
  Smartphone,
  Users,
  Wifi,
} from 'lucide-react';
import { useForensics } from '../context/ForensicsContext';
import { useCases } from '../context/CaseContext';
import { FullscreenWrapper } from '../components/common/FullscreenWrapper';
import type { ExtractedEntity } from '../lib/forensics';

const TYPE_COLOR: Record<string, string> = {
  Email: '#38bdf8',
  'IP Address': '#22d3ee',
  'Phone Number': '#67e8f9',
  'Crypto Wallet': '#a3a3a3',
  Name: '#f5b041',
  URL: '#22d3ee',
  'Hash (MD5/SHA)': '#9ca3af',
  'Date/Time': '#a3a3a3',
  Location: '#67e8f9',
  root: '#f5b041',
};

interface FGNode {
  id: string;
  label: string;
  kind: 'root' | 'hub' | 'entity';
  entityType?: string;
  occurrences?: number;
  x?: number;
  y?: number;
  fx?: number;
  fy?: number;
}

interface FGLink {
  source: string | FGNode;
  target: string | FGNode;
  label: string;
}

interface GraphData {
  nodes: FGNode[];
  links: FGLink[];
}

function colorOf(node: FGNode) {
  return node.kind === 'root' ? TYPE_COLOR.root : TYPE_COLOR[node.entityType ?? ''] ?? '#9ca3af';
}

function buildGraphData(entities: ExtractedEntity[], caseLabel: string): GraphData {
  const grouped = new Map<string, ExtractedEntity[]>();
  const totals = new Map<string, number>();
  entities.forEach((entity) => {
    const group = grouped.get(entity.type) ?? [];
    totals.set(entity.type, (totals.get(entity.type) ?? 0) + 1);
    if (group.length < 12) group.push(entity);
    grouped.set(entity.type, group);
  });

  const types = [...grouped.keys()];
  const nodes: FGNode[] = [{
    id: '__root',
    label: caseLabel,
    kind: 'root',
    x: 0,
    y: -170,
    fx: 0,
    fy: -170,
  }];
  const links: FGLink[] = [];

  types.forEach((type, typeIndex) => {
    const x = (typeIndex - (types.length - 1) / 2) * 360;
    const hubId = `hub_${type}`;
    const members = grouped.get(type) ?? [];

    nodes.push({
      id: hubId,
      label: `${type} (${members.length}${(totals.get(type) ?? 0) > members.length ? ` of ${totals.get(type)}` : ''})`,
      kind: 'hub',
      entityType: type,
      x,
      y: 30,
      fx: x,
      fy: 30,
    });
    links.push({ source: '__root', target: hubId, label: 'contains category' });

    members.forEach((entity, index) => {
      const entityId = `ent_${entity.id}`;
      nodes.push({
        id: entityId,
        label: entity.value.length > 36 ? `${entity.value.slice(0, 33)}…` : entity.value,
        kind: 'entity',
        entityType: type,
        occurrences: entity.occurrences,
        x,
        y: 250 + index * 82,
        fx: x,
        fy: 250 + index * 82,
      });
      links.push({ source: hubId, target: entityId, label: 'classified as' });
    });
  });

  return { nodes, links };
}

function linkEndpointId(endpoint: FGLink['source']) {
  return typeof endpoint === 'string' ? endpoint : endpoint.id;
}

export function NetworkGraph() {
  const { id } = useParams<{ id: string }>();
  const { activeCase } = useCases();
  const { results } = useForensics();
  const caseId = id ?? activeCase?.id ?? 'offline-default';
  const result = results[caseId] ?? null;
  const [graphData, setGraphData] = useState<GraphData>({ nodes: [], links: [] });
  const [hoveredNode, setHoveredNode] = useState<FGNode | null>(null);
  const [highlightNodes, setHighlightNodes] = useState<Set<string>>(new Set());
  const fgRef = useRef<
    ForceGraphMethods<NodeObject<FGNode>, LinkObject<FGNode, FGLink>> | undefined
  >(undefined);

  useEffect(() => {
    if (!result) {
      setGraphData({ nodes: [], links: [] });
      return;
    }
    setGraphData(buildGraphData(result.entities, result.fileName || `Case ${caseId.slice(0, 8)}`));
  }, [result, caseId]);

  const handleNodeHover = useCallback((node: FGNode | null) => {
    setHoveredNode(node);
    if (!node) {
      setHighlightNodes(new Set());
      return;
    }
    const neighbours = new Set([node.id]);
    graphData.links.forEach((link) => {
      const source = linkEndpointId(link.source);
      const target = linkEndpointId(link.target);
      if (source === node.id) neighbours.add(target);
      if (target === node.id) neighbours.add(source);
    });
    setHighlightNodes(neighbours);
  }, [graphData.links]);

  const paintNode = useCallback((node: FGNode, ctx: CanvasRenderingContext2D) => {
    const x = node.x ?? 0;
    const y = node.y ?? 0;
    const color = colorOf(node);
    const radius = node.kind === 'root' ? 13 : node.kind === 'hub' ? 10 : 7;
    const dimmed = highlightNodes.size > 0 && !highlightNodes.has(node.id);

    ctx.save();
    ctx.globalAlpha = dimmed ? 0.18 : 1;
    ctx.shadowColor = color;
    ctx.shadowBlur = dimmed ? 0 : node.kind === 'entity' ? 9 : 15;
    ctx.beginPath();
    if (node.kind === 'hub') {
      ctx.moveTo(x, y - radius);
      ctx.lineTo(x + radius, y);
      ctx.lineTo(x, y + radius);
      ctx.lineTo(x - radius, y);
      ctx.closePath();
    } else {
      ctx.arc(x, y, radius, 0, Math.PI * 2);
    }
    ctx.fillStyle = node.kind === 'root' ? '#302412' : `${color}35`;
    ctx.strokeStyle = color;
    ctx.lineWidth = node.kind === 'entity' ? 1.5 : 2;
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.font = node.kind === 'root' ? '600 11px system-ui, sans-serif' : node.kind === 'hub' ? '600 10px system-ui, sans-serif' : '10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = dimmed ? '#475569' : node.kind === 'entity' ? '#e2e8f0' : color;
    ctx.fillText(node.label, x, y + radius + 5, node.kind === 'entity' ? 320 : 340);
    ctx.restore();
  }, [highlightNodes]);

  const paintLinkLabel = useCallback((link: FGLink, ctx: CanvasRenderingContext2D, globalScale: number) => {
    const source = typeof link.source === 'string' ? null : link.source;
    const target = typeof link.target === 'string' ? null : link.target;
    if (!source || !target) return;

    const sourceId = source.id;
    const targetId = target.id;
    const dimmed = highlightNodes.size > 0 && !highlightNodes.has(sourceId) && !highlightNodes.has(targetId);
    const x = ((source.x ?? 0) + (target.x ?? 0)) / 2;
    const y = ((source.y ?? 0) + (target.y ?? 0)) / 2;
    const fontSize = Math.max(8, 9 / globalScale);

    ctx.save();
    ctx.globalAlpha = dimmed ? 0.12 : 0.9;
    ctx.font = `${fontSize}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const width = ctx.measureText(link.label).width;
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(x - width / 2 - 4, y - fontSize / 2 - 2, width + 8, fontSize + 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(link.label, x, y);
    ctx.restore();
  }, [highlightNodes]);

  const graphPanel = (height: number) => (
    <div className="w-full overflow-hidden" style={{ height, background: '#080d15' }}>
      {graphData.nodes.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-4">
          <Network size={40} style={{ color: '#475569' }} />
          <p className="text-sm text-muted-foreground">No network data yet.</p>
          <Link to="/" className="text-sm font-semibold" style={{ color: 'var(--color-gold)' }}>
            Process evidence on the Dashboard →
          </Link>
        </div>
      ) : (
        <ForceGraph2D
          ref={fgRef}
          graphData={graphData}
          width={undefined}
          height={height}
          backgroundColor="#080d15"
          nodeCanvasObject={paintNode}
          nodeCanvasObjectMode={() => 'replace'}
          linkCanvasObject={paintLinkLabel}
          linkCanvasObjectMode={() => 'after'}
          nodeRelSize={1}
          linkColor={(link: FGLink) => {
            const dimmed = highlightNodes.size > 0 &&
              !highlightNodes.has(linkEndpointId(link.source)) &&
              !highlightNodes.has(linkEndpointId(link.target));
            return dimmed ? '#1e293b' : '#718096';
          }}
          linkWidth={(link: FGLink) => {
            const connected = highlightNodes.has(linkEndpointId(link.source)) ||
              highlightNodes.has(linkEndpointId(link.target));
            return connected ? 1.8 : 1.2;
          }}
          linkDirectionalArrowLength={5}
          linkDirectionalArrowRelPos={0.96}
          onNodeHover={handleNodeHover}
          cooldownTicks={0}
          enableNodeDrag={false}
          onEngineStop={() => fgRef.current?.zoomToFit(450, 72)}
        />
      )}
    </div>
  );

  const hoveredColor = hoveredNode ? TYPE_COLOR[hoveredNode.entityType ?? 'root'] ?? '#9ca3af' : '#9ca3af';
  const legends = useMemo(() => [
    { type: 'Email', icon: Mail, label: 'Email' },
    { type: 'IP Address', icon: Wifi, label: 'IP Address' },
    { type: 'Crypto Wallet', icon: Hash, label: 'Crypto Wallet' },
    { type: 'Name', icon: Users, label: 'Person / Name' },
    { type: 'URL', icon: Globe, label: 'URL' },
    { type: 'Phone Number', icon: Smartphone, label: 'Phone Number' },
    { type: 'Location', icon: MapPin, label: 'Location' },
  ], []);

  return (
    <div className="space-y-6 animate-fadein">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Network Graph</h1>
        <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
          <Wifi size={14} />
          Structured evidence flow · Case #{caseId.slice(0, 8)}
          {result && <span>· {result.entities.length} extracted entities</span>}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-4">
        <div className="lg:col-span-3">
          <FullscreenWrapper
            title="Network Graph"
            subtitle="Fixed source → entity category → extracted value hierarchy"
            normalHeight={580}
          >
            {({ isFullscreen }) => graphPanel(isFullscreen ? window.innerHeight - 56 : 580 - 48)}
          </FullscreenWrapper>
        </div>

        <div className="space-y-4">
          {hoveredNode && (
            <div className="rounded-xl border p-4" style={{ background: 'var(--color-surface)', borderColor: `${hoveredColor}70` }}>
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Hovered</p>
              <p className="break-all text-sm font-semibold text-foreground">{hoveredNode.label}</p>
              {hoveredNode.entityType && <span className="mt-1.5 inline-block rounded px-2 py-0.5 text-[10px] font-bold" style={{ background: `${hoveredColor}20`, color: hoveredColor }}>{hoveredNode.entityType}</span>}
              {hoveredNode.occurrences != null && <p className="mt-1 text-xs text-muted-foreground">×{hoveredNode.occurrences} occurrences</p>}
            </div>
          )}

          <div className="rounded-xl border p-4" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Node Types</p>
            <div className="space-y-2">
              {legends.map(({ type, icon: Icon, label }) => (
                <div key={type} className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full" style={{ background: TYPE_COLOR[type] ?? '#6b7280' }} />
                  <Icon size={11} style={{ color: TYPE_COLOR[type] ?? '#6b7280' }} />
                  <span className="text-xs text-foreground">{label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border p-3 text-xs text-slate-300" style={{ background: 'rgba(59,130,246,0.05)', borderColor: 'rgba(59,130,246,0.2)' }}>
            <Info size={13} className="mt-0.5 shrink-0" />
            <span>Edges describe case/category grouping only. The graph does not infer or claim communications or other relationships between entities.</span>
          </div>

          <button
            type="button"
            onClick={() => fgRef.current?.zoomToFit(450, 72)}
            className="w-full rounded-lg border px-3 py-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
            style={{ borderColor: 'var(--color-border)' }}
          >
            Recenter graph
          </button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Background,
  Controls,
  Edge,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  NodeProps,
  Position,
  ReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Building2,
  Clock3,
  Globe,
  Hash,
  Mail,
  MapPin,
  Network,
  Smartphone,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useForensics } from '../context/ForensicsContext';
import { useTheme } from '../context/ThemeContext';
import { useCases } from '../context/CaseContext';
import { FullscreenWrapper } from '../components/common/FullscreenWrapper';
import { api } from '../services/api';

type GraphNodeData = {
  label: string;
  group: string;
  isHub: boolean;
  isRoot: boolean;
  dimmed: boolean;
  focused: boolean;
};

type ForensicsNode = Node<GraphNodeData, 'forensics'>;

const GROUPS: Record<string, { accent: string; icon: LucideIcon; label: string }> = {
  case: { accent: '#f5b041', icon: Building2, label: 'Case Evidence' },
  email: { accent: '#38bdf8', icon: Mail, label: 'Email' },
  ip: { accent: '#22d3ee', icon: Globe, label: 'IP Address' },
  phone: { accent: '#67e8f9', icon: Smartphone, label: 'Phone Number' },
  wallet: { accent: '#a3a3a3', icon: Wallet, label: 'Crypto Wallet' },
  person: { accent: '#f5b041', icon: Users, label: 'Name / Person' },
  url: { accent: '#22d3ee', icon: Globe, label: 'URL' },
  hash: { accent: '#9ca3af', icon: Hash, label: 'File Hash' },
  datetime: { accent: '#a3a3a3', icon: Clock3, label: 'Date / Time' },
  location: { accent: '#67e8f9', icon: MapPin, label: 'GPS Location' },
  unknown: { accent: '#9ca3af', icon: Network, label: 'Other' },
};

function ForensicsNodeView({ data }: NodeProps<ForensicsNode>) {
  const group = GROUPS[data.group] ?? GROUPS.unknown;
  const Icon = group.icon;
  const isPrimary = data.isRoot || data.isHub;

  return (
    <div
      title={data.label}
      className="relative flex items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-all duration-150"
      style={{
        width: data.isRoot ? 210 : data.isHub ? 190 : 220,
        minHeight: 58,
        background: data.isRoot ? 'var(--color-gold-dim)' : 'var(--color-surface-2)',
        borderColor: data.focused ? group.accent : `${group.accent}88`,
        boxShadow: data.focused ? `0 0 24px ${group.accent}70` : `0 0 12px ${group.accent}22`,
        opacity: data.dimmed ? 0.18 : 1,
        transform: data.focused ? 'scale(1.04)' : undefined,
      }}
    >
      <Handle type="target" position={Position.Top} className="!invisible !h-1 !w-1" />
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        style={{ color: group.accent, background: `${group.accent}1c` }}
      >
        <Icon size={17} />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className="block text-[9px] font-semibold uppercase tracking-[0.12em]"
          style={{ color: group.accent }}
        >
          {isPrimary ? (data.isRoot ? 'Evidence source' : group.label) : group.label}
        </span>
        <span className="mt-0.5 block break-all text-[11px] leading-snug text-foreground">
          {data.label}
        </span>
      </span>
      <Handle type="source" position={Position.Bottom} className="!invisible !h-1 !w-1" />
    </div>
  );
}

const nodeTypes = { forensics: ForensicsNodeView };

type GraphPageResult = {
  graphNodes: { id: string; label: string; group: string }[];
  graphLinks: { source: string; target: string; label: string }[];
  entities: unknown[];
  riskLevel: 'Unknown';
};

function entityGroup(rawType: unknown): string {
  const type = String(rawType ?? '').toLowerCase();
  if (type.includes('email') || type.includes('mail')) return 'email';
  if (type.includes('ip')) return 'ip';
  if (type.includes('phone')) return 'phone';
  if (type.includes('wallet') || type.includes('crypto')) return 'wallet';
  if (type.includes('person') || type === 'name') return 'person';
  if (type.includes('url') || type.includes('domain')) return 'url';
  if (type.includes('hash')) return 'hash';
  if (type.includes('date') || type.includes('time')) return 'datetime';
  if (type.includes('location') || type.includes('gps') || type.includes('coordinate')) return 'location';
  return 'unknown';
}

function buildPersistedGraph(graph: Record<string, unknown>, entityResponse: Record<string, unknown>): GraphPageResult {
  const rawEntities = Array.isArray(entityResponse.entities) ? entityResponse.entities : [];
  const entities = rawEntities.filter((item): item is Record<string, unknown> =>
    typeof item === 'object' && item !== null && !Array.isArray(item)
  );
  const rawNodes = Array.isArray(graph.nodes) ? graph.nodes : [];
  const rawEdges = Array.isArray(graph.edges) ? graph.edges : [];
  const graphNodes = rawNodes.flatMap((raw, index) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return [];
    const node = raw as Record<string, unknown>;
    const data = typeof node.data === 'object' && node.data !== null
      ? node.data as Record<string, unknown>
      : {};
    const id = String(node.id ?? `persisted-node-${index}`);
    return [{
      id,
      label: String(data.label ?? node.label ?? id),
      group: entityGroup(data.entity_type ?? node.type),
    }];
  });
  const graphLinks = rawEdges.flatMap((raw) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return [];
    const edge = raw as Record<string, unknown>;
    if (!edge.source || !edge.target) return [];
    return [{
      source: String(edge.source),
      target: String(edge.target),
      label: String(edge.label ?? 'RELATED_TO'),
    }];
  });

  // If Neo4j has no relationship graph yet, visualize persisted entity records
  // using containment/type grouping only; this does not invent entity-to-entity links.
  if (graphNodes.length === 0 && entities.length > 0) {
    graphNodes.push({ id: 'node-case', label: 'Case Evidence', group: 'case' });
    const groups = new Map<string, Record<string, unknown>[]>();
    for (const entity of entities) {
      const group = entityGroup(entity.type);
      const members = groups.get(group) ?? [];
      members.push(entity);
      groups.set(group, members);
    }
    for (const [group, members] of groups) {
      const hubId = `hub-${group}`;
      graphNodes.push({ id: hubId, label: `${GROUPS[group]?.label ?? 'Other'} (${members.length})`, group });
      graphLinks.push({ source: 'node-case', target: hubId, label: 'contains' });
      members.forEach((entity, index) => {
        const id = String(entity.id ?? `entity-${group}-${index}`);
        graphNodes.push({
          id: `node-${id}`,
          label: String(entity.name ?? 'Unnamed entity'),
          group,
        });
        graphLinks.push({ source: hubId, target: `node-${id}`, label: 'classified as' });
      });
    }
  }

  return {
    graphNodes,
    graphLinks,
    entities: entities.length ? entities : graphNodes.filter((node) => !node.id.startsWith('hub-') && node.id !== 'node-case'),
    riskLevel: 'Unknown',
  };
}

function buildNodes(
  graphNodes: { id: string; label: string; group: string }[],
  graphLinks: { source: string; target: string; label: string }[],
  hoveredId: string | null,
): ForensicsNode[] {
  const hubs = graphNodes.filter((node) => node.id.startsWith('hub-'));
  const root = graphNodes.find((node) => node.id === 'node-case');
  const hubPositions = new Map<string, { x: number; y: number }>();
  const sourceLinks = new Map<string, string>();

  graphLinks.forEach((link) => sourceLinks.set(link.target, link.source));
  hubs.forEach((hub, index) => {
    hubPositions.set(hub.id, {
      x: (index - (hubs.length - 1) / 2) * 340,
      y: 210,
    });
  });

  const membersByHub = new Map<string, string[]>();
  graphNodes.forEach((node) => {
    if (node.id === root?.id || node.id.startsWith('hub-')) return;
    const hubId = sourceLinks.get(node.id);
    if (!hubId) return;
    const members = membersByHub.get(hubId) ?? [];
    members.push(node.id);
    membersByHub.set(hubId, members);
  });

  const visibleNeighbors = new Set<string>();
  if (hoveredId) {
    visibleNeighbors.add(hoveredId);
    graphLinks.forEach((link) => {
      if (link.source === hoveredId) visibleNeighbors.add(link.target);
      if (link.target === hoveredId) visibleNeighbors.add(link.source);
    });
  }

  const memberPositions = new Map<string, { x: number; y: number }>();
  membersByHub.forEach((members, hubId) => {
    const hubPosition = hubPositions.get(hubId);
    if (!hubPosition) return;
    members.forEach((id, index) => {
      memberPositions.set(id, {
        x: hubPosition.x + (index % 2 === 0 ? -116 : 116),
        y: 390 + Math.floor(index / 2) * 148,
      });
    });
  });

  return graphNodes.map((node, index) => {
    const isRoot = node.id === 'node-case';
    const isHub = node.id.startsWith('hub-');
    const fallbackPosition = hubs.length === 0 && !root
      ? {
          x: Math.round(360 + Math.max(220, graphNodes.length * 24) * Math.cos((2 * Math.PI * index) / Math.max(graphNodes.length, 1))),
          y: Math.round(260 + Math.max(180, graphNodes.length * 20) * Math.sin((2 * Math.PI * index) / Math.max(graphNodes.length, 1))),
        }
      : { x: 0, y: 390 };
    const position = isRoot
      ? { x: 0, y: -40 }
      : hubPositions.get(node.id) ?? memberPositions.get(node.id) ?? fallbackPosition;
    const focused = hoveredId === node.id || visibleNeighbors.has(node.id);

    return {
      id: node.id,
      type: 'forensics',
      position,
      draggable: false,
      data: {
        label: node.label,
        group: node.group,
        isHub,
        isRoot,
        focused,
        dimmed: Boolean(hoveredId && !focused),
      },
    };
  });
}

function buildEdges(
  graphLinks: { source: string; target: string; label: string }[],
  hoveredId: string | null,
): Edge[] {
  return graphLinks.map((link, index) => {
    const connected = hoveredId === link.source || hoveredId === link.target;
    const dimmed = Boolean(hoveredId && !connected);
    return {
      id: `edge-${index}`,
      source: link.source,
      target: link.target,
      label: link.label,
      type: 'default',
      animated: !dimmed && link.label === 'contains',
      style: {
        stroke: connected ? 'var(--color-gold)' : 'var(--color-border)',
        strokeWidth: connected ? 2.5 : 1.5,
        opacity: dimmed ? 0.08 : 0.72,
      },
      labelStyle: { fill: 'var(--color-muted-foreground)', fontSize: 9, fontWeight: 600 },
      labelBgStyle: { fill: 'var(--color-surface)', fillOpacity: 0.96 },
      labelBgPadding: [4, 2] as [number, number],
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: connected ? 'var(--color-gold)' : 'var(--color-border)',
        width: 15,
        height: 15,
      },
    };
  });
}

const LEGEND = Object.entries(GROUPS).filter(([group]) => group !== 'case' && group !== 'unknown');

export function KnowledgeGraph() {
  const { id } = useParams<{ id: string }>();
  const { activeCase } = useCases();
  const { theme } = useTheme();
  const { results } = useForensics();
  const caseId = id ?? activeCase?.id ?? 'offline-default';
  const localResult = results[caseId] ?? null;
  const [result, setResult] = useState<GraphPageResult | null>(null);
  const [dataSource, setDataSource] = useState<'backend' | 'local-fallback' | 'unavailable' | 'none'>('none');
  const [loading, setLoading] = useState(Boolean(id || activeCase?.id));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);
  const [fitKey, setFitKey] = useState(0);

  useEffect(() => {
    let active = true;
    if (!id && !activeCase?.id) {
      setResult(null);
      setDataSource('none');
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    setLoadError(null);
    setSelectedNode(null);
    setHoveredNode(null);
    Promise.allSettled([
      api.getGraph<Record<string, unknown>>(caseId),
      api.getEntities<Record<string, unknown>>(caseId),
    ]).then(([graphResult, entitiesResult]) => {
      if (!active) return;
      if (graphResult.status === 'rejected' && entitiesResult.status === 'rejected') {
        throw graphResult.reason;
      }
      const graph = graphResult.status === 'fulfilled' ? graphResult.value : {};
      const entityResponse = entitiesResult.status === 'fulfilled' ? entitiesResult.value : {};
      const persisted = buildPersistedGraph(graph, entityResponse);
      setResult(persisted);
      setDataSource('backend');
      if (graphResult.status === 'rejected' || entitiesResult.status === 'rejected') {
        setLoadError('One backend graph source was unavailable; the visualization uses the successfully loaded persisted records only.');
      } else if (persisted.graphNodes.length === 0) {
        setLoadError('No persisted graph entities are available for this case yet.');
      }
    }).catch((error: unknown) => {
      if (!active) return;
      if (localResult) {
        setResult({
          graphNodes: localResult.graphNodes,
          graphLinks: localResult.graphLinks,
          entities: localResult.entities,
          riskLevel: 'Unknown',
        });
        setDataSource('local-fallback');
      } else {
        setResult(null);
        setDataSource('unavailable');
      }
      setLoadError(error instanceof Error ? error.message : 'Unable to load the persisted case graph.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [caseId, id, activeCase?.id, localResult]);

  const nodes = useMemo(
    () => result ? buildNodes(result.graphNodes, result.graphLinks, hoveredNode) : [],
    [result, hoveredNode],
  );
  const edges = useMemo(
    () => result ? buildEdges(result.graphLinks, hoveredNode) : [],
    [result, hoveredNode],
  );

  const graphContent = (isFullscreen: boolean) => (
    <div className="h-full w-full" style={{ background: 'var(--color-background)' }}>
      {loading ? (
        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Loading persisted case graph…</div>
      ) : nodes.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-4">
          <Network size={40} style={{ color: 'var(--color-muted-foreground)' }} />
          <p className="text-sm text-muted-foreground">No graph data yet.</p>
          <Link to="/" className="text-sm font-semibold" style={{ color: 'var(--color-gold)' }}>
            Process evidence on the Dashboard →
          </Link>
        </div>
      ) : (
        <ReactFlow
          key={fitKey}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: isFullscreen ? 0.15 : 0.2, maxZoom: 1.1 }}
          colorMode={theme === "light" ? "light" : "dark"}
          style={{ background: 'var(--color-background)', width: '100%', height: '100%' }}
          nodesConnectable={false}
          nodesDraggable={false}
          onNodeMouseEnter={(_event, node) => setHoveredNode(node.id)}
          onNodeMouseLeave={() => setHoveredNode(null)}
          onNodeClick={(_event, node) => setSelectedNode((current) => current?.id === node.id ? null : node)}
        >
          <Background color="var(--color-border)" gap={28} size={1} />
          <Controls style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }} />
          <MiniMap
            nodeColor={(node) => GROUPS[(node.data as GraphNodeData).group]?.accent ?? '#64748b'}
            style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}
          />
        </ReactFlow>
      )}
    </div>
  );

  const selectedData = selectedNode?.data as GraphNodeData | undefined;
  const selectedGroup = GROUPS[selectedData?.group ?? 'unknown'] ?? GROUPS.unknown;

  return (
    <div className="space-y-6 animate-fadein">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Knowledge Graph</h1>
          <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
            <Network size={14} />
            Evidence entity map · Case #{caseId.slice(0, 8)}
            {result && <span>· {nodes.length} nodes · {edges.length} edges · {dataSource === 'backend' ? 'Backend-persisted' : 'Browser-local fallback'}</span>}
          </p>
        </div>
        {result && (
          <button
            type="button"
            onClick={() => { setHoveredNode(null); setSelectedNode(null); setFitKey((key) => key + 1); }}
            className="rounded-lg border px-3 py-1.5 text-xs transition-opacity hover:opacity-70"
            style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-foreground)' }}
          >
            Recenter graph
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-4">
        <div className="lg:col-span-3">
          <FullscreenWrapper
            title="Knowledge Graph"
            subtitle={result ? `${nodes.length} nodes · ${edges.length} evidence groupings` : 'No data'}
            normalHeight={620}
          >
            {({ isFullscreen }) => graphContent(isFullscreen)}
          </FullscreenWrapper>
        </div>

        <div className="space-y-4">
          {selectedData && (
            <div className="rounded-xl border p-4" style={{ background: 'var(--color-surface)', borderColor: `${selectedGroup.accent}70` }}>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Selected Node</span>
                <button type="button" onClick={() => setSelectedNode(null)} className="text-xs text-muted-foreground hover:text-foreground">×</button>
              </div>
              <p className="break-all text-sm font-semibold text-foreground">{selectedData.label}</p>
              <span className="mt-2 inline-block rounded px-2 py-0.5 text-[10px] font-bold" style={{ background: `${selectedGroup.accent}20`, color: selectedGroup.accent }}>
                {selectedGroup.label}
              </span>
            </div>
          )}

          {loadError && (
            <div className="rounded-xl border p-3 text-xs text-muted-foreground" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }} role="status">
              {loadError}{dataSource === 'local-fallback' ? ' Displaying unverified browser-local analysis.' : ''}
            </div>
          )}

          {result && (
            <div className="space-y-2 rounded-xl border p-4" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Graph Stats</p>
              {[
                { label: 'Nodes', value: nodes.length },
                { label: 'Edges', value: edges.length },
                { label: 'Entities', value: result.entities.length },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="font-semibold text-foreground">{value}</span>
                </div>
              ))}
              <div className="flex justify-between border-t pt-2 text-sm" style={{ borderColor: 'var(--color-border)' }}>
                <span className="text-muted-foreground">Risk</span>
                <span className="text-xs font-semibold text-muted-foreground">Not provided by graph API</span>
              </div>
            </div>
          )}

          <div className="rounded-xl border p-4" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Entity Types</p>
            <div className="space-y-2">
              {LEGEND.map(([group, item]) => {
                const Icon = item.icon;
                return (
                  <div key={group} className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ color: item.accent, background: `${item.accent}1c` }}>
                      <Icon size={13} />
                    </span>
                    <span className="text-xs text-foreground">{item.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border p-3 text-xs text-muted-foreground" style={{ background: 'rgba(59,130,246,0.05)', borderColor: 'rgba(59,130,246,0.2)' }}>
            Hover a node to highlight its direct connections. Edges show evidence grouping, not a verified real-world relationship.
          </div>
        </div>
      </div>
    </div>
  );
}

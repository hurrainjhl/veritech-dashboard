import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  useNodesState,
  useEdgesState,
  useReactFlow,
  MarkerType,
  type Node,
  type Edge,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useTheme } from '../../context/ThemeContext';
import {
  User,
  Smartphone,
  DollarSign,
  MapPin,
  Maximize,
  Minimize2,
  ZoomIn,
  ZoomOut,
  Move,
  GitFork,
  Compass,
  Network,
} from 'lucide-react';

// ─── Custom Node Components ───────────────────────────────────────────────────

type CustomNodeData = {
  label: string;
  entity_type?: string;
  properties?: Record<string, unknown>;
};

function PersonNode({ data, selected }: NodeProps<Node<CustomNodeData>>) {
  return (
    <div className="flex flex-col items-center group">
      <Handle type="target" position={Position.Top} className="!w-2 !h-2" style={{ background: 'var(--color-info)' }} />
      <div
        className={`w-14 h-14 rounded-full flex items-center justify-center border-2 transition-all ${
          selected ? 'ring-2 ring-gold scale-105' : ''
        }`}
        style={{
          backgroundColor: 'var(--color-surface-2)',
          borderColor: 'var(--color-info)',
          boxShadow: 'none',
        }}
      >
        <User size={22} style={{ color: 'var(--color-info)' }} />
      </div>
      <span className="mt-1.5 px-2 py-0.5 rounded bg-surface border border-default text-[11px] font-medium text-foreground max-w-[140px] truncate">
        {data.label}
      </span>
      <Handle type="source" position={Position.Bottom} className="!w-2 !h-2" style={{ background: 'var(--color-info)' }} />
    </div>
  );
}

function DeviceNode({ data, selected }: NodeProps<Node<CustomNodeData>>) {
  return (
    <div className="flex flex-col items-center group">
      <Handle type="target" position={Position.Top} className="!w-2 !h-2" style={{ background: 'var(--color-muted-foreground)' }} />
      <div
        className={`w-14 h-14 rounded-lg flex items-center justify-center border-2 transition-all ${
          selected ? 'ring-2 ring-gold scale-105' : ''
        }`}
        style={{
          backgroundColor: 'var(--color-surface-2)',
          borderColor: 'var(--color-muted-foreground)',
          boxShadow: 'none',
        }}
      >
        <Smartphone size={22} style={{ color: 'var(--color-muted-foreground)' }} />
      </div>
      <span className="mt-1.5 px-2 py-0.5 rounded bg-surface border border-default text-[11px] font-medium text-foreground max-w-[140px] truncate">
        {data.label}
      </span>
      <Handle type="source" position={Position.Bottom} className="!w-2 !h-2" style={{ background: 'var(--color-muted-foreground)' }} />
    </div>
  );
}

function TransactionNode({ data, selected }: NodeProps<Node<CustomNodeData>>) {
  return (
    <div className="flex flex-col items-center group">
      <Handle type="target" position={Position.Top} className="!w-2 !h-2" style={{ background: 'var(--color-warning)' }} />
      <div
        className={`relative w-16 h-14 flex items-center justify-center transition-all ${
          selected ? 'scale-110' : ''
        }`}
      >
        {/* Orange Hexagon */}
        <svg viewBox="0 0 100 88" className="h-full w-full">
          <polygon
            points="25,3 75,3 97,44 75,85 25,85 3,44"
            fill="var(--color-surface-2)"
            stroke={selected ? 'var(--color-gold)' : 'var(--color-warning)'}
            strokeWidth="4"
          />
        </svg>
        <DollarSign size={20} className="absolute" style={{ color: 'var(--color-warning)' }} />
      </div>
      <span className="mt-1 px-2 py-0.5 rounded bg-surface border border-default text-[11px] font-medium text-foreground max-w-[140px] truncate">
        {data.label}
      </span>
      <Handle type="source" position={Position.Bottom} className="!w-2 !h-2" style={{ background: 'var(--color-warning)' }} />
    </div>
  );
}

function LocationNode({ data, selected }: NodeProps<Node<CustomNodeData>>) {
  return (
    <div className="flex flex-col items-center group">
      <Handle type="target" position={Position.Top} className="!w-2 !h-2" style={{ background: 'var(--color-success)' }} />
      <div
        className={`w-13 h-13 rounded-full rounded-bl-none -rotate-45 flex items-center justify-center border-2 transition-all ${
          selected ? 'ring-2 ring-gold scale-105' : ''
        }`}
        style={{
          width: 50,
          height: 50,
          backgroundColor: 'var(--color-surface-2)',
          borderColor: 'var(--color-success)',
          boxShadow: 'none',
        }}
      >
        <MapPin size={20} className="rotate-45" style={{ color: 'var(--color-success)' }} />
      </div>
      <span className="mt-2 px-2 py-0.5 rounded bg-surface border border-default text-[11px] font-medium text-foreground max-w-[140px] truncate">
        {data.label}
      </span>
      <Handle type="source" position={Position.Bottom} className="!w-2 !h-2" style={{ background: 'var(--color-success)' }} />
    </div>
  );
}

const NODE_TYPES = {
  person: PersonNode,
  device: DeviceNode,
  transaction: TransactionNode,
  location: LocationNode,
};

export function mapEntityToNodeType(rawType?: string, label?: string): 'person' | 'device' | 'transaction' | 'location' {
  const combined = `${rawType || ''} ${label || ''}`.toLowerCase();
  if (combined.includes('location') || combined.includes('gps') || combined.includes('warehouse') || combined.includes('pier') || combined.includes('address')) {
    return 'location';
  }
  if (combined.includes('transaction') || combined.includes('wallet') || combined.includes('btc') || combined.includes('account') || combined.includes('bank') || combined.includes('crypto') || combined.includes('payment')) {
    return 'transaction';
  }
  if (combined.includes('device') || combined.includes('iphone') || combined.includes('laptop') || combined.includes('galaxy') || combined.includes('ip')) {
    return 'device';
  }
  return 'person';
}

// ─── Force-Directed Layout Helper ─────────────────────────────────────────────

function runForceDirectedLayout(nodes: Node[], edges: Edge[]): Node[] {
  if (nodes.length === 0) return nodes;
  const positions = nodes.map((n, idx) => ({
    id: n.id,
    x: n.position?.x ?? 350 + 180 * Math.cos((2 * Math.PI * idx) / nodes.length),
    y: n.position?.y ?? 240 + 180 * Math.sin((2 * Math.PI * idx) / nodes.length),
    vx: 0,
    vy: 0,
  }));

  const posMap = new Map(positions.map((p) => [p.id, p]));
  const iterations = 90;
  const repulsion = 28000;
  const springLength = 190;
  const springK = 0.04;
  const centerX = 380;
  const centerY = 240;

  for (let iter = 0; iter < iterations; iter++) {
    // Repulsion between all pairs
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        const a = positions[i];
        const b = positions[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const distSq = Math.max(dx * dx + dy * dy, 400);
        const dist = Math.sqrt(distSq);
        const force = repulsion / distSq;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }

    // Spring attraction along edges
    for (const edge of edges) {
      const s = posMap.get(edge.source);
      const t = posMap.get(edge.target);
      if (!s || !t) continue;
      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const dist = Math.max(Math.sqrt(dx * dx + dy * dy), 1);
      const force = springK * (dist - springLength);
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      s.vx += fx;
      s.vy += fy;
      t.vx -= fx;
      t.vy -= fy;
    }

    // Gravity toward center & apply velocity
    for (const p of positions) {
      p.vx += (centerX - p.x) * 0.015;
      p.vy += (centerY - p.y) * 0.015;
      p.vx *= 0.82;
      p.vy *= 0.82;
      p.x += p.vx;
      p.y += p.vy;
    }
  }

  return nodes.map((n) => {
    const p = posMap.get(n.id)!;
    return {
      ...n,
      position: { x: Math.round(p.x), y: Math.round(p.y) },
    };
  });
}

function runRadialLayout(nodes: Node[]): Node[] {
  const total = Math.max(nodes.length, 1);
  const radius = Math.max(170, total * 30);
  return nodes.map((n, idx) => {
    const angle = (2 * Math.PI * idx) / total;
    return {
      ...n,
      position: {
        x: Math.round(380 + radius * Math.cos(angle)),
        y: Math.round(240 + radius * Math.sin(angle)),
      },
    };
  });
}

// ─── Graph Inner Component (needs useReactFlow inside ReactFlowProvider) ──────

interface CaseKnowledgeGraphProps {
  initialNodes: Node<CustomNodeData>[];
  initialEdges: Edge[];
  loading?: boolean;
}

function CaseKnowledgeGraphInner({ initialNodes, initialEdges, loading }: CaseKnowledgeGraphProps) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const { theme } = useTheme();
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<CustomNodeData>>(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialEdges);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [panEnabled, setPanEnabled] = useState(true);
  const [layoutMode, setLayoutMode] = useState<'force' | 'radial'>('force');

  useEffect(() => {
    const laidOut = layoutMode === 'force'
      ? runForceDirectedLayout(initialNodes, initialEdges)
      : runRadialLayout(initialNodes);
    setNodes(laidOut as Node<CustomNodeData>[]);
    setEdges(
      initialEdges.map((e) => ({
        ...e,
        style: { stroke: 'var(--color-border)', strokeWidth: 1.8 },
        labelStyle: { fill: 'var(--color-muted-foreground)', fontSize: 10, fontWeight: 600 },
        labelBgStyle: { fill: 'var(--color-surface)', fillOpacity: 0.96 },
        markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--color-gold)' },
      }))
    );
  }, [initialNodes, initialEdges, layoutMode, setNodes, setEdges]);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  const handleApplyForceLayout = useCallback(() => {
    setLayoutMode('force');
    setNodes((prev) => runForceDirectedLayout(prev, edges) as Node<CustomNodeData>[]);
    setTimeout(() => fitView({ padding: 0.2, duration: 300 }), 50);
  }, [edges, fitView, setNodes]);

  const handleApplyRadialLayout = useCallback(() => {
    setLayoutMode('radial');
    setNodes((prev) => runRadialLayout(prev) as Node<CustomNodeData>[]);
    setTimeout(() => fitView({ padding: 0.2, duration: 300 }), 50);
  }, [fitView, setNodes]);

  const legendItems = useMemo(
    () => [
      { label: 'Person', color: 'var(--color-info)', Icon: User },
      { label: 'Device', color: 'var(--color-muted-foreground)', Icon: Smartphone },
      { label: 'Transaction', color: 'var(--color-warning)', Icon: DollarSign },
      { label: 'Location', color: 'var(--color-success)', Icon: MapPin },
    ],
    []
  );

  const wrapperClass = isFullscreen
    ? 'fixed inset-0 z-50 flex flex-col bg-surface'
    : 'relative flex flex-col rounded-lg border border-default bg-surface shadow-sm overflow-hidden h-[560px]';

  return (
    <section className={wrapperClass}>
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-default bg-surface-2">
        <div className="flex items-center gap-2.5">
          <Network size={17} style={{ color: 'var(--color-gold)' }} />
          <div>
            <h2 className="text-sm font-semibold text-foreground">Case knowledge graph</h2>
            <p className="text-[11px] text-muted-foreground">
              {nodes.length} entities · {edges.length} relationships
            </p>
          </div>
        </div>

        {/* Graph Controls: Zoom, Pan, Layout, Full Screen */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => zoomIn({ duration: 200 })}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border border-default bg-surface text-foreground hover:border-gold cursor-pointer"
            aria-label="Zoom in" title="Zoom in"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            onClick={() => zoomOut({ duration: 200 })}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border border-default bg-surface text-foreground hover:border-gold cursor-pointer"
            aria-label="Zoom out" title="Zoom out"
          >
            <ZoomOut size={13} />
          </button>
          <button
            type="button"
            onClick={() => setPanEnabled((p) => !p)}
            className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs transition cursor-pointer"
            style={panEnabled ? { borderColor: 'var(--color-gold)', background: 'var(--color-gold-dim)', color: 'var(--color-gold)' } : { borderColor: 'var(--color-border)', background: 'var(--color-surface)', color: 'var(--color-muted-foreground)' }}
            aria-pressed={panEnabled}
            title="Toggle Pan Mode"
          >
            <Move size={13} />
            <span>Pan</span>
          </button>
          <button
            type="button"
            onClick={handleApplyForceLayout}
            className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs transition cursor-pointer"
            style={layoutMode === 'force' ? { borderColor: 'var(--color-gold)', background: 'var(--color-gold-dim)', color: 'var(--color-gold)' } : { borderColor: 'var(--color-border)', background: 'var(--color-surface)', color: 'var(--color-foreground)' }}
            aria-pressed={layoutMode === 'force'}
            title="Force-Directed Layout"
          >
            <GitFork size={13} />
            <span>Force-Directed</span>
          </button>
          <button
            type="button"
            onClick={handleApplyRadialLayout}
            className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs transition cursor-pointer"
            style={layoutMode === 'radial' ? { borderColor: 'var(--color-gold)', background: 'var(--color-gold-dim)', color: 'var(--color-gold)' } : { borderColor: 'var(--color-border)', background: 'var(--color-surface)', color: 'var(--color-foreground)' }}
            aria-pressed={layoutMode === 'radial'}
            title="Radial Layout"
          >
            <Compass size={13} />
            <span>Radial</span>
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition cursor-pointer hover:bg-surface-2"
            style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)', color: 'var(--color-gold)' }}
            title={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize size={14} />}
            <span>{isFullscreen ? 'Exit' : 'Full Screen'}</span>
          </button>
        </div>
      </div>

      {/* Canvas */}
      <div className="relative flex-1 min-h-0 bg-background">
        {loading ? (
          <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
            Loading saved graph records…
          </div>
        ) : nodes.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
            No extracted entities are available for this case yet.
          </div>
        ) : (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            panOnDrag={panEnabled}
            zoomOnScroll
            fitView
            fitViewOptions={{ padding: 0.22 }}
            colorMode={theme === "light" ? "light" : "dark"}
            style={{ background: 'var(--color-background)' }}
          >
            <Background color="var(--color-border)" gap={22} size={1} />
            <Controls style={{ background: "var(--color-surface)", border: "1px solid var(--color-border)", color: "var(--color-foreground)" }} />
            <MiniMap
              className="!bg-surface !border-default"
              nodeColor={(n) => {
                if (n.type === 'person') return 'var(--color-info)';
                if (n.type === 'device') return 'var(--color-muted-foreground)';
                if (n.type === 'transaction') return 'var(--color-warning)';
                if (n.type === 'location') return 'var(--color-success)';
                return 'var(--color-gold)';
              }}
            />
          </ReactFlow>
        )}

        {/* Legend overlay */}
        <div className="absolute bottom-3 left-14 z-10 flex flex-wrap items-center gap-3 px-3 py-1.5 rounded-lg bg-surface border border-default text-[11px]">
          {legendItems.map(({ label, color, Icon }) => (
            <span key={label} className="flex items-center gap-1.5 text-muted-foreground">
              <Icon size={12} style={{ color }} />
              {label}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

export function CaseKnowledgeGraph(props: CaseKnowledgeGraphProps) {
  return (
    <ReactFlowProvider>
      <CaseKnowledgeGraphInner {...props} />
    </ReactFlowProvider>
  );
}

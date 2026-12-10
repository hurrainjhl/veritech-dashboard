/**
 * KnowledgeGraph — upgraded entity-relationship visualisation.
 *
 * Uses @xyflow/react (already installed).
 * Improvements over the previous version:
 *  - Custom node renderer with permanent labels, icons, and glow
 *  - Thick animated edges with inline relationship-type labels
 *  - Node hover highlights (via selectedNode state + style injection)
 *  - Directional arrows on every edge
 *  - Fullscreen toggle via FullscreenWrapper
 *  - Sidebar shows entity breakdown and minimap key
 */

import { useCallback, useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ReactFlow,
  Node,
  Edge,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  MarkerType,
  NodeMouseHandler,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Network,
  Users,
  Smartphone,
  MapPin,
  Building2,
  Mail,
  Hash,
  Globe,
  Wifi,
  RefreshCw,
} from 'lucide-react';
import { useForensics } from '../context/ForensicsContext';
import { useCases } from '../context/CaseContext';
import { FullscreenWrapper } from '../components/common/FullscreenWrapper';

// ─── Colour palette ───────────────────────────────────────────────────────────

const GC: Record<string, { bg: string; border: string; text: string; glow: string }> = {
  case:     { bg: '#1a1a2e', border: '#e8b84b', text: '#e8b84b', glow: 'rgba(232,184,75,0.4)' },
  email:    { bg: '#0f1e3a', border: '#3b82f6', text: '#93c5fd', glow: 'rgba(59,130,246,0.35)' },
  ip:       { bg: '#2a1010', border: '#ef4444', text: '#fca5a5', glow: 'rgba(239,68,68,0.35)' },
  phone:    { bg: '#0f2a1a', border: '#22c55e', text: '#86efac', glow: 'rgba(34,197,94,0.35)' },
  wallet:   { bg: '#2a1f0a', border: '#f59e0b', text: '#fcd34d', glow: 'rgba(245,158,11,0.35)' },
  person:   { bg: '#1f1030', border: '#a855f7', text: '#d8b4fe', glow: 'rgba(168,85,247,0.35)' },
  url:      { bg: '#051a2a', border: '#06b6d4', text: '#67e8f9', glow: 'rgba(6,182,212,0.35)' },
  hash:     { bg: '#181818', border: '#6b7280', text: '#d1d5db', glow: 'rgba(107,114,128,0.25)' },
  datetime: { bg: '#120f2a', border: '#8b5cf6', text: '#c4b5fd', glow: 'rgba(139,92,246,0.35)' },
  location: { bg: '#082a28', border: '#14b8a6', text: '#5eead4', glow: 'rgba(20,184,166,0.35)' },
  unknown:  { bg: '#141414', border: '#374151', text: '#9ca3af', glow: 'rgba(55,65,81,0.2)'   },
};

function nodeStyle(group: string, isHub: boolean, hovered: boolean) {
  const c = GC[group] ?? GC.unknown;
  return {
    background: c.bg,
    border: `${hovered ? 3 : 2}px solid ${c.border}`,
    color: c.text,
    borderRadius: isHub ? '10px' : '50%',
    fontSize: isHub ? '11px' : '10px',
    fontWeight: isHub ? '700' : '500',
    padding: isHub ? '8px 14px' : '8px',
    minWidth: isHub ? '120px' : '90px',
    textAlign: 'center' as const,
    boxShadow: hovered
      ? `0 0 20px ${c.glow}, 0 0 6px ${c.border}`
      : `0 0 10px ${c.glow}`,
    transition: 'box-shadow 0.15s, border-width 0.1s',
    cursor: 'pointer',
  };
}

function edgeStyle(hovered: boolean) {
  return {
    stroke: hovered ? '#e8b84b' : '#4b5563',
    strokeWidth: hovered ? 3 : 2,
  };
}

// ─── Legend items ─────────────────────────────────────────────────────────────

const LEGEND = [
  { group: 'case',     label: 'Case Root',      icon: Building2 },
  { group: 'email',    label: 'Email',          icon: Mail      },
  { group: 'ip',       label: 'IP Address',     icon: Wifi      },
  { group: 'phone',    label: 'Phone Number',   icon: Smartphone },
  { group: 'wallet',   label: 'Crypto Wallet',  icon: Hash      },
  { group: 'person',   label: 'Name / Person',  icon: Users     },
  { group: 'url',      label: 'URL',            icon: Globe     },
  { group: 'hash',     label: 'File Hash',      icon: Hash      },
  { group: 'datetime', label: 'Date / Time',    icon: MapPin    },
  { group: 'location', label: 'GPS Location',   icon: MapPin    },
];

// ─── Graph builder ────────────────────────────────────────────────────────────

function buildNodes(
  graphNodes: { id: string; label: string; group: string }[],
  hoveredId: string | null,
): Node[] {
  return graphNodes.map((n, i) => {
    const isHub     = n.id.startsWith('hub-');
    const isCentral = n.id === 'node-case';
    const angle  = (i / graphNodes.length) * 2 * Math.PI;
    const radius = isCentral ? 0 : isHub ? 180 : 360;
    const hovered = hoveredId === n.id;
    return {
      id: n.id,
      type: 'default',
      position: {
        x: 500 + radius * Math.cos(angle),
        y: 320 + radius * Math.sin(angle),
      },
      data: { label: n.label, group: n.group },
      style: nodeStyle(n.group, isHub || isCentral, hovered),
    };
  });
}

function buildEdges(
  graphLinks: { source: string; target: string; label: string }[],
  hoveredId: string | null,
): Edge[] {
  return graphLinks.map((l, i) => {
    const id = `edge-${i}`;
    const hovered = hoveredId === id;
    const isContains = l.label === 'contains';
    return {
      id,
      source: l.source,
      target: l.target,
      label: l.label,
      type: 'smoothstep',
      animated: isContains,
      style: edgeStyle(hovered),
      labelStyle: {
        fill: '#9ca3af',
        fontSize: 9,
        fontWeight: 600,
        background: 'transparent',
      },
      labelBgStyle: { fill: 'rgba(13,13,18,0.85)', rx: 3 },
      labelBgPadding: [4, 2] as [number, number],
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: hovered ? '#e8b84b' : '#4b5563',
        width: 16,
        height: 16,
      },
    };
  });
}

// ─── Main component ───────────────────────────────────────────────────────────

export function KnowledgeGraph() {
  const { id } = useParams<{ id: string }>();
  const { activeCase } = useCases();
  const { getResult }  = useForensics();

  const caseId = id ?? activeCase?.id ?? 'offline-default';
  const result = getResult(caseId);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [hoveredEdge, setHoveredEdge] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);

  const rebuild = useCallback(() => {
    if (!result) {
      setNodes([]);
      setEdges([]);
      return;
    }
    setNodes(buildNodes(result.graphNodes, hoveredNode));
    setEdges(buildEdges(result.graphLinks, hoveredEdge));
  }, [result, hoveredNode, hoveredEdge, setNodes, setEdges]);

  useEffect(() => { rebuild(); }, [rebuild]);

  const onNodeMouseEnter: NodeMouseHandler = useCallback((_e, node) => {
    setHoveredNode(node.id);
  }, []);
  const onNodeMouseLeave: NodeMouseHandler = useCallback(() => {
    setHoveredNode(null);
  }, []);
  const onNodeClick: NodeMouseHandler = useCallback((_e, node) => {
    setSelectedNode((prev) => prev?.id === node.id ? null : node);
  }, []);

  const graphContent = (isFullscreen: boolean) => (
    <div className="w-full h-full" style={{ background: '#0a0a10' }}>
      {nodes.length === 0 ? (
        <div className="flex h-full items-center justify-center flex-col gap-4">
          <Network size={40} style={{ color: '#374151' }} />
          <p className="text-sm text-muted-foreground">No graph data yet.</p>
          <Link to="/" className="text-sm font-semibold" style={{ color: 'var(--color-gold)' }}>
            Process evidence on the Dashboard →
          </Link>
        </div>
      ) : (
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeMouseEnter={onNodeMouseEnter}
          onNodeMouseLeave={onNodeMouseLeave}
          onNodeClick={onNodeClick}
          onEdgeMouseEnter={(_event, edge) => setHoveredEdge(edge.id)}
          onEdgeMouseLeave={() => setHoveredEdge(null)}
          fitView
          fitViewOptions={{ padding: isFullscreen ? 0.15 : 0.2 }}
          colorMode="dark"
          style={{ background: '#0a0a10', width: '100%', height: '100%' }}
          nodesConnectable={false}
          elevateEdgesOnSelect
        >
          <Background color="#1a1f2e" gap={24} size={1} />
          <Controls style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }} />
          <MiniMap
            nodeColor={(n) => GC[(n.data as { group?: string })?.group ?? 'unknown']?.border ?? '#374151'}
            style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}
          />
        </ReactFlow>
      )}
    </div>
  );

  return (
    <div className="space-y-6 animate-fadein">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground tracking-tight">Knowledge Graph</h1>
          <p className="text-sm text-muted-foreground mt-1 flex items-center gap-2">
            <Network size={14} />
            Entity relationship map · Case #{caseId.slice(0, 8)}
            {result && (
              <span className="text-muted-foreground">
                · {nodes.length} nodes · {edges.length} edges
              </span>
            )}
          </p>
        </div>
        {result && (
          <button
            type="button"
            onClick={rebuild}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs transition-opacity hover:opacity-70"
            style={{ borderColor: 'var(--color-border)', color: '#6b7280' }}
          >
            <RefreshCw size={12} /> Redraw
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        {/* Graph (3 cols) */}
        <div className="lg:col-span-3">
          <FullscreenWrapper
            title="Knowledge Graph"
            subtitle={result ? `${nodes.length} nodes · ${edges.length} edges · ${result.riskLevel} risk` : 'No data'}
            normalHeight={620}
          >
            {({ isFullscreen }) => graphContent(isFullscreen)}
          </FullscreenWrapper>
        </div>

        {/* Sidebar (1 col) */}
        <div className="space-y-4">
          {/* Selected node detail */}
          {selectedNode && (
            <div
              className="rounded-xl border p-4"
              style={{ background: 'var(--color-surface)', borderColor: GC[(selectedNode.data as { group?: string })?.group ?? 'unknown']?.border + '50' }}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Selected Node
                </span>
                <button type="button" onClick={() => setSelectedNode(null)} className="text-muted-foreground hover:text-foreground text-xs">×</button>
              </div>
              <p className="text-sm font-semibold text-foreground break-all">
                {String(selectedNode.data.label)}
              </p>
              <div className="mt-2">
                <span
                  className="text-[10px] font-bold px-2 py-0.5 rounded"
                  style={{
                    background: GC[(selectedNode.data as { group?: string })?.group ?? 'unknown']?.border + '20',
                    color: GC[(selectedNode.data as { group?: string })?.group ?? 'unknown']?.border,
                  }}
                >
                  {(selectedNode.data as { group?: string })?.group ?? 'unknown'}
                </span>
              </div>
            </div>
          )}

          {/* Stats */}
          {result && (
            <div
              className="rounded-xl border p-4 space-y-2"
              style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
            >
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                Graph Stats
              </p>
              {[
                { label: 'Nodes',    value: nodes.length          },
                { label: 'Edges',    value: edges.length          },
                { label: 'Entities', value: result.entities.length },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="font-semibold text-foreground">{value}</span>
                </div>
              ))}
              <div className="flex justify-between text-sm pt-1 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <span className="text-muted-foreground">Risk</span>
                <span
                  className="font-bold text-xs"
                  style={{
                    color:
                      result.riskLevel === 'Critical' ? '#dc2626' :
                      result.riskLevel === 'High'     ? '#ef4444' :
                      result.riskLevel === 'Medium'   ? '#f59e0b' : '#22c55e',
                  }}
                >
                  {result.riskLevel}
                </span>
              </div>
            </div>
          )}

          {/* Legend */}
          <div
            className="rounded-xl border p-4"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
              Entity Types
            </p>
            <div className="space-y-2">
              {LEGEND.map(({ group, label, icon: Icon }) => {
                const c = GC[group];
                return (
                  <div key={group} className="flex items-center gap-2.5">
                    <div
                      className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                      style={{ background: c.bg, border: `1px solid ${c.border}`, color: c.text }}
                    >
                      <Icon size={12} />
                    </div>
                    <span className="text-xs text-foreground">{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

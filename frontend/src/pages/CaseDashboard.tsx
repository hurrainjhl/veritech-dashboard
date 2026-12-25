import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Edge, Node } from '@xyflow/react';
import { Upload, FileText, Users, RefreshCw } from 'lucide-react';
import { useCases } from '../context/CaseContext';
import { useForensics } from '../context/ForensicsContext';
import { api, type AgentStatusDetail } from '../services/api';
import { UnifiedTimeline, type UnifiedTimelineEvent } from '../components/dashboard/UnifiedTimeline';
import { CaseKnowledgeGraph, mapEntityToNodeType } from '../components/dashboard/CaseKnowledgeGraph';
import { CaseAgentStatus } from '../components/dashboard/CaseAgentStatus';
import { ActiveLearningFeedback } from '../components/dashboard/ActiveLearningFeedback';

function formatSourceLabel(source: string): string {
  switch (source) {
    case 'backend-persisted':
      return 'Saved backend records';
    case 'case-persisted':
      return 'Saved agent execution records';
    case 'browser-local fallback':
      return 'Browser preview (not saved)';
    case 'unavailable':
      return 'Unavailable';
    case 'loading':
      return 'Loading';
    default:
      return 'Source not confirmed';
  }
}

export function CaseDashboard() {
  const { id: routeCaseId } = useParams<{ id: string }>();
  const { activeCase, setActiveCaseId } = useCases();
  const { getResult } = useForensics();

  const caseId = routeCaseId || activeCase?.id || 'offline-default';
  const localResult = getResult(caseId);

  const [timelineEvents, setTimelineEvents] = useState<UnifiedTimelineEvent[]>([]);
  const [graphNodes, setGraphNodes] = useState<Node<{ label: string; entity_type?: string }>[]>([]);
  const [graphEdges, setGraphEdges] = useState<Edge[]>([]);
  const [agentStatuses, setAgentStatuses] = useState<Record<string, string>>({});
  const [agentDetails, setAgentDetails] = useState<AgentStatusDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [dataSources, setDataSources] = useState({ timeline: 'loading', graph: 'loading', agents: 'loading' });
  const [dataWarnings, setDataWarnings] = useState<string[]>([]);
  const requestSequence = useRef(0);

  useEffect(() => {
    if (routeCaseId) setActiveCaseId(routeCaseId);
  }, [routeCaseId, setActiveCaseId]);

  const loadDashboardData = async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    setDataWarnings([]);
    setDataSources({ timeline: 'loading', graph: 'loading', agents: 'loading' });
    try {
      const [tlRes, graphRes, entitiesRes, agentsRes, globalAgentsRes] = await Promise.allSettled([
        api.getTimeline<{ events?: UnifiedTimelineEvent[]; status?: string; message?: string }>(caseId),
        api.getGraph<Record<string, unknown>>(caseId),
        api.getEntities<{ entities?: Array<Record<string, unknown>> }>(caseId),
        api.getAgentStatuses(caseId),
        api.getGlobalAgentsStatus(),
      ]);
      if (requestId !== requestSequence.current) return;

      const warnings: string[] = [];

      // A successful timeline response is authoritative, including an empty result.
      if (tlRes.status === 'fulfilled') {
        const rows = Array.isArray(tlRes.value?.events) ? tlRes.value.events : [];
        setTimelineEvents(rows.filter((event) =>
          typeof event.timestamp === 'string' &&
          !Number.isNaN(Date.parse(event.timestamp)) &&
          typeof event.description === 'string' &&
          event.description.trim().length > 0
        ));
        setDataSources((previous) => ({ ...previous, timeline: 'backend-persisted' }));
        if (tlRes.value.status === 'no_evidence') {
          warnings.push(tlRes.value.message || 'No persisted timeline events are available for this case.');
        }
      } else if (localResult?.timeline?.length) {
        setTimelineEvents(localResult.timeline.map((event) => ({
          id: event.id,
          timestamp: event.timestamp,
          event_type: event.type,
          title: event.title,
          description: event.description,
        })));
        setDataSources((previous) => ({ ...previous, timeline: 'browser-local fallback' }));
        warnings.push('Saved timeline data could not be loaded. Showing browser preview events that are not confirmed as saved.');
      } else {
        setTimelineEvents([]);
        setDataSources((previous) => ({ ...previous, timeline: 'unavailable' }));
        warnings.push('Timeline data could not be loaded, and no browser preview is available.');
      }

      // Prefer persisted Neo4j graph records. If the graph is empty, use persisted
      // entity records as disconnected nodes; do not invent entity relationships.
      const graph = graphRes.status === 'fulfilled' ? graphRes.value : {};
      const persistedEntities = entitiesRes.status === 'fulfilled' && Array.isArray(entitiesRes.value?.entities)
        ? entitiesRes.value.entities
        : [];
      const rawGraphNodes = Array.isArray(graph.nodes) ? graph.nodes as Array<Record<string, unknown>> : [];
      const rawGraphEdges = Array.isArray(graph.edges) ? graph.edges as Array<Record<string, unknown>> : [];
      if (graphRes.status === 'fulfilled' || entitiesRes.status === 'fulfilled') {
        let mappedNodes: Node<{ label: string; entity_type?: string; properties?: Record<string, unknown> }>[] = rawGraphNodes.map((node, index) => {
          const data = typeof node.data === 'object' && node.data !== null
            ? node.data as Record<string, unknown>
            : {};
          const label = String(data.label ?? node.id ?? `Node ${index + 1}`);
          const nodeType = mapEntityToNodeType(String(data.entity_type ?? node.type ?? ''), label);
          const position = typeof node.position === 'object' && node.position !== null
            ? node.position as { x?: number; y?: number }
            : {};
          return {
            id: String(node.id ?? `persisted-node-${index}`),
            type: nodeType,
            position: {
              x: typeof position.x === 'number' ? position.x : 240 + (index % 4) * 180,
              y: typeof position.y === 'number' ? position.y : 140 + Math.floor(index / 4) * 150,
            },
            data: {
              label,
              entity_type: nodeType,
              properties: typeof data.properties === 'object' && data.properties !== null
                ? data.properties as Record<string, unknown>
                : {},
            },
          };
        });

        if (mappedNodes.length === 0 && persistedEntities.length > 0) {
          mappedNodes = persistedEntities.map((entity, index) => {
            const label = String(entity.name ?? 'Unnamed entity');
            const nodeType = mapEntityToNodeType(String(entity.type ?? ''), label);
            return {
              id: String(entity.id ?? `persisted-entity-${index}`),
              type: nodeType,
              position: {
                x: 240 + (index % 4) * 180,
                y: 140 + Math.floor(index / 4) * 150,
              },
              data: {
                label,
                entity_type: nodeType,
                properties: typeof entity.properties === 'object' && entity.properties !== null
                  ? entity.properties as Record<string, unknown>
                  : {},
              },
            };
          });
        }

        const nodeIds = new Set(mappedNodes.map((node) => node.id));
        const mappedEdges: Edge[] = rawGraphEdges.flatMap((edge, index) => {
          const source = String(edge.source ?? '');
          const target = String(edge.target ?? '');
          if (!source || !target || !nodeIds.has(source) || !nodeIds.has(target)) return [];
          return [{
            id: String(edge.id ?? `persisted-edge-${index}`),
            source,
            target,
            label: typeof edge.label === 'string' ? edge.label : 'RELATED_TO',
            animated: Boolean(edge.animated),
          }];
        });
        setGraphNodes(mappedNodes);
        setGraphEdges(mappedEdges);
        setDataSources((previous) => ({ ...previous, graph: 'backend-persisted' }));
        if (graphRes.status === 'rejected') warnings.push('Neo4j graph unavailable; the embedded graph uses persisted entity records only.');
        if (entitiesRes.status === 'rejected') warnings.push('Persisted entity details could not be loaded; graph nodes use Neo4j data only.');
        if (mappedNodes.length === 0) warnings.push('No persisted graph entities are available for this case yet.');
      } else if (localResult?.graphNodes?.length) {
        setGraphNodes(localResult.graphNodes.map((node, index) => {
          const nodeType = mapEntityToNodeType(node.entityType || node.group, node.label);
          return {
            id: node.id,
            type: nodeType,
            position: { x: 200 + (index % 4) * 180, y: 120 + Math.floor(index / 4) * 140 },
            data: { label: node.label, entity_type: nodeType },
          };
        }));
        setGraphEdges(localResult.graphLinks.map((link, index) => ({
          id: `local-edge-${index}`,
          source: link.source,
          target: link.target,
          label: link.label,
          animated: link.label === 'contains',
        })));
        setDataSources((previous) => ({ ...previous, graph: 'browser-local fallback' }));
        warnings.push('Saved graph data could not be loaded. Showing a browser preview that is not confirmed as saved.');
      } else {
        setGraphNodes([]);
        setGraphEdges([]);
        setDataSources((previous) => ({ ...previous, graph: 'unavailable' }));
        warnings.push('Graph data could not be loaded, and no browser preview is available.');
      }

      // Case-scoped status is authoritative. Global health is used only to enrich
      // model metadata; it must never turn a case's pending agent into "ready".
      if (agentsRes.status === 'fulfilled' && agentsRes.value?.agents) {
        const caseStatuses = { ...agentsRes.value.agents };
        const globalByName = new Map<string, AgentStatusDetail>();
        if (globalAgentsRes.status === 'fulfilled' && Array.isArray(globalAgentsRes.value?.agents)) {
          for (const item of globalAgentsRes.value.agents) {
            globalByName.set(item.agent_name, {
              agent_name: item.agent_name,
              status: item.status,
              details: item.details,
              assigned_model: item.assigned_model,
            });
          }
        }
        const caseDetails = Array.isArray(agentsRes.value.details) ? agentsRes.value.details : [];
        const caseDetailsByName = new Map(caseDetails.map((detail) => [detail.agent_name, detail]));
        const mergedDetails = Object.entries(caseStatuses).map(([name, status]) => {
          const persisted = caseDetailsByName.get(name);
          const global = globalByName.get(name);
          return persisted
            ? { ...persisted, assigned_model: global?.assigned_model ?? persisted.assigned_model ?? null }
            : {
                agent_name: name,
                status,
                details: null,
                assigned_model: global?.assigned_model ?? null,
              };
        });
        setAgentStatuses(caseStatuses);
        setAgentDetails(mergedDetails);
        setDataSources((previous) => ({ ...previous, agents: 'case-persisted' }));
      } else {
        setAgentStatuses({});
        setAgentDetails([]);
        setDataSources((previous) => ({ ...previous, agents: 'unavailable' }));
        warnings.push('Agent execution details for this case could not be loaded. Model availability does not confirm that an agent ran for this case.');
      }

      setDataWarnings(warnings);
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboardData();
    return () => { requestSequence.current += 1; };
  }, [caseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const caseTitle = useMemo(() => {
    if (activeCase && activeCase.id === caseId) return activeCase.case_name;
    return `Case ${caseId.slice(0, 8)}`;
  }, [activeCase, caseId]);

  return (
    <div className="min-h-full space-y-5" style={{ background: "var(--color-background)", color: "var(--color-foreground)" }}>
      {/* Top Case Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b" style={{ borderColor: "var(--color-border)" }}>
        <div>
          <div className="flex items-center gap-2.5">
            <span
              className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider"
              style={{ background: "var(--color-gold-dim)", color: "var(--color-gold)" }}
            >
              Case Workspace
            </span>
            <span className="text-xs font-mono text-muted-foreground">{activeCase?.id === caseId && activeCase.case_number ? activeCase.case_number : `#${caseId.slice(0, 12)}`}</span>
          </div>
          <h1 className="text-2xl font-bold text-foreground mt-1">{caseTitle}</h1>
          {activeCase?.id === caseId && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span className="rounded border px-2 py-1" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface-2)' }}>
                {activeCase.status}
              </span>
              {activeCase.case_type && <span>{activeCase.case_type}</span>}
              {activeCase.priority && <span>Priority: {activeCase.priority}</span>}
              {activeCase.classification && <span>Classification: {activeCase.classification}</span>}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/cases/${caseId}/evidence`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-90"
            style={{ background: "var(--color-gold)", color: "var(--color-primary-foreground)" }}
          >
            <Upload size={13} />
            Upload evidence
          </Link>
          <Link
            to={`/cases/${caseId}/summary`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border text-foreground hover:border-gold transition-colors" style={{ background: "var(--color-surface)", borderColor: "var(--color-border)" }}
          >
            <FileText size={13} />
            Evidence summary
          </Link>
          <Link
            to={`/cases/${caseId}/entities`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border text-foreground hover:border-gold transition-colors" style={{ background: "var(--color-surface)", borderColor: "var(--color-border)" }}
          >
            <Users size={13} />
            Entities
          </Link>
          <button
            type="button"
            onClick={() => void loadDashboardData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60" style={{ background: "var(--color-surface)", borderColor: "var(--color-border)" }}
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : undefined} />
            Refresh
          </button>
        </div>
      </div>

      {dataWarnings.length > 0 && (
        <div className="rounded-lg border px-3 py-2 text-xs space-y-1" style={{ background: "var(--color-surface-2)", borderColor: "var(--color-border)", color: "var(--color-muted-foreground)" }} role="status">
          {dataWarnings.map((warning) => <p key={warning}>{warning}</p>)}
        </div>
      )}

      <div className="flex flex-wrap gap-2 text-[10px] text-muted-foreground" aria-label="Workspace data sources">
        <span className="rounded-full border px-2 py-1" style={{ borderColor: "var(--color-border)" }}>Timeline: {formatSourceLabel(dataSources.timeline)}</span>
        <span className="rounded-full border px-2 py-1" style={{ borderColor: "var(--color-border)" }}>Graph: {formatSourceLabel(dataSources.graph)}</span>
        <span className="rounded-full border px-2 py-1" style={{ borderColor: "var(--color-border)" }}>Agents: {formatSourceLabel(dataSources.agents)}</span>
      </div>

      {/* Main CSS Grid Layout: Top Full-Width Timeline + Bottom 70% / 30% Split */}
      <div className="grid grid-cols-1 gap-5">
        {/* TOP SECTION: Unified Timeline (Full Width) */}
        <div className="w-full">
          <UnifiedTimeline events={timelineEvents} loading={loading} />
        </div>

        {/* BOTTOM SECTION: 70% Left (Knowledge Graph) | 30% Right (Agent Status + Active Learning) */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.8fr)_minmax(280px,1fr)] gap-5 items-start">
          {/* Bottom Left (70%) */}
          <div className="min-w-0">
            <CaseKnowledgeGraph
              initialNodes={graphNodes}
              initialEdges={graphEdges}
              loading={loading}
            />
          </div>

          {/* Bottom Right (30%) */}
          <div className="space-y-5 min-w-0">
            <CaseAgentStatus
              agentStatuses={agentStatuses}
              agentDetails={agentDetails}
            />
            <ActiveLearningFeedback caseId={caseId} />
          </div>
        </div>
      </div>
    </div>
  );
}

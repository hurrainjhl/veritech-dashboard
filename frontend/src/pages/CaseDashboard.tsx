import { useEffect, useMemo, useState } from 'react';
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

  useEffect(() => {
    if (routeCaseId) setActiveCaseId(routeCaseId);
  }, [routeCaseId, setActiveCaseId]);

  const loadDashboardData = async () => {
    setLoading(true);
    try {
      const [tlRes, graphRes, agentsRes, globalAgentsRes] = await Promise.allSettled([
        api.getTimeline<{ events?: UnifiedTimelineEvent[] }>(caseId),
        api.getGraph(caseId),
        api.getAgentStatuses(caseId),
        api.getGlobalAgentsStatus(),
      ]);

      if (tlRes.status === 'fulfilled' && Array.isArray(tlRes.value?.events) && tlRes.value.events.length > 0) {
        setTimelineEvents(tlRes.value.events);
      } else if (localResult?.timeline && localResult.timeline.length > 0) {
        setTimelineEvents(
          localResult.timeline.map((ev) => ({
            id: ev.id,
            timestamp: ev.timestamp,
            event_type: ev.type,
            title: ev.title,
            description: ev.description,
          }))
        );
      } else {
        setTimelineEvents([]);
      }

      if (graphRes.status === 'fulfilled' && Array.isArray(graphRes.value?.nodes) && graphRes.value.nodes.length > 0) {
        const mappedNodes: Node<{ label: string; entity_type?: string }>[] = graphRes.value.nodes.map((n: any, idx: number) => {
          const label = n.data?.label || n.id || `Node ${idx + 1}`;
          const nodeType = mapEntityToNodeType(n.type || n.data?.entity_type, label);
          return {
            id: String(n.id || `node_${idx}`),
            type: nodeType,
            position: n.position || { x: 250 + idx * 120, y: 200 },
            data: {
              label,
              entity_type: nodeType,
              properties: n.data?.properties || {},
            },
          };
        });
        const mappedEdges: Edge[] = (graphRes.value.edges || []).map((e: any, idx: number) => ({
          id: String(e.id || `edge_${idx}`),
          source: String(e.source),
          target: String(e.target),
          label: e.label || 'RELATED_TO',
          animated: Boolean(e.animated),
        }));
        setGraphNodes(mappedNodes);
        setGraphEdges(mappedEdges);
      } else if (localResult?.graphNodes && localResult.graphNodes.length > 0) {
        setGraphNodes(
          localResult.graphNodes.map((n, idx) => {
            const nodeType = mapEntityToNodeType(n.entityType || n.group, n.label);
            return {
              id: n.id,
              type: nodeType,
              position: { x: 200 + (idx % 4) * 180, y: 120 + Math.floor(idx / 4) * 140 },
              data: { label: n.label, entity_type: nodeType },
            };
          })
        );
        setGraphEdges(
          localResult.graphLinks.map((l, idx) => ({
            id: `local_e_${idx}`,
            source: l.source,
            target: l.target,
            label: l.label,
            animated: l.label === 'contains',
          }))
        );
      } else {
        setGraphNodes([]);
        setGraphEdges([]);
      }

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

      if (agentsRes.status === 'fulfilled' && agentsRes.value?.agents) {
        const mergedStatuses: Record<string, string> = { ...agentsRes.value.agents };
        const caseDetailsByName = new Map<string, AgentStatusDetail>();
        if (Array.isArray(agentsRes.value.details)) {
          for (const d of agentsRes.value.details) {
            caseDetailsByName.set(d.agent_name, d);
          }
        }
        const mergedDetails: AgentStatusDetail[] = [];
        for (const [name, status] of Object.entries(mergedStatuses)) {
          const caseDetail = caseDetailsByName.get(name);
          const globalDetail = globalByName.get(name);
          if (status.toLowerCase() === 'pending' && globalDetail) {
            mergedStatuses[name] = globalDetail.status;
            mergedDetails.push(globalDetail);
          } else if (caseDetail) {
            mergedDetails.push({
              ...caseDetail,
              assigned_model: globalDetail?.assigned_model ?? null,
            });
          } else if (globalDetail) {
            mergedDetails.push(globalDetail);
          }
        }
        setAgentStatuses(mergedStatuses);
        setAgentDetails(mergedDetails);
      } else if (globalByName.size > 0) {
        const fallbackStatuses: Record<string, string> = {};
        const fallbackDetails: AgentStatusDetail[] = [];
        for (const [name, item] of globalByName.entries()) {
          fallbackStatuses[name] = item.status;
          fallbackDetails.push(item);
        }
        setAgentStatuses(fallbackStatuses);
        setAgentDetails(fallbackDetails);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboardData();
  }, [caseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const caseTitle = useMemo(() => {
    if (activeCase && activeCase.id === caseId) return activeCase.case_name;
    return `Case ${caseId.slice(0, 8)}`;
  }, [activeCase, caseId]);

  return (
    <div className="min-h-full p-2 sm:p-4 space-y-5 animate-fadein" style={{ background: "var(--color-background)", color: "var(--color-foreground)" }}>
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
            <span className="text-xs font-mono text-muted-foreground">#{caseId.slice(0, 12)}</span>
          </div>
          <h1 className="text-2xl font-bold text-foreground mt-1">{caseTitle}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/cases/${caseId}/evidence`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-90"
            style={{ background: "var(--color-gold)", color: "var(--color-primary-foreground)" }}
          >
            <Upload size={13} />
            Upload Evidence
          </Link>
          <Link
            to={`/cases/${caseId}/summary`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border text-foreground hover:border-gold transition-colors" style={{ background: "var(--color-surface)", borderColor: "var(--color-border)" }}
          >
            <FileText size={13} />
            Summary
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border text-muted-foreground hover:text-foreground cursor-pointer transition-colors" style={{ background: "var(--color-surface)", borderColor: "var(--color-border)" }}
          >
            <RefreshCw size={13} />
            Refresh
          </button>
        </div>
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

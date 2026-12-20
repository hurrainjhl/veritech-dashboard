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
    <div className="min-h-screen bg-[#0F172A] text-slate-100 p-2 sm:p-4 space-y-5 animate-fadein">
      {/* Top Case Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2.5">
            <span
              className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider"
              style={{ backgroundColor: 'rgba(245, 176, 65, 0.16)', color: '#F5B041' }}
            >
              Case Workspace
            </span>
            <span className="text-xs font-mono text-slate-400">#{caseId.slice(0, 12)}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-100 mt-1">{caseTitle}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/cases/${caseId}/evidence`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-90"
            style={{ backgroundColor: '#F5B041', color: '#0F172A' }}
          >
            <Upload size={13} />
            Upload Evidence
          </Link>
          <Link
            to={`/cases/${caseId}/summary`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-700 bg-slate-900 text-slate-200 hover:border-[#F5B041]"
          >
            <FileText size={13} />
            Summary
          </Link>
          <Link
            to={`/cases/${caseId}/entities`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-700 bg-slate-900 text-slate-200 hover:border-[#F5B041]"
          >
            <Users size={13} />
            Entities
          </Link>
          <button
            type="button"
            onClick={() => void loadDashboardData()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-700 bg-slate-900 text-slate-300 hover:text-white cursor-pointer"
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
        <div className="grid grid-cols-1 lg:grid-cols-[70%_30%] gap-5 items-start">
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

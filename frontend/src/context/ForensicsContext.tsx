import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from 'react';
import { getCaseWorkspace, saveCaseWorkspace } from '../lib/db';
import { type ParsedResult } from '../lib/forensics';
import { useAuth } from './AuthContext';
import { useCases } from './CaseContext';

export interface FileItem {
  id: string;
  name: string;
  size: number;
  type: string;
  relativePath?: string;
  folderName?: string;
  status: 'Queued' | 'Processing' | 'Processed' | 'Failed' | 'Skipped';
}

export type ProcessingPhase = 'idle' | 'processing' | 'completed';

interface CaseWorkspace {
  files: FileItem[];
  phase: ProcessingPhase;
  agentStatuses: Record<string, 'idle' | 'processing' | 'completed' | 'failed'>;
}

interface PersistedWorkspace {
  version: 1;
  workspace: CaseWorkspace;
  result: ParsedResult | null;
}

interface ForensicsContextType {
  results: Record<string, ParsedResult>;
  saveResult: (result: ParsedResult) => void;
  clearResult: (caseId: string) => void;
  getResult: (caseId: string) => ParsedResult | null;
  workspaces: Record<string, CaseWorkspace>;
  getWorkspace: (caseId: string) => CaseWorkspace;
  getAgentStatuses: (caseId: string) => CaseWorkspace['agentStatuses'];
  setFiles: (caseId: string, updater: (prev: FileItem[]) => FileItem[]) => void;
  setPhase: (caseId: string, phase: ProcessingPhase) => void;
  setAgentStatuses: (caseId: string, statuses: CaseWorkspace['agentStatuses']) => void;
  addFiles: (caseId: string, incoming: FileItem[]) => void;
  clearWorkspace: (caseId: string) => void;
  resetCase: (caseId: string, persist?: boolean) => void;
  clearAnalysisCache: () => void;
  workspaceLoading: boolean;
  workspaceError: string | null;
  retryWorkspaceSync: () => Promise<void>;
}

const ForensicsContext = createContext<ForensicsContextType | undefined>(undefined);

const EMPTY_WORKSPACE: CaseWorkspace = { files: [], phase: 'idle', agentStatuses: {} };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isParsedResult(value: unknown): value is ParsedResult {
  if (!isRecord(value)) return false;
  return (
    typeof value.caseId === 'string'
    && typeof value.fileName === 'string'
    && Array.isArray(value.entities)
    && Array.isArray(value.timeline)
    && Array.isArray(value.graphNodes)
    && Array.isArray(value.graphLinks)
    && typeof value.summary === 'string'
    && ['Low', 'Medium', 'High', 'Critical'].includes(String(value.riskLevel))
    && Array.isArray(value.crossCaseAlerts)
    && typeof value.processedAt === 'string'
  );
}

function restoreAgentStatuses(value: unknown): CaseWorkspace['agentStatuses'] {
  if (!isRecord(value)) return {};
  const statuses: CaseWorkspace['agentStatuses'] = {};
  for (const [agentName, status] of Object.entries(value)) {
    if (status === 'idle' || status === 'processing' || status === 'completed' || status === 'failed') {
      statuses[agentName] = status;
    }
  }
  return statuses;
}

function restoreFiles(value: unknown): FileItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is FileItem =>
    isRecord(item)
    && typeof item.id === 'string'
    && typeof item.name === 'string'
    && typeof item.size === 'number'
    && typeof item.type === 'string'
    && ['Queued', 'Processing', 'Processed', 'Failed', 'Skipped'].includes(String(item.status)),
  );
}

function restoreWorkspace(value: unknown): { workspace: CaseWorkspace; result: ParsedResult | null } {
  if (!isRecord(value) || value.version !== 1) {
    return { workspace: EMPTY_WORKSPACE, result: null };
  }
  const rawWorkspace = value.workspace;
  const phase: ProcessingPhase =
    isRecord(rawWorkspace)
    && (rawWorkspace.phase === 'processing' || rawWorkspace.phase === 'completed')
      ? rawWorkspace.phase
      : 'idle';
  const workspace: CaseWorkspace = isRecord(rawWorkspace)
    ? {
        files: restoreFiles(rawWorkspace.files),
        phase,
        agentStatuses: restoreAgentStatuses(rawWorkspace.agentStatuses),
      }
    : EMPTY_WORKSPACE;
  return {
    workspace,
    result: isParsedResult(value.result) ? value.result : null,
  };
}

export function ForensicsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { cases, loading: casesLoading } = useCases();
  const [results, setResults] = useState<Record<string, ParsedResult>>({});
  const [workspaces, setWorkspaces] = useState<Record<string, CaseWorkspace>>({});
  const [hydratedUserId, setHydratedUserId] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [dirtyCaseIds, setDirtyCaseIds] = useState<Set<string>>(new Set());
  const loadedCaseIds = useRef(new Set<string>());
  const revisions = useRef(new Map<string, number>());
  const savingCaseIds = useRef(new Set<string>());
  const currentUserId = useRef<string | null>(user?.id ?? null);

  const markDirty = useCallback((caseId: string) => {
    revisions.current.set(caseId, (revisions.current.get(caseId) ?? 0) + 1);
    setDirtyCaseIds((previous) => new Set(previous).add(caseId));
  }, []);

  useEffect(() => {
    if (currentUserId.current === user?.id) return;
    currentUserId.current = user?.id ?? null;
    loadedCaseIds.current.clear();
    revisions.current.clear();
    setResults({});
    setWorkspaces({});
    setDirtyCaseIds(new Set());
    setHydratedUserId(null);
    setWorkspaceError(null);
  }, [user?.id]);

  const retryWorkspaceSync = useCallback(async () => {
    if (!user || casesLoading) return;
    setWorkspaceLoading(true);
    setWorkspaceError(null);
    setDirtyCaseIds((previous) => new Set(previous));
    try {
      const missingCases = cases.filter((caseRow) => !loadedCaseIds.current.has(caseRow.id));
      const loaded = await Promise.all(
        missingCases.map(async (caseRow) => ({
          caseId: caseRow.id,
          data: await getCaseWorkspace<unknown>(caseRow.id),
        })),
      );
      const restored = loaded.map(({ caseId, data }) => ({ caseId, ...restoreWorkspace(data) }));
      setWorkspaces((previous) => {
        const next = { ...previous };
        for (const item of restored) {
          if (!dirtyCaseIds.has(item.caseId)) next[item.caseId] = item.workspace;
        }
        return next;
      });
      setResults((previous) => {
        const next = { ...previous };
        for (const item of restored) {
          if (!dirtyCaseIds.has(item.caseId)) {
            if (item.result) next[item.caseId] = item.result;
            else delete next[item.caseId];
          }
        }
        return next;
      });
      for (const item of restored) loadedCaseIds.current.add(item.caseId);
      setHydratedUserId(user.id);
    } catch (error: unknown) {
      setWorkspaceError(error instanceof Error ? error.message : 'Unable to load saved workspaces.');
      throw error;
    } finally {
      setWorkspaceLoading(false);
    }
  }, [cases, casesLoading, dirtyCaseIds, user]);

  useEffect(() => {
    if (!user || casesLoading) {
      setWorkspaceLoading(false);
      return;
    }
    if (hydratedUserId !== user.id || cases.some((caseRow) => !loadedCaseIds.current.has(caseRow.id))) {
      void retryWorkspaceSync().catch(() => undefined);
    }
  }, [cases, casesLoading, hydratedUserId, retryWorkspaceSync, user]);

  useEffect(() => {
    if (!user || hydratedUserId !== user.id || dirtyCaseIds.size === 0) return;
    const timer = window.setTimeout(() => {
      for (const caseId of dirtyCaseIds) {
        if (savingCaseIds.current.has(caseId)) continue;
        const revision = revisions.current.get(caseId) ?? 0;
        const payload: PersistedWorkspace = {
          version: 1,
          workspace: workspaces[caseId] ?? EMPTY_WORKSPACE,
          result: results[caseId] ?? null,
        };
        savingCaseIds.current.add(caseId);
        void saveCaseWorkspace(caseId, payload)
          .then(() => {
            if (currentUserId.current !== user.id) return;
            if (revisions.current.get(caseId) === revision) {
              setDirtyCaseIds((previous) => {
                const next = new Set(previous);
                next.delete(caseId);
                return next;
              });
              setWorkspaceError(null);
            } else {
              setDirtyCaseIds((previous) => new Set(previous));
            }
          })
          .catch((error: unknown) => {
            if (currentUserId.current === user.id) {
              if (loadedCaseIds.current.has(caseId)) {
                setWorkspaceError(error instanceof Error ? error.message : 'Unable to save workspace data.');
              }
              if (revisions.current.get(caseId) !== revision) {
                setDirtyCaseIds((previous) => new Set(previous));
              }
            }
          })
          .finally(() => {
            savingCaseIds.current.delete(caseId);
          });
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [dirtyCaseIds, hydratedUserId, results, user, workspaces]);

  const saveResult = useCallback((result: ParsedResult) => {
    setResults((previous) => ({ ...previous, [result.caseId]: result }));
    markDirty(result.caseId);
  }, [markDirty]);

  const clearResult = useCallback((caseId: string) => {
    setResults((previous) => {
      const next = { ...previous };
      delete next[caseId];
      return next;
    });
    markDirty(caseId);
  }, [markDirty]);

  const getResult = useCallback(
    (caseId: string): ParsedResult | null => results[caseId] ?? null,
    [results],
  );

  const getWorkspace = useCallback(
    (caseId: string): CaseWorkspace => workspaces[caseId] ?? EMPTY_WORKSPACE,
    [workspaces],
  );

  const getAgentStatuses = useCallback(
    (caseId: string) => getWorkspace(caseId).agentStatuses,
    [getWorkspace],
  );

  const patchWorkspace = useCallback((caseId: string, patch: Partial<CaseWorkspace>) => {
    setWorkspaces((previous) => ({
      ...previous,
      [caseId]: { ...(previous[caseId] ?? EMPTY_WORKSPACE), ...patch },
    }));
    markDirty(caseId);
  }, [markDirty]);

  const setFiles = useCallback((caseId: string, updater: (previous: FileItem[]) => FileItem[]) => {
    setWorkspaces((previous) => {
      const current = previous[caseId] ?? EMPTY_WORKSPACE;
      return { ...previous, [caseId]: { ...current, files: updater(current.files) } };
    });
    markDirty(caseId);
  }, [markDirty]);

  const setPhase = useCallback(
    (caseId: string, phase: ProcessingPhase) => patchWorkspace(caseId, { phase }),
    [patchWorkspace],
  );

  const setAgentStatuses = useCallback(
    (caseId: string, agentStatuses: CaseWorkspace['agentStatuses']) =>
      patchWorkspace(caseId, { agentStatuses }),
    [patchWorkspace],
  );

  const addFiles = useCallback(
    (caseId: string, incoming: FileItem[]) => setFiles(caseId, (previous) => [...previous, ...incoming]),
    [setFiles],
  );

  const clearWorkspace = useCallback((caseId: string) => {
    setWorkspaces((previous) => ({ ...previous, [caseId]: EMPTY_WORKSPACE }));
    markDirty(caseId);
  }, [markDirty]);

  const resetCase = useCallback((caseId: string, persist = true) => {
    setResults((previous) => {
      const next = { ...previous };
      delete next[caseId];
      return next;
    });
    setWorkspaces((previous) => {
      const next = { ...previous };
      if (persist) next[caseId] = EMPTY_WORKSPACE;
      else delete next[caseId];
      return next;
    });
    if (persist) markDirty(caseId);
    else {
      loadedCaseIds.current.delete(caseId);
      setDirtyCaseIds((previous) => {
        const next = new Set(previous);
        next.delete(caseId);
        return next;
      });
    }
  }, [markDirty]);

  const clearAnalysisCache = useCallback(() => {
    void retryWorkspaceSync().catch(() => undefined);
  }, [retryWorkspaceSync]);

  return (
    <ForensicsContext.Provider
      value={{
        results,
        saveResult,
        clearResult,
        getResult,
        workspaces,
        getWorkspace,
        getAgentStatuses,
        setFiles,
        setPhase,
        setAgentStatuses,
        addFiles,
        clearWorkspace,
        resetCase,
        clearAnalysisCache,
        workspaceLoading,
        workspaceError,
        retryWorkspaceSync,
      }}
    >
      {children}
    </ForensicsContext.Provider>
  );
}

export function useForensics() {
  const ctx = useContext(ForensicsContext);
  if (!ctx) throw new Error('useForensics must be used within ForensicsProvider');
  return ctx;
}

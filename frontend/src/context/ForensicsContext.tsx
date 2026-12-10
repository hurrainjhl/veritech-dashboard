/**
 * ForensicsContext — global, persisted state for all forensic data.
 *
 * Everything stored here survives tab/route switches because it lives
 * outside of any page component. LocalStorage is the backing store so
 * it also survives full page refreshes.
 *
 * Per-case state keyed by caseId:
 *   - ParsedResult   (entities, timeline, graph, summary, alerts)
 *   - FileItem[]     (the upload queue with statuses)
 *   - phase          ('idle' | 'processing' | 'completed')
 */
import {
  createContext,
  useCallback,
  useContext,
  useState,
  ReactNode,
} from 'react';
import type { ParsedResult } from '../lib/forensics';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface FileItem {
  id: string;
  name: string;
  size: number;
  type: string;
  /** path relative to folder root, e.g. "logs/access.log" */
  relativePath?: string;
  /** top-level folder name, '' for loose files */
  folderName?: string;
  status: 'Queued' | 'Processing' | 'Processed' | 'Failed' | 'Skipped';
}

export type ProcessingPhase = 'idle' | 'processing' | 'completed';

interface CaseWorkspace {
  files: FileItem[];
  phase: ProcessingPhase;
}

// ─── LocalStorage helpers ─────────────────────────────────────────────────────

const RESULTS_KEY    = 'vt_forensic_results';
const WORKSPACES_KEY = 'vt_workspaces';

function readResults(): Record<string, ParsedResult> {
  try { return JSON.parse(localStorage.getItem(RESULTS_KEY) ?? '{}'); }
  catch { return {}; }
}

function writeResults(map: Record<string, ParsedResult>) {
  localStorage.setItem(RESULTS_KEY, JSON.stringify(map));
}

function readWorkspaces(): Record<string, CaseWorkspace> {
  try { return JSON.parse(localStorage.getItem(WORKSPACES_KEY) ?? '{}'); }
  catch { return {}; }
}

function writeWorkspaces(map: Record<string, CaseWorkspace>) {
  localStorage.setItem(WORKSPACES_KEY, JSON.stringify(map));
}

// ─── Context type ─────────────────────────────────────────────────────────────

interface ForensicsContextType {
  // ── Results ──
  results: Record<string, ParsedResult>;
  saveResult: (result: ParsedResult) => void;
  clearResult: (caseId: string) => void;
  getResult: (caseId: string) => ParsedResult | null;

  // ── Per-case workspace (files + phase) ──
  workspaces: Record<string, CaseWorkspace>;
  getWorkspace: (caseId: string) => CaseWorkspace;
  setFiles: (caseId: string, updater: (prev: FileItem[]) => FileItem[]) => void;
  setPhase: (caseId: string, phase: ProcessingPhase) => void;
  addFiles: (caseId: string, incoming: FileItem[]) => void;
  clearWorkspace: (caseId: string) => void;
}

const ForensicsContext = createContext<ForensicsContextType | undefined>(undefined);

const EMPTY_WORKSPACE: CaseWorkspace = { files: [], phase: 'idle' };

// ─── Provider ─────────────────────────────────────────────────────────────────

export function ForensicsProvider({ children }: { children: ReactNode }) {
  const [results, setResults]       = useState<Record<string, ParsedResult>>(readResults);
  const [workspaces, setWorkspaces] = useState<Record<string, CaseWorkspace>>(readWorkspaces);

  // ── Results ──────────────────────────────────────────────────────────────

  const saveResult = useCallback((result: ParsedResult) => {
    setResults((prev) => {
      const updated = { ...prev, [result.caseId]: result };
      writeResults(updated);
      return updated;
    });
  }, []);

  const clearResult = useCallback((caseId: string) => {
    setResults((prev) => {
      const updated = { ...prev };
      delete updated[caseId];
      writeResults(updated);
      return updated;
    });
  }, []);

  const getResult = useCallback(
    (caseId: string): ParsedResult | null => results[caseId] ?? null,
    [results],
  );

  // ── Workspaces ────────────────────────────────────────────────────────────

  const getWorkspace = useCallback(
    (caseId: string): CaseWorkspace => workspaces[caseId] ?? EMPTY_WORKSPACE,
    [workspaces],
  );

  const patchWorkspace = useCallback(
    (caseId: string, patch: Partial<CaseWorkspace>) => {
      setWorkspaces((prev) => {
        const current = prev[caseId] ?? EMPTY_WORKSPACE;
        const updated = { ...prev, [caseId]: { ...current, ...patch } };
        writeWorkspaces(updated);
        return updated;
      });
    },
    [],
  );

  const setFiles = useCallback(
    (caseId: string, updater: (prev: FileItem[]) => FileItem[]) => {
      setWorkspaces((prev) => {
        const current = prev[caseId] ?? EMPTY_WORKSPACE;
        const nextFiles = updater(current.files);
        const updated = { ...prev, [caseId]: { ...current, files: nextFiles } };
        writeWorkspaces(updated);
        return updated;
      });
    },
    [],
  );

  const setPhase = useCallback(
    (caseId: string, phase: ProcessingPhase) => {
      patchWorkspace(caseId, { phase });
    },
    [patchWorkspace],
  );

  const addFiles = useCallback(
    (caseId: string, incoming: FileItem[]) => {
      setFiles(caseId, (prev) => [...prev, ...incoming]);
    },
    [setFiles],
  );

  const clearWorkspace = useCallback(
    (caseId: string) => {
      setWorkspaces((prev) => {
        const updated = { ...prev, [caseId]: EMPTY_WORKSPACE };
        writeWorkspaces(updated);
        return updated;
      });
    },
    [],
  );

  return (
    <ForensicsContext.Provider
      value={{
        results,
        saveResult,
        clearResult,
        getResult,
        workspaces,
        getWorkspace,
        setFiles,
        setPhase,
        addFiles,
        clearWorkspace,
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

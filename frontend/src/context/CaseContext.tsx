import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from 'react';
import {
  CaseDetailsUpdate,
  CaseRow,
  deleteCase as deleteCaseRecord,
  listCases,
  updateCaseDetails as updateCaseRecord,
} from '../lib/db';
import { useAuth } from './AuthContext';

const ACTIVE_CASE_STORAGE_KEY = 'veritech-active-case-id';

interface CaseContextType {
  cases: CaseRow[];
  activeCase: CaseRow | null;
  loading: boolean;
  error: string | null;
  refreshCases: () => Promise<void>;
  setActiveCaseId: (caseId: string | null) => void;
  registerCreatedCase: (newCase: CaseRow) => void;
  updateCaseDetails: (caseId: string, changes: CaseDetailsUpdate) => Promise<CaseRow>;
  deleteCase: (caseId: string) => Promise<void>;
}

const CaseContext = createContext<CaseContextType | undefined>(undefined);

export function CaseProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [activeCaseId, setActiveCaseIdState] = useState<string | null>(() =>
    localStorage.getItem(ACTIVE_CASE_STORAGE_KEY)
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setActiveCaseId = useCallback((id: string | null) => {
    setActiveCaseIdState(id);
    if (id) localStorage.setItem(ACTIVE_CASE_STORAGE_KEY, id);
    else localStorage.removeItem(ACTIVE_CASE_STORAGE_KEY);
  }, []);

  const refreshCases = useCallback(async () => {
    if (authLoading || !user) {
      setCases([]);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const rows = await listCases(user.id);
      setCases(rows);
      setActiveCaseIdState((prev) => {
        if (prev && rows.some((c) => c.id === prev)) return prev;
        const firstId = rows[0]?.id ?? null;
        if (firstId) localStorage.setItem(ACTIVE_CASE_STORAGE_KEY, firstId);
        else localStorage.removeItem(ACTIVE_CASE_STORAGE_KEY);
        return firstId;
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load cases');
    } finally {
      setLoading(false);
    }
  }, [authLoading, user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setCases([]);
      setActiveCaseIdState(null);
      return;
    }
    void refreshCases();
  }, [authLoading, user, refreshCases]);

  const registerCreatedCase = useCallback(
    (newCase: CaseRow) => {
      setCases((prev) => [newCase, ...prev.filter((c) => c.id !== newCase.id)]);
      setActiveCaseId(newCase.id);
    },
    [setActiveCaseId]
  );

  const updateCaseDetails = useCallback(async (caseId: string, changes: CaseDetailsUpdate) => {
    if (!user) throw new Error('Sign in before editing a case.');
    const updated = await updateCaseRecord(caseId, user.id, changes);
    setCases((prev) => prev.map((row) => row.id === caseId ? updated : row));
    return updated;
  }, [user]);

  const deleteCase = useCallback(async (caseId: string) => {
    if (!user) throw new Error('Sign in before deleting a case.');
    await deleteCaseRecord(caseId, user.id);
    const remaining = cases.filter((row) => row.id !== caseId);
    setCases(remaining);
    if (activeCaseId === caseId) setActiveCaseId(null);
  }, [activeCaseId, cases, setActiveCaseId, user]);

  const activeCase = activeCaseId
    ? cases.find((c) => c.id === activeCaseId) ?? null
    : null;

  return (
    <CaseContext.Provider
      value={{
        cases,
        activeCase,
        loading,
        error,
        refreshCases,
        setActiveCaseId,
        registerCreatedCase,
        updateCaseDetails,
        deleteCase,
      }}
    >
      {children}
    </CaseContext.Provider>
  );
}

export function useCases() {
  const ctx = useContext(CaseContext);
  if (!ctx) throw new Error('useCases must be used within CaseProvider');
  return ctx;
}

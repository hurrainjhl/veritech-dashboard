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

const activeCaseStorageKey = (userId: string) => `veritech-active-case-id:${userId}`;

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
  const [casesOwnerId, setCasesOwnerId] = useState<string | null>(null);
  const [activeCaseId, setActiveCaseIdState] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setActiveCaseId = useCallback((id: string | null) => {
    setActiveCaseIdState(id);
    if (!user) return;
    const key = activeCaseStorageKey(user.id);
    if (id) sessionStorage.setItem(key, id);
    else sessionStorage.removeItem(key);
  }, [user]);

  const refreshCases = useCallback(async () => {
    if (authLoading || !user) {
      setCases([]);
      setCasesOwnerId(null);
      setActiveCaseIdState(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const rows = await listCases();
      setCases(rows);
      setCasesOwnerId(user.id);
      const savedActiveCaseId = sessionStorage.getItem(activeCaseStorageKey(user.id));
      setActiveCaseIdState((prev) => {
        const preferred = savedActiveCaseId || prev;
        if (preferred && rows.some((c) => c.id === preferred)) return preferred;
        const firstId = rows[0]?.id ?? null;
        if (firstId) sessionStorage.setItem(activeCaseStorageKey(user.id), firstId);
        else sessionStorage.removeItem(activeCaseStorageKey(user.id));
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
    const updated = await updateCaseRecord(caseId, changes);
    setCases((prev) => prev.map((row) => row.id === caseId ? updated : row));
    return updated;
  }, [user]);

  const deleteCase = useCallback(async (caseId: string) => {
    if (!user) throw new Error('Sign in before deleting a case.');
    await deleteCaseRecord(caseId);
    const remaining = cases.filter((row) => row.id !== caseId);
    setCases(remaining);
    if (activeCaseId === caseId) setActiveCaseId(null);
  }, [activeCaseId, cases, setActiveCaseId, user]);

  const visibleCases = casesOwnerId === user?.id ? cases : [];
  const activeCase = activeCaseId
    ? visibleCases.find((c) => c.id === activeCaseId) ?? null
    : null;

  return (
    <CaseContext.Provider
      value={{
        cases: visibleCases,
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

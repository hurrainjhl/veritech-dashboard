import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Plus, MoreVertical, Pencil, Trash2, X, Save, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCases } from '../../context/CaseContext';
import { useForensics } from '../../context/ForensicsContext';
import { useToast } from '../../context/ToastContext';
import type { ExtractedEntity } from '../../lib/forensics';

interface CaseFormValues {
  case_name: string;
  case_number: string;
  investigator: string;
  case_type: string;
  status: string;
  priority: string;
  classification: string;
  description: string;
}

export function Header() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeCase, updateCaseDetails, deleteCase } = useCases();
  const { results, resetCase } = useForensics();
  const { notify } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [caseMenuOpen, setCaseMenuOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [savingCase, setSavingCase] = useState(false);
  const [caseActionError, setCaseActionError] = useState<string | null>(null);
  const [caseForm, setCaseForm] = useState<CaseFormValues>({
    case_name: '',
    case_number: '',
    investigator: '',
    case_type: '',
    status: 'Open',
    priority: 'medium',
    classification: '',
    description: '',
  });
  const currentEntities = activeCase ? results[activeCase.id]?.entities ?? [] : [];
  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    if (!query) return [];
    return currentEntities
      .filter((entity) =>
        ['IP Address', 'Email', 'Name'].includes(entity.type)
        && entity.value.toLocaleLowerCase().includes(query)
      )
      .slice(0, 8);
  }, [currentEntities, searchQuery]);

  const openEntity = (entity: ExtractedEntity) => {
    if (!activeCase) return;
    navigate(`/cases/${activeCase.id}/entities?search=${encodeURIComponent(entity.value)}`);
    setSearchQuery('');
    setSearchOpen(false);
  };

  const openCaseEditor = () => {
    if (!activeCase) return;
    setCaseActionError(null);
    setCaseForm({
      case_name: activeCase.case_name,
      case_number: activeCase.case_number ?? '',
      investigator: activeCase.investigator,
      case_type: activeCase.case_type,
      status: activeCase.status,
      priority: activeCase.priority,
      classification: activeCase.classification ?? '',
      description: activeCase.description ?? '',
    });
    setEditDialogOpen(true);
  };

  const handleSaveCase = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeCase) return;
    setSavingCase(true);
    setCaseActionError(null);
    try {
      await updateCaseDetails(activeCase.id, {
        ...caseForm,
        case_number: caseForm.case_number.trim() || null,
        classification: caseForm.classification.trim() || null,
        description: caseForm.description.trim() || null,
      });
      notify('Case details updated.', 'info');
      setEditDialogOpen(false);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unable to update case details.';
      setCaseActionError(message);
      notify(message, 'error');
    } finally {
      setSavingCase(false);
    }
  };

  const handleDeleteCase = async () => {
    if (!activeCase) return;
    setSavingCase(true);
    setCaseActionError(null);
    try {
      await deleteCase(activeCase.id);
      resetCase(activeCase.id);
      notify(`Case ${activeCase.case_name} deleted.`, 'warning');
      setDeleteDialogOpen(false);
      navigate('/');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unable to delete case.';
      setCaseActionError(message);
      notify(message, 'error');
    } finally {
      setSavingCase(false);
    }
  };

  return (
    <header
      className="fixed top-0 left-0 right-0 h-14 z-40 flex items-center pl-14 pr-3 gap-3 sm:px-6 lg:left-64"
      style={{
        background: 'var(--color-surface)',
        borderBottom: '1px solid var(--color-border-subtle)',
      }}
    >
      {/* Current case context */}
      <div className="relative flex min-w-0 max-w-[34vw] items-center gap-2 sm:max-w-[240px]">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--color-muted-foreground)' }}>
            Current case
          </div>
          <div className="truncate text-xs font-semibold" style={{ color: 'var(--color-foreground)' }} title={activeCase?.case_name ?? 'No case selected'}>
            {activeCase?.case_name ?? 'No case selected'}
          </div>
          {activeCase?.case_number && (
            <div className="truncate font-mono text-[10px]" style={{ color: 'var(--color-muted-foreground)' }}>
              {activeCase.case_number}
            </div>
          )}
        </div>
        {activeCase && (
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setCaseMenuOpen((open) => !open)}
              className="rounded-md p-1.5 text-muted-foreground transition hover:bg-surface-2 hover:text-foreground"
              aria-label="Case actions"
              aria-haspopup="menu"
              aria-expanded={caseMenuOpen}
            >
              <MoreVertical size={15} />
            </button>
            {caseMenuOpen && (
              <div
                role="menu"
                className="absolute left-0 top-full z-[120] mt-1 w-48 rounded-lg border p-1 shadow-xl"
                style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setCaseMenuOpen(false); openCaseEditor(); }}
                  className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-xs text-foreground hover:bg-surface-2"
                >
                  <Pencil size={13} /> Edit case details
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setCaseMenuOpen(false); setCaseActionError(null); setDeleteDialogOpen(true); }}
                  className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-xs text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 size={13} /> Delete case
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Search within the current browser preview */}
      <div className="relative mx-auto hidden min-w-0 max-w-xl flex-1 sm:block">
        <Search
          size={14}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
          style={{ color: 'var(--color-muted-foreground)' }}
        />
        <input
          ref={searchInputRef}
          type="search"
          value={searchQuery}
          disabled={!activeCase}
          onChange={(event) => setSearchQuery(event.target.value)}
          onFocus={() => setSearchOpen(true)}
          onBlur={() => setSearchOpen(false)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && searchResults[0]) openEntity(searchResults[0]);
            if (event.key === 'Escape') setSearchOpen(false);
          }}
          placeholder={activeCase ? 'Search preview entities in this case' : 'Select a case to search'}
          aria-label="Search entities in the current browser preview"
          aria-describedby="header-search-hint"
          aria-expanded={searchOpen && searchQuery.trim().length > 0}
          aria-controls="header-entity-search-results"
          className="w-full rounded-md border py-2 pl-9 pr-9 text-xs outline-none transition disabled:cursor-not-allowed disabled:opacity-60"
          style={{
            background: 'var(--color-surface-2)',
            borderColor: 'var(--color-border)',
            color: 'var(--color-foreground)',
          }}
        />
        <span id="header-search-hint" className="sr-only">
          Searches browser-preview entities only, not the saved case records.
        </span>
        {searchQuery && (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => { setSearchQuery(''); searchInputRef.current?.focus(); }}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-surface-3 hover:text-foreground"
            aria-label="Clear entity search"
          >
            <X size={13} />
          </button>
        )}
        {searchOpen && searchQuery.trim() && (
          <div
            id="header-entity-search-results"
            className="absolute left-0 right-0 top-full z-[100] mt-1 max-h-80 overflow-y-auto rounded-lg border shadow-xl"
            role="listbox"
            aria-label="Browser preview entity results"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            <div className="border-b px-3 py-2 text-[10px] font-semibold uppercase tracking-wider" style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-foreground)' }}>
              Browser preview · Current case
            </div>
            {searchResults.length ? searchResults.map((entity) => (
              <button
                key={`${entity.id}-${entity.type}`}
                type="button"
                role="option"
                aria-selected="false"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => openEntity(entity)}
                className="flex w-full items-start justify-between gap-3 px-3 py-2.5 text-left text-xs hover:bg-surface-2"
              >
                <span className="break-all font-medium text-foreground">{entity.value}</span>
                <span className="shrink-0 text-muted-foreground">{entity.type}</span>
              </button>
            )) : (
              <p className="px-3 py-3 text-xs text-muted-foreground">
                {currentEntities.length
                  ? 'No matching preview entities found.'
                  : 'No preview entities are available for this case yet.'}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Workspace actions */}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => navigate('/cases?new=1')}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition hover:opacity-90"
          style={{ background: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}
        >
          <Plus size={14} />
          <span className="hidden sm:inline">New case</span>
        </button>

        <div
          className="hidden items-center gap-2 rounded-md border px-2 py-1.5 md:flex"
          style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
        >
          <div
            className="flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold"
            style={{ background: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}
          >
            {(user?.fullName ?? user?.email ?? 'U').charAt(0).toUpperCase()}
          </div>
          <div className="max-w-36 min-w-0 leading-tight">
            <div className="truncate text-xs font-medium" style={{ color: 'var(--color-foreground)' }}>
              {user?.fullName || user?.email?.split('@')[0] || 'Investigator'}
            </div>
            <div className="truncate text-[10px]" style={{ color: 'var(--color-muted-foreground)' }}>
              {user?.email ?? ''}
            </div>
          </div>
        </div>
      </div>

      {editDialogOpen && activeCase && (
        <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/70 p-4" role="presentation">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-case-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border p-5 shadow-2xl"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 id="edit-case-title" className="text-lg font-semibold text-foreground">Edit Case Details</h2>
                <p className="mt-1 text-xs text-muted-foreground">Changes are saved to the case record.</p>
              </div>
              <button type="button" onClick={() => setEditDialogOpen(false)} className="rounded p-2 text-muted-foreground hover:bg-surface-2" aria-label="Close edit case dialog">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveCase} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="text-xs text-muted-foreground">
                Case name
                <input required value={caseForm.case_name} onChange={(event) => setCaseForm((form) => ({ ...form, case_name: event.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm text-foreground outline-none" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }} />
              </label>
              <label className="text-xs text-muted-foreground">
                Case number
                <input value={caseForm.case_number} onChange={(event) => setCaseForm((form) => ({ ...form, case_number: event.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm text-foreground outline-none" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }} />
              </label>
              <label className="text-xs text-muted-foreground">
                Lead investigator
                <input required value={caseForm.investigator} onChange={(event) => setCaseForm((form) => ({ ...form, investigator: event.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm text-foreground outline-none" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }} />
              </label>
              <label className="text-xs text-muted-foreground">
                Investigation type
                <input value={caseForm.case_type} onChange={(event) => setCaseForm((form) => ({ ...form, case_type: event.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm text-foreground outline-none" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }} />
              </label>
              <label className="text-xs text-muted-foreground">
                Status
                <select value={caseForm.status} onChange={(event) => setCaseForm((form) => ({ ...form, status: event.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm text-foreground outline-none" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}>
                  {['Open', 'In progress', 'Closed'].map((status) => <option key={status}>{status}</option>)}
                </select>
              </label>
              <label className="text-xs text-muted-foreground">
                Priority
                <select value={caseForm.priority} onChange={(event) => setCaseForm((form) => ({ ...form, priority: event.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm text-foreground outline-none" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}>
                  {['low', 'medium', 'high', 'critical'].map((priority) => <option key={priority} value={priority}>{priority}</option>)}
                </select>
              </label>
              <label className="text-xs text-muted-foreground">
                Classification
                <input value={caseForm.classification} onChange={(event) => setCaseForm((form) => ({ ...form, classification: event.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm text-foreground outline-none" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }} />
              </label>
              <label className="text-xs text-muted-foreground sm:col-span-2">
                Description
                <textarea rows={3} value={caseForm.description} onChange={(event) => setCaseForm((form) => ({ ...form, description: event.target.value }))} className="mt-1 w-full resize-y rounded-lg border px-3 py-2 text-sm text-foreground outline-none" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }} />
              </label>
              {caseActionError && <p role="alert" className="text-xs text-red-400 sm:col-span-2">{caseActionError}</p>}
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button type="button" onClick={() => setEditDialogOpen(false)} className="rounded-lg border px-3 py-2 text-xs text-muted-foreground" style={{ borderColor: 'var(--color-border)' }}>Cancel</button>
                <button type="submit" disabled={savingCase} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-black disabled:opacity-50" style={{ background: 'var(--color-gold)' }}>
                  {savingCase ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save Details
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {deleteDialogOpen && activeCase && (
        <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/70 p-4" role="presentation">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-case-title"
            className="w-full max-w-md rounded-xl border p-5 shadow-2xl"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            <h2 id="delete-case-title" className="text-lg font-semibold text-foreground">Delete this case?</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              “{activeCase.case_name}” will be permanently deleted from the case workspace. This action cannot be undone.
            </p>
            {caseActionError && <p role="alert" className="mt-3 text-xs text-red-400">{caseActionError}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={savingCase} onClick={() => setDeleteDialogOpen(false)} className="rounded-lg border px-3 py-2 text-xs text-muted-foreground disabled:opacity-50" style={{ borderColor: 'var(--color-border)' }}>Cancel</button>
              <button type="button" disabled={savingCase} onClick={() => void handleDeleteCase()} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {savingCase ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} Delete Case
              </button>
            </div>
          </section>
        </div>
      )}
    </header>
  );
}

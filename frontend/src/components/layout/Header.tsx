import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Bell, ShieldCheck, Plus, MoreVertical, Pencil, Trash2, X, Save, Loader2 } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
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
  const { theme, setTheme } = useTheme();
  const { user } = useAuth();
  const { activeCase, updateCaseDetails, deleteCase } = useCases();
  const { results, resetCase } = useForensics();
  const { notify } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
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

  const isLight = theme === 'light';

  const themes = [
    { value: 'light' as const, label: 'Light' },
    { value: 'dark' as const, label: 'Dark' },
    { value: 'cyber' as const, label: 'Cyber' },
  ];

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
        background: isLight ? '#ffffff' : 'var(--color-surface)',
        borderBottom: `1px solid ${isLight ? '#e5e7eb' : 'var(--color-border-subtle)'}`,
      }}
    >
      {/* Active Case Breadcrumb */}
      <div className="relative flex items-center gap-2 text-xs flex-shrink-0">
        <span style={{ color: '#6b7280' }}>CASE</span>
        <span
          className="font-semibold"
          style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}
        >
          {activeCase
            ? activeCase.case_number || activeCase.case_name
            : 'No case selected'}
        </span>
        {activeCase && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setCaseMenuOpen((open) => !open)}
              className="rounded p-1 text-muted-foreground transition hover:bg-surface-2 hover:text-foreground"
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
                  <Pencil size={13} /> Edit Case Details
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setCaseMenuOpen(false); setCaseActionError(null); setDeleteDialogOpen(true); }}
                  className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-xs text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 size={13} /> Delete Case
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Search bar */}
      <div className="flex-1 max-w-lg mx-auto relative">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2"
          style={{ color: '#6b7280' }}
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          onFocus={() => setSearchOpen(true)}
          onBlur={() => setSearchOpen(false)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && searchResults[0]) openEntity(searchResults[0]);
            if (event.key === 'Escape') setSearchOpen(false);
          }}
          placeholder={activeCase ? 'Search IPs, emails, and names in this case...' : 'Select a case to search entities'}
          aria-label="Search current case entities"
          aria-expanded={searchOpen && searchQuery.trim().length > 0}
          aria-controls="header-entity-search-results"
          className="w-full pl-9 pr-10 py-1.5 rounded-lg text-xs outline-none transition"
          style={{
            background: isLight ? '#f3f4f6' : 'var(--color-surface-2)',
            border: `1px solid var(--color-border)`,
            color: isLight ? '#374151' : 'var(--color-foreground)',
          }}
        />
        <span
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] px-1.5 py-0.5 rounded"
          style={{
            background: isLight ? '#e5e7eb' : 'var(--color-surface-3)',
            color: '#6b7280',
          }}
        >
          ⌘K
        </span>
        {searchOpen && searchQuery.trim() && (
          <div
            id="header-entity-search-results"
            className="absolute left-0 right-0 top-full z-[100] mt-1 max-h-80 overflow-y-auto rounded-lg border shadow-xl"
            role="listbox"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            {searchResults.length ? searchResults.map((entity) => (
              <button
                key={`${entity.id}-${entity.type}`}
                type="button"
                role="option"
                aria-selected="false"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => openEntity(entity)}
                className="flex w-full items-start justify-between gap-3 px-3 py-2 text-left text-xs hover:bg-surface-2"
              >
                <span className="break-all font-medium text-foreground">{entity.value}</span>
                <span className="shrink-0 text-muted-foreground">{entity.type}</span>
              </button>
            )) : (
              <p className="px-3 py-3 text-xs text-muted-foreground">
                {currentEntities.length
                  ? 'No matching IP, email, or name found.'
                  : 'No extracted entities are saved for this case yet.'}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Right section */}
      <div className="flex items-center gap-3 ml-auto">
        <button
          type="button"
          onClick={() => navigate('/cases?new=1')}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition hover:opacity-80"
          style={{ background: 'var(--color-gold)', color: '#111111' }}
        >
          <Plus size={14} />
          New Case
        </button>

        <div
          className="hidden md:flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md"
          style={{ color: 'var(--color-success)' }}
        >
          <ShieldCheck size={13} />
          <span>Secure session</span>
        </div>

        {/* Theme toggle */}
        <div
          className="flex items-center rounded-lg overflow-hidden p-0.5"
          style={{
            background: isLight ? '#f3f4f6' : 'var(--color-surface-2)',
            border: `1px solid var(--color-border)`,
          }}
        >
          {themes.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => setTheme(t.value)}
              className="px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer"
              style={{
                background: theme === t.value ? 'var(--color-gold)' : 'transparent',
                color: theme === t.value ? '#111111' : '#6b7280',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Notifications */}
        <button
          type="button"
          className="p-2 rounded-lg transition hover:opacity-80"
          style={{ color: '#6b7280' }}
          aria-label="Notifications"
        >
          <Bell size={16} />
        </button>

        {/* User badge */}
        <div
          className="flex items-center gap-2 px-2.5 py-1 rounded-lg"
          style={{
            background: isLight ? '#f3f4f6' : 'var(--color-surface-2)',
            border: `1px solid var(--color-border)`,
          }}
        >
          <div
            className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold"
            style={{ background: 'var(--color-gold)', color: '#111111' }}
          >
            {(user?.fullName ?? user?.email ?? 'U').charAt(0).toUpperCase()}
          </div>
          <div className="hidden sm:block leading-tight">
            <div
              className="text-xs font-medium"
              style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}
            >
              {user?.fullName || user?.email?.split('@')[0] || 'Investigator'}
            </div>
            <div className="text-[10px]" style={{ color: '#6b7280' }}>
              Lead analyst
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
                <p className="mt-1 text-xs text-muted-foreground">Updates are stored in this browser.</p>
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
              “{activeCase.case_name}” and its local evidence records and analysis will be permanently removed from this browser.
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

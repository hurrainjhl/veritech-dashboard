import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  FolderPlus,
  FolderOpen,
  User,
  FileText,
  AlertCircle,
  ArrowRight,
  Plus,
  Loader2,
  Shield,
  Calendar,
  Pencil,
  Trash2,
  X,
  Save,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCases } from '../context/CaseContext';
import { useForensics } from '../context/ForensicsContext';
import { useToast } from '../context/ToastContext';
import { createCase, type CaseRow } from '../lib/db';

function getCaseStatusStyle(status: string): React.CSSProperties {
  const normalized = status.trim().toLowerCase();
  if (normalized === 'closed' || normalized === 'completed') {
    return { background: 'var(--color-surface-2)', color: 'var(--color-muted-foreground)' };
  }
  if (normalized === 'in progress' || normalized === 'processing') {
    return { background: 'rgba(59, 130, 246, 0.12)', color: 'var(--color-info)' };
  }
  if (normalized === 'open') {
    return { background: 'var(--color-gold-dim)', color: 'var(--color-gold)' };
  }
  return { background: 'var(--color-surface-2)', color: 'var(--color-muted-foreground)' };
}

const CASE_TYPES = [
  { value: 'Financial Fraud', label: 'Financial Fraud' },
  { value: 'Cyber Crime', label: 'Cyber Crime' },
  { value: 'Data Breach', label: 'Data Breach' },
  { value: 'Identity Theft', label: 'Identity Theft' },
  { value: 'Insider Threat', label: 'Insider Threat' },
  { value: 'Other', label: 'Other' },
];

export function Cases() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const {
    cases,
    activeCase,
    loading: listLoading,
    error: listError,
    registerCreatedCase,
    setActiveCaseId,
    updateCaseDetails,
    deleteCase,
  } = useCases();
  const { resetCase } = useForensics();
  const { notify } = useToast();

  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [editingCase, setEditingCase] = useState<CaseRow | null>(null);
  const [editForm, setEditForm] = useState({ case_name: '', description: '' });
  const [editError, setEditError] = useState<string | null>(null);
  const [deletingCase, setDeletingCase] = useState<CaseRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [savingAction, setSavingAction] = useState(false);

  const [formData, setFormData] = useState({
    case_name: '',
    investigator: user?.fullName || user?.email?.split('@')[0] || '',
    case_type: 'Financial Fraud',
    priority: 'high',
    status: 'Open',
    classification: 'Restricted - Level 2',
    description: '',
  });

  useEffect(() => {
    if (searchParams.get('new') === '1') setShowForm(true);
  }, [searchParams]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      const created = await createCase({
        case_name: formData.case_name,
        investigator: formData.investigator,
        case_type: formData.case_type,
        status: formData.status,
        priority: formData.priority,
        classification: formData.classification,
        description: formData.description,
      });

      resetCase(created.id);
      registerCreatedCase(created);
      notify(`Case ${created.case_name} created successfully.`, 'success');
      navigate(`/cases/${created.id}/evidence`);
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error
          ? err.message
        : 'Failed to create the case.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openEditDialog = (caseRow: CaseRow) => {
    setEditingCase(caseRow);
    setEditForm({
      case_name: caseRow.case_name,
      description: caseRow.description ?? '',
    });
    setEditError(null);
  };

  const handleSaveCase = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingCase) return;

    setSavingAction(true);
    setEditError(null);
    try {
      await updateCaseDetails(editingCase.id, {
        case_name: editForm.case_name,
        description: editForm.description,
      });
      notify('Case details updated.', 'info');
      setEditingCase(null);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unable to update case details.';
      setEditError(message);
      notify(message, 'error');
    } finally {
      setSavingAction(false);
    }
  };

  const handleDeleteCase = async () => {
    if (!deletingCase) return;

    const wasActive = activeCase?.id === deletingCase.id;
    setSavingAction(true);
    setDeleteError(null);
    try {
      await deleteCase(deletingCase.id);
      resetCase(deletingCase.id, false);
      notify(`Case ${deletingCase.case_name} deleted.`, 'warning');
      setDeletingCase(null);
      if (wasActive) navigate('/');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unable to delete this case.';
      setDeleteError(message);
      notify(message, 'error');
    } finally {
      setSavingAction(false);
    }
  };

  const cardStyle = {
    background: 'var(--color-surface)',
    border: `1px solid var(--color-border)`,
  };

  const inputStyle = {
    background: 'var(--color-surface-2)',
    border: `1px solid var(--color-border)`,
    color: 'var(--color-foreground)',
  };

  return (
    <div className="space-y-6 animate-fadein">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{ color: 'var(--color-foreground)' }}
          >
            Investigation cases
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--color-muted-foreground)' }}>
            Create and manage investigation cases. Each case keeps its evidence and analysis organized.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer"
          style={{
            background: 'var(--color-gold)',
            color: 'var(--color-primary-foreground)',
          }}
        >
          {showForm ? <X size={15} /> : <Plus size={15} />}
          {showForm ? 'Cancel' : 'Create case'}
        </button>
      </div>

      {/* Create New Case Form */}
      {showForm && (
        <div className="rounded-xl p-6 shadow-sm" style={cardStyle}>
          <div className="flex items-center justify-between pb-4 mb-5 border-b border-border">
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center"
                style={{ background: 'var(--color-gold-dim)', color: 'var(--color-gold)' }}
              >
                <FolderPlus size={16} />
              </div>
              <div>
                <h2
                  className="text-sm font-semibold"
                  style={{ color: 'var(--color-foreground)' }}
                >
                  Create New Case
                </h2>
                <p className="text-xs" style={{ color: 'var(--color-muted-foreground)' }}>
                  Creates a case record and opens its Evidence Workspace.
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Case Name */}
              <div>
                <label
                  htmlFor="case_name"
                  className="block text-xs font-semibold mb-1.5"
                  style={{ color: 'var(--color-muted-foreground)' }}
                >
                  Case Name *
                </label>
                <div className="relative">
                  <FileText
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--color-muted-foreground)' }}
                  />
                  <input
                    id="case_name"
                    name="case_name"
                    type="text"
                    required
                    value={formData.case_name}
                    onChange={handleChange}
                    placeholder="e.g., Operation Glasshouse"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg text-sm outline-none focus:ring-2 focus:ring-amber-400/50"
                    style={inputStyle}
                  />
                </div>
              </div>

              {/* Lead Investigator */}
              <div>
                <label
                  htmlFor="investigator"
                  className="block text-xs font-semibold mb-1.5"
                  style={{ color: 'var(--color-muted-foreground)' }}
                >
                  Lead Investigator *
                </label>
                <div className="relative">
                  <User
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--color-muted-foreground)' }}
                  />
                  <input
                    id="investigator"
                    name="investigator"
                    type="text"
                    required
                    value={formData.investigator}
                    onChange={handleChange}
                    placeholder="e.g., Maya Reynolds"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg text-sm outline-none focus:ring-2 focus:ring-amber-400/50"
                    style={inputStyle}
                  />
                </div>
              </div>

              {/* Case Type */}
              <div>
                <label
                  htmlFor="case_type"
                  className="block text-xs font-semibold mb-1.5"
                  style={{ color: 'var(--color-muted-foreground)' }}
                >
                  Investigation Type *
                </label>
                <select
                  id="case_type"
                  name="case_type"
                  value={formData.case_type}
                  onChange={handleChange}
                  className="w-full px-3 py-2.5 rounded-lg text-sm outline-none cursor-pointer"
                  style={inputStyle}
                >
                  {CASE_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Priority & Classification */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="priority"
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: 'var(--color-muted-foreground)' }}
                  >
                    Priority
                  </label>
                  <select
                    id="priority"
                    name="priority"
                    value={formData.priority}
                    onChange={handleChange}
                    className="w-full px-3 py-2.5 rounded-lg text-sm outline-none cursor-pointer"
                    style={inputStyle}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="status"
                    className="block text-xs font-semibold mb-1.5"
                    style={{ color: 'var(--color-muted-foreground)' }}
                  >
                    Status
                  </label>
                  <select
                    id="status"
                    name="status"
                    value={formData.status}
                    onChange={handleChange}
                    className="w-full px-3 py-2.5 rounded-lg text-sm outline-none cursor-pointer"
                    style={inputStyle}
                  >
                    <option value="Open">Open</option>
                    <option value="In progress">In progress</option>
                    <option value="Closed">Closed</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Classification & Description */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <label
                  htmlFor="classification"
                  className="block text-xs font-semibold mb-1.5"
                  style={{ color: 'var(--color-muted-foreground)' }}
                >
                  Classification
                </label>
                <div className="relative">
                  <Shield
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--color-muted-foreground)' }}
                  />
                  <input
                    id="classification"
                    name="classification"
                    type="text"
                    value={formData.classification}
                    onChange={handleChange}
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg text-sm outline-none"
                    style={inputStyle}
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="description"
                  className="block text-xs font-semibold mb-1.5"
                  style={{ color: 'var(--color-muted-foreground)' }}
                >
                  Case Summary (optional)
                </label>
                <input
                  id="description"
                  name="description"
                  type="text"
                  value={formData.description}
                  onChange={handleChange}
                  placeholder="Initial scope, target accounts, or seizure reference..."
                  className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                  style={inputStyle}
                />
              </div>
            </div>

            {submitError && (
              <div
                className="px-4 py-3 rounded-lg text-xs flex items-start gap-2"
                style={{
                  background: 'var(--color-surface-2)',
                  color: 'var(--color-danger)',
                  border: '1px solid var(--color-danger)',
                }}
              >
                <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-border">
              {cases.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
                  style={{
                    background: 'transparent',
                    border: `1px solid var(--color-border)`,
                    color: 'var(--color-muted-foreground)',
                  }}
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                style={{
                  background: 'var(--color-gold)',
                  color: 'var(--color-primary-foreground)',
                }}
              >
                {submitting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Creating case...</span>
                  </>
                ) : (
                  <>
                    <FolderPlus size={14} />
                    <span>Create Case</span>
                    <ArrowRight size={14} />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Saved case records */}
      <div className="rounded-xl p-6" style={cardStyle}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <h2
              className="text-sm font-semibold"
              style={{ color: 'var(--color-foreground)' }}
            >
              Case records
            </h2>
            <span
              className="text-[11px] font-medium px-2 py-0.5 rounded"
              style={{ background: 'var(--color-surface-2)', color: 'var(--color-muted-foreground)' }}
            >
              {cases.length} total
            </span>
          </div>
        </div>

        {listError && (
          <div
            className="mb-4 px-4 py-3 rounded-lg text-xs flex items-start gap-2"
            style={{
              background: 'var(--color-surface-2)',
              color: 'var(--color-danger)',
              border: '1px solid var(--color-danger)',
            }}
          >
            <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
            <span>{listError}</span>
          </div>
        )}

        {listLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--color-muted-foreground)' }}>
            <Loader2 size={16} className="animate-spin" />
            <span>Loading cases…</span>
          </div>
        ) : cases.length === 0 ? (
          <div className="py-12 text-center">
            <FolderOpen size={32} className="mx-auto mb-3 opacity-40" style={{ color: 'var(--color-muted-foreground)' }} />
            <div
              className="text-sm font-medium"
              style={{ color: 'var(--color-foreground)' }}
            >
              No cases yet
            </div>
            <p className="text-xs mt-1 max-w-md mx-auto" style={{ color: 'var(--color-muted-foreground)' }}>
              Your workspace starts empty. Create your first investigation case above to start uploading evidence.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs" aria-label="Investigation cases">
              <thead>
                <tr className="border-b border-border text-[10px] uppercase tracking-wider" style={{ color: 'var(--color-muted-foreground)' }}>
                  <th className="py-2.5 pr-4 font-semibold">Case name</th>
                  <th className="py-2.5 pr-4 font-semibold">Case reference</th>
                  <th className="py-2.5 pr-4 font-semibold">Type</th>
                  <th className="py-2.5 pr-4 font-semibold">Investigator</th>
                  <th className="py-2.5 pr-4 font-semibold">Date created</th>
                  <th className="py-2.5 pr-4 font-semibold">Status</th>
                  <th className="py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {cases.map((c) => (
                  <tr key={c.id} className="hover:bg-surface-2/60 transition">
                    <td className="py-3 pr-4">
                      <div
                        className="font-semibold text-sm"
                        style={{ color: 'var(--color-foreground)' }}
                      >
                        {c.case_name}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="font-mono text-[11px]" style={{ color: 'var(--color-muted-foreground)' }}>{c.id}</div>
                      {c.case_number && (
                        <div className="font-mono text-[10px]" style={{ color: 'var(--color-muted-foreground)' }}>{c.case_number}</div>
                      )}
                    </td>
                    <td className="py-3 pr-4" style={{ color: 'var(--color-muted-foreground)' }}>
                      {c.case_type}
                    </td>
                    <td className="py-3 pr-4" style={{ color: 'var(--color-muted-foreground)' }}>
                      {c.investigator}
                    </td>
                    <td className="py-3 pr-4" style={{ color: 'var(--color-muted-foreground)' }}>
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={12} />
                        {new Date(c.created_at).toLocaleDateString()}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium"
                        style={getCaseStatusStyle(c.status)}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-current" />
                        {c.status}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveCaseId(c.id);
                            navigate(`/cases/${c.id}`);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer"
                          style={{
                            background: 'var(--color-gold)',
                            color: 'var(--color-primary-foreground)',
                          }}
                        >
                          Open dashboard
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveCaseId(c.id);
                            navigate(`/cases/${c.id}/evidence`);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer"
                          style={{
                            background: 'var(--color-surface-2)',
                            border: `1px solid var(--color-border)`,
                            color: 'var(--color-foreground)',
                          }}
                        >
                          Evidence workspace
                          <ArrowRight size={12} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${c.case_name}`}
                          title="Edit case"
                          onClick={() => openEditDialog(c)}
                          className="inline-flex items-center justify-center rounded-lg border p-2 transition hover:bg-surface-2"
                          style={{ borderColor: 'var(--color-border)', color: 'var(--color-foreground)' }}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${c.case_name}`}
                          title="Delete case"
                          onClick={() => {
                            setDeletingCase(c);
                            setDeleteError(null);
                          }}
                          className="inline-flex items-center justify-center rounded-lg border p-2 text-red-400 transition hover:bg-red-500/10"
                          style={{ borderColor: 'var(--color-border)' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editingCase && (
        <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/70 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-case-title"
            className="w-full max-w-lg rounded-xl border p-5 shadow-2xl"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 id="edit-case-title" className="text-lg font-semibold text-foreground">Edit Case</h2>
                <p className="mt-1 text-xs text-muted-foreground">Changes are saved to the case record.</p>
              </div>
              <button
                type="button"
                aria-label="Close edit case dialog"
                onClick={() => setEditingCase(null)}
                className="rounded p-2 text-muted-foreground hover:bg-surface-2"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveCase} className="space-y-4">
              <label className="block text-xs font-medium text-muted-foreground">
                Case Name
                <input
                  autoFocus
                  required
                  value={editForm.case_name}
                  onChange={(event) => setEditForm((form) => ({ ...form, case_name: event.target.value }))}
                  className="mt-1 w-full rounded-lg border px-3 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-amber-400/50"
                  style={inputStyle}
                />
              </label>
              <label className="block text-xs font-medium text-muted-foreground">
                Case Description / Details
                <textarea
                  rows={4}
                  value={editForm.description}
                  onChange={(event) => setEditForm((form) => ({ ...form, description: event.target.value }))}
                  className="mt-1 w-full resize-y rounded-lg border px-3 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-amber-400/50"
                  style={inputStyle}
                />
              </label>
              {editError && <p role="alert" className="text-xs text-danger">{editError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={savingAction}
                  onClick={() => setEditingCase(null)}
                  className="rounded-lg border px-3 py-2 text-xs text-muted-foreground disabled:opacity-50"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAction}
                  className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50"
                  style={{ background: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}
                >
                  {savingAction ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                  Save changes
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {deletingCase && (
        <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/70 p-4">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-case-title"
            className="w-full max-w-md rounded-xl border p-5 shadow-2xl"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            <h2 id="delete-case-title" className="text-lg font-semibold text-foreground">Delete case?</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Delete “{deletingCase.case_name}” from the case workspace? This action cannot be undone.
            </p>
            {deleteError && <p role="alert" className="mt-3 text-xs text-danger">{deleteError}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={savingAction}
                onClick={() => setDeletingCase(null)}
                className="rounded-lg border px-3 py-2 text-xs text-muted-foreground disabled:opacity-50"
                style={{ borderColor: 'var(--color-border)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingAction}
                onClick={() => void handleDeleteCase()}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50"
                style={{ background: 'var(--color-danger)', color: '#ffffff' }}
              >
                {savingAction ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                Delete case
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

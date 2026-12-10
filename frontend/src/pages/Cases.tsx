import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCases } from '../context/CaseContext';
import { useTheme } from '../context/ThemeContext';
import { createCase } from '../lib/db';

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
  const { user } = useAuth();
  const { theme } = useTheme();
  const { cases, loading: listLoading, error: listError, registerCreatedCase, setActiveCaseId } =
    useCases();

  const isLight = theme === 'light';
  const [showForm, setShowForm] = useState(cases.length === 0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    case_name: '',
    investigator: user?.fullName || user?.email?.split('@')[0] || '',
    case_type: 'Financial Fraud',
    priority: 'high',
    status: 'Open',
    classification: 'Restricted - Level 2',
    description: '',
  });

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
        user_id: user.id,
        case_name: formData.case_name,
        investigator: formData.investigator,
        case_type: formData.case_type,
        status: formData.status,
        priority: formData.priority,
        classification: formData.classification,
        description: formData.description,
      });

      registerCreatedCase(created);
      navigate(`/cases/${created.id}/evidence`);
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Failed to create case in InsForge. Ensure your InsForge backend and cases table are active.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const cardStyle = {
    background: isLight ? '#ffffff' : 'var(--color-surface)',
    border: `1px solid var(--color-border)`,
  };

  const inputStyle = {
    background: isLight ? '#f9fafb' : 'var(--color-surface-2)',
    border: `1px solid var(--color-border)`,
    color: isLight ? '#111827' : 'var(--color-foreground)',
  };

  return (
    <div className="space-y-6 animate-fadein">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}
          >
            Investigation cases
          </h1>
          <p className="text-xs mt-1" style={{ color: '#6b7280' }}>
            Create a case workspace in InsForge to ingest evidence and build a chain of custody.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer"
          style={{
            background: 'var(--color-gold)',
            color: '#111111',
          }}
        >
          <Plus size={15} />
          {showForm ? 'Hide Create Form' : 'Create New Case'}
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
                  style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}
                >
                  Create New Case
                </h2>
                <p className="text-xs" style={{ color: '#6b7280' }}>
                  Inserts a new investigation record into InsForge `cases` and opens the Evidence Workspace.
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
                  style={{ color: isLight ? '#374151' : '#d1d5db' }}
                >
                  Case Name *
                </label>
                <div className="relative">
                  <FileText
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: '#6b7280' }}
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
                  style={{ color: isLight ? '#374151' : '#d1d5db' }}
                >
                  Lead Investigator *
                </label>
                <div className="relative">
                  <User
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: '#6b7280' }}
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
                  style={{ color: isLight ? '#374151' : '#d1d5db' }}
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
                    style={{ color: isLight ? '#374151' : '#d1d5db' }}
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
                    style={{ color: isLight ? '#374151' : '#d1d5db' }}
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
                  style={{ color: isLight ? '#374151' : '#d1d5db' }}
                >
                  Classification
                </label>
                <div className="relative">
                  <Shield
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: '#6b7280' }}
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
                  style={{ color: isLight ? '#374151' : '#d1d5db' }}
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
                  background: 'rgba(239,68,68,0.1)',
                  color: '#ef4444',
                  border: '1px solid rgba(239,68,68,0.25)',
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
                    color: '#6b7280',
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
                  color: '#111111',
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
                    <span>Create Case & Upload Evidence</span>
                    <ArrowRight size={14} />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Existing Cases List (from InsForge DB — empty until created) */}
      <div className="rounded-xl p-6" style={cardStyle}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <h2
              className="text-sm font-semibold"
              style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}
            >
              Your cases
            </h2>
            <span
              className="text-[11px] font-medium px-2 py-0.5 rounded"
              style={{ background: 'var(--color-surface-2)', color: '#6b7280' }}
            >
              {cases.length} total
            </span>
          </div>
        </div>

        {listError && (
          <div
            className="mb-4 px-4 py-3 rounded-lg text-xs flex items-start gap-2"
            style={{
              background: 'rgba(239,68,68,0.1)',
              color: '#ef4444',
              border: '1px solid rgba(239,68,68,0.25)',
            }}
          >
            <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
            <span>{listError}</span>
          </div>
        )}

        {listLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs" style={{ color: '#6b7280' }}>
            <Loader2 size={16} className="animate-spin" />
            <span>Loading cases from InsForge...</span>
          </div>
        ) : cases.length === 0 ? (
          <div className="py-12 text-center">
            <FolderOpen size={32} className="mx-auto mb-3 opacity-40" style={{ color: '#6b7280' }} />
            <div
              className="text-sm font-medium"
              style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}
            >
              No cases yet
            </div>
            <p className="text-xs mt-1 max-w-md mx-auto" style={{ color: '#6b7280' }}>
              Your workspace starts empty. Create your first investigation case above to start uploading evidence.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[10px] uppercase tracking-wider" style={{ color: '#6b7280' }}>
                  <th className="py-2.5 pr-4 font-semibold">Case</th>
                  <th className="py-2.5 pr-4 font-semibold">Type</th>
                  <th className="py-2.5 pr-4 font-semibold">Lead Analyst</th>
                  <th className="py-2.5 pr-4 font-semibold">Opened</th>
                  <th className="py-2.5 pr-4 font-semibold">Status</th>
                  <th className="py-2.5 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {cases.map((c) => (
                  <tr key={c.id} className="hover:bg-surface-2/60 transition">
                    <td className="py-3 pr-4">
                      <div
                        className="font-semibold text-sm"
                        style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}
                      >
                        {c.case_name}
                      </div>
                      <div className="text-[11px] font-mono" style={{ color: '#6b7280' }}>
                        {c.case_number || c.id.slice(0, 8)}
                      </div>
                    </td>
                    <td className="py-3 pr-4" style={{ color: '#9ca3af' }}>
                      {c.case_type}
                    </td>
                    <td className="py-3 pr-4" style={{ color: '#9ca3af' }}>
                      {c.investigator}
                    </td>
                    <td className="py-3 pr-4" style={{ color: '#9ca3af' }}>
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={12} />
                        {new Date(c.created_at).toLocaleDateString()}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium"
                        style={{ background: 'var(--color-gold-dim)', color: 'var(--color-gold)' }}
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
                            color: '#0F172A',
                          }}
                        >
                          Dashboard
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveCaseId(c.id);
                            navigate(`/cases/${c.id}/evidence`);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer"
                          style={{
                            background: isLight ? '#f3f4f6' : 'var(--color-surface-2)',
                            border: `1px solid var(--color-border)`,
                            color: isLight ? '#111827' : 'var(--color-foreground)',
                          }}
                        >
                          Open evidence
                          <ArrowRight size={12} />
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
    </div>
  );
}

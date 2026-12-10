import { useState } from 'react';
import { CheckCircle2, AlertCircle, Sparkles, Loader2 } from 'lucide-react';
import { api } from '../../services/api';

interface ActiveLearningFeedbackProps {
  caseId: string;
}

const ENTITY_TYPES = [
  { value: 'person', label: 'Person' },
  { value: 'device', label: 'Device' },
  { value: 'transaction', label: 'Transaction' },
  { value: 'location', label: 'Location' },
  { value: 'account', label: 'Account' },
  { value: 'organization', label: 'Organization' },
];

export function ActiveLearningFeedback({ caseId }: ActiveLearningFeedbackProps) {
  const [entityType, setEntityType] = useState('person');
  const [entityName, setEntityName] = useState('');
  const [correctName, setCorrectName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleSubmitFeedback = async (action: 'confirm' | 'correct') => {
    if (!entityName.trim()) {
      setStatusMessage({ type: 'error', text: 'Please enter an Entity Name first.' });
      return;
    }
    if (action === 'correct' && !correctName.trim()) {
      setStatusMessage({ type: 'error', text: 'Please enter the Correct Name to apply a correction.' });
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);
    try {
      const res = await api.submitFeedback(caseId, {
        entity_type: entityType,
        entity_name: entityName.trim(),
        correct_name: correctName.trim() || undefined,
        action,
      });
      setStatusMessage({
        type: 'success',
        text: res?.message || `Feedback recorded (${action}).`,
      });
      if (action === 'correct') {
        setEntityName('');
        setCorrectName('');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit feedback.';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-[#0F172A] shadow-lg overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/70">
        <div className="flex items-center gap-2">
          <Sparkles size={14} style={{ color: '#F5B041' }} />
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Feedback</h2>
            <p className="text-[11px] text-slate-400">Active Learning Entity Validation</p>
          </div>
        </div>
      </div>

      {/* Form */}
      <div className="p-4 space-y-3">
        <div>
          <label
            htmlFor="al-entity-type"
            className="block text-[11px] font-medium text-slate-300 mb-1"
          >
            Entity Type
          </label>
          <select
            id="al-entity-type"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="w-full px-3 py-2 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-100 outline-none focus:border-[#F5B041]"
          >
            {ENTITY_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="al-entity-name"
            className="block text-[11px] font-medium text-slate-300 mb-1"
          >
            Entity Name
          </label>
          <input
            id="al-entity-name"
            type="text"
            value={entityName}
            onChange={(e) => setEntityName(e.target.value)}
            placeholder="e.g., Alice Vance"
            className="w-full px-3 py-2 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 outline-none focus:border-[#F5B041]"
          />
        </div>

        <div>
          <label
            htmlFor="al-correct-name"
            className="block text-[11px] font-medium text-slate-300 mb-1"
          >
            Correct Name
          </label>
          <input
            id="al-correct-name"
            type="text"
            value={correctName}
            onChange={(e) => setCorrectName(e.target.value)}
            placeholder="Optional corrected entity name"
            className="w-full px-3 py-2 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 outline-none focus:border-[#F5B041]"
          />
        </div>

        {statusMessage && (
          <div
            className={`flex items-start gap-2 rounded-lg px-3 py-2 text-[11px] border ${
              statusMessage.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-red-500/10 border-red-500/30 text-red-300'
            }`}
          >
            {statusMessage.type === 'success' ? (
              <CheckCircle2 size={13} className="mt-0.5 flex-shrink-0" />
            ) : (
              <AlertCircle size={13} className="mt-0.5 flex-shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmitFeedback('confirm')}
            className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: '#F5B041', color: '#0F172A' }}
          >
            {submitting ? <Loader2 size={13} className="animate-spin" /> : null}
            Confirm
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmitFeedback('correct')}
            className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-700 bg-slate-800 text-slate-100 hover:border-[#F5B041] hover:text-[#F5B041] transition disabled:opacity-50 cursor-pointer"
          >
            Correct
          </button>
        </div>
      </div>
    </section>
  );
}

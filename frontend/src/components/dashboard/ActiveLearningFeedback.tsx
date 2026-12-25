import { useState } from 'react';
import { CheckCircle2, AlertCircle, MessageSquareText, Loader2 } from 'lucide-react';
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
      setStatusMessage({ type: 'error', text: 'Enter the extracted value first.' });
      return;
    }
    if (action === 'correct' && !correctName.trim()) {
      setStatusMessage({ type: 'error', text: 'Enter the corrected value before submitting a correction.' });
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
    <section className="rounded-lg border shadow-sm overflow-hidden" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface-2)' }}>
        <div className="flex items-center gap-2">
          <MessageSquareText size={14} style={{ color: 'var(--color-gold)' }} />
          <div>
            <h2 className="text-sm font-semibold text-foreground">Analyst feedback</h2>
            <p className="text-[11px] text-muted-foreground">Review an extracted entity for this case</p>
          </div>
        </div>
      </div>

      {/* Form */}
      <div className="p-4 space-y-3">
        <div>
          <label
            htmlFor="al-entity-type"
            className="mb-1 block text-[11px] font-medium text-muted-foreground"
          >
            Entity Type
          </label>
          <select
            id="al-entity-type"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="w-full rounded-md border px-3 py-2 text-xs text-foreground outline-none focus:border-gold" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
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
            className="mb-1 block text-[11px] font-medium text-muted-foreground"
          >
            Extracted value
          </label>
          <input
            id="al-entity-name"
            type="text"
            value={entityName}
            onChange={(e) => setEntityName(e.target.value)}
            placeholder="Enter the extracted value"
            className="w-full rounded-md border px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-gold" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
          />
        </div>

        <div>
          <label
            htmlFor="al-correct-name"
            className="mb-1 block text-[11px] font-medium text-muted-foreground"
          >
            Corrected value
          </label>
          <input
            id="al-correct-name"
            type="text"
            value={correctName}
            onChange={(e) => setCorrectName(e.target.value)}
            placeholder="Enter the corrected value"
            className="w-full rounded-md border px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-gold" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
          />
        </div>

        {statusMessage && (
          <div
            role={statusMessage.type === 'success' ? 'status' : 'alert'}
            className="flex items-start gap-2 rounded-md border px-3 py-2 text-[11px]"
            style={{
              background: 'var(--color-surface-2)',
              borderColor: statusMessage.type === 'success' ? 'var(--color-success)' : 'var(--color-danger)',
              color: statusMessage.type === 'success' ? 'var(--color-success)' : 'var(--color-danger)',
            }}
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
            className="flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}
          >
            {submitting ? <Loader2 size={13} className="animate-spin" /> : null}
            Confirm
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmitFeedback('correct')}
            className="flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold text-foreground transition hover:border-gold hover:text-gold disabled:opacity-50 cursor-pointer" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
          >
            Correct
          </button>
        </div>
      </div>
    </section>
  );
}

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FileText, Loader2, Plus, RefreshCw } from 'lucide-react';
import { useCases } from '../context/CaseContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, type CaseNote } from '../services/api';

export function AnalystNotes() {
  const { id } = useParams<{ id: string }>();
  const { cases, activeCase, setActiveCaseId } = useCases();
  const { user } = useAuth();
  const { notify } = useToast();
  const caseId = id || activeCase?.id || '';
  const [notes, setNotes] = useState<CaseNote[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (id) setActiveCaseId(id); }, [id, setActiveCaseId]);

  const loadNotes = async () => {
    if (!caseId) { setNotes([]); return; }
    setLoading(true); setError(null);
    try { setNotes(await api.getCaseNotes(caseId)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to load case notes.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void loadNotes(); }, [caseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();
    if (!caseId || !content) return;
    setSaving(true);
    try {
      const created = await api.addCaseNote(caseId, content, user?.username || user?.email || 'Investigator');
      setNotes((current) => [...current, created]); setDraft('');
      notify('Analyst note saved to the case record.', 'success');
    } catch (err) { notify(err instanceof Error ? err.message : 'Unable to save note.', 'error'); }
    finally { setSaving(false); }
  };

  const selectedCase = cases.find((item) => item.id === caseId);
  return <div className="mx-auto max-w-5xl space-y-6 animate-fadein">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Investigation records</p><h1 className="mt-1 text-2xl font-semibold text-foreground">Analyst Notes</h1><p className="mt-1 text-sm text-muted-foreground">Record observations and investigative decisions against a case.</p></div>
      <button type="button" onClick={() => void loadNotes()} disabled={!caseId || loading} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium text-foreground" style={{ borderColor: 'var(--color-border)' }}><RefreshCw size={14}/> Refresh</button>
    </header>
    {!caseId ? <section className="rounded-xl border p-6" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}><h2 className="font-semibold text-foreground">Select an investigation</h2><p className="mt-1 text-sm text-muted-foreground">Choose a case to view or add its analyst notes.</p><div className="mt-4 grid gap-2 sm:grid-cols-2">{cases.map((item) => <Link key={item.id} to={`/cases/${item.id}/notes`} className="rounded-lg border p-3 text-sm text-foreground hover:border-[var(--color-gold)]" style={{ borderColor: 'var(--color-border)' }}><span className="font-medium">{item.case_name}</span><span className="mt-1 block text-xs text-muted-foreground">{item.case_number || item.id}</span></Link>)}</div></section> : <>
      <section className="rounded-xl border p-4" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}><div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Selected case</div><div className="mt-1 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-foreground">{selectedCase?.case_name || `Case ${caseId.slice(0, 8)}`}</h2><span className="font-mono text-xs text-muted-foreground">{selectedCase?.case_number || caseId}</span></div></section>
      <section className="rounded-xl border p-4 sm:p-5" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}><div className="mb-3 flex items-center gap-2"><Plus size={16} style={{ color: 'var(--color-gold)' }}/><h2 className="font-semibold text-foreground">Add an observation</h2></div><form onSubmit={saveNote} className="space-y-3"><textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={4} maxLength={10000} placeholder="Record an observation, lead, decision, or interpretation. Separate direct observations from hypotheses." className="w-full resize-y rounded-lg border p-3 text-sm text-foreground outline-none focus:border-[var(--color-gold)]" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}/><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{draft.length}/10,000 characters · Saved to the case record</span><button type="submit" disabled={!draft.trim() || saving} className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50" style={{ background: 'var(--color-gold)', color: '#171717' }}>{saving ? <Loader2 size={14} className="animate-spin"/> : <FileText size={14}/>} Save note</button></div></form></section>
      <section className="space-y-3"><div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-foreground">Case note history</h2><span className="text-xs text-muted-foreground">{notes.length} {notes.length === 1 ? 'entry' : 'entries'}</span></div>{loading ? <div className="rounded-xl border p-8 text-center text-sm text-muted-foreground" style={{ borderColor: 'var(--color-border)' }}><Loader2 className="mx-auto mb-2 animate-spin" size={18}/>Loading notes…</div> : error ? <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 p-4 text-sm text-red-400">{error}</div> : notes.length ? notes.slice().reverse().map((note) => <article key={note.id} className="rounded-xl border p-4" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold text-foreground">{note.author}</span><time className="text-xs text-muted-foreground">{new Date(note.created_at).toLocaleString()}</time></div><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-foreground">{note.content}</p></article>) : <div className="rounded-xl border border-dashed p-8 text-center" style={{ borderColor: 'var(--color-border)' }}><FileText className="mx-auto mb-2 text-muted-foreground" size={22}/><p className="text-sm font-medium text-foreground">No notes recorded yet</p><p className="mt-1 text-xs text-muted-foreground">Your first saved observation will appear here.</p></div>}</section>
    </>}
  </div>;
}

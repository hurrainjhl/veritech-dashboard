import { useState, useRef, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { Send, Bot, User, Cpu, Zap, AlertTriangle, Info } from 'lucide-react';
import { useForensics } from '../context/ForensicsContext';
import { useCases } from '../context/CaseContext';
import { askQuestion, checkOllamaStatus, type AnswerSource } from '../lib/chatEngine';
import type { ParsedResult } from '../lib/forensics';
import { API_BASE_URL } from '../services/api';

// ─── Types ────────────────────────────────────────────────────────────────────

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  source?: AnswerSource | 'backend';
}

async function askBackendQuestion(
  caseId: string,
  question: string,
  result: ParsedResult | null
): Promise<{ answer: string; model: string } | null> {
  const evidenceContext = result
    ? {
        evidence_files: [{
          source_file: result.fileName,
          summary: {
            summary: result.summary,
            risk_level: result.riskLevel,
            cross_case_alerts: result.crossCaseAlerts,
          },
          entities: result.entities,
          timeline: result.timeline,
        }],
      }
    : null;
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/cases/${encodeURIComponent(caseId)}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        include_context: true,
        evidence_context: evidenceContext,
      }),
    });
  } catch (error: unknown) {
    if (error instanceof TypeError) return null;
    throw error;
  }

  if (response.status === 404) return null;
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Backend chat failed (${response.status}): ${detail || response.statusText}`);
  }

  const body: unknown = await response.json();
  if (
    typeof body !== 'object'
    || body === null
    || !('answer' in body)
    || typeof body.answer !== 'string'
  ) {
    throw new Error('Backend chat returned an invalid response.');
  }

  return {
    answer: body.answer,
    model: 'model_used' in body && typeof body.model_used === 'string'
      ? body.model_used
      : 'Local backend LLM',
  };
}

// ─── Suggested questions (shown when chat is empty) ───────────────────────────

const SUGGESTIONS = [
  'What is the risk level of this case?',
  'List all IP addresses found.',
  'What email addresses were extracted?',
  'Are there any cross-case alerts?',
  'Show the case timeline.',
  'Were any crypto wallets detected?',
  'How many entities were extracted?',
  'List all phone numbers found.',
];

// ─── Source badge ─────────────────────────────────────────────────────────────

function SourceBadge({ source }: { source?: AnswerSource | 'backend' }) {
  if (!source) return null;
  if (source === 'backend') {
    return (
      <span
        className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded mt-1.5"
        style={{ background: 'rgba(34,197,94,0.12)', color: '#22c55e' }}
      >
        <Cpu size={9} /> Backend · local Ollama
      </span>
    );
  }
  if (source === 'ollama') {
    return (
      <span
        className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded mt-1.5"
        style={{ background: 'rgba(34,197,94,0.12)', color: '#22c55e' }}
      >
        <Cpu size={9} /> Ollama · llama3
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded mt-1.5"
      style={{ background: 'rgba(232,184,75,0.12)', color: '#e8b84b' }}
    >
      <Zap size={9} /> Local engine
    </span>
  );
}

// ─── Typing indicator ─────────────────────────────────────────────────────────

function TypingDots() {
  return (
    <div className="flex items-center gap-1.5 px-4 py-3">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="w-2 h-2 rounded-full"
          style={{
            background: 'var(--color-gold)',
            animation: `bounce 1s ${delay}ms ease-in-out infinite`,
          }}
        />
      ))}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function Chat() {
  const { id: routeId } = useParams<{ id: string }>();
  const { activeCase }  = useCases();
  const { getResult }   = useForensics();

  const caseId = routeId ?? activeCase?.id ?? 'offline-default';
  const result = getResult(caseId);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: result
        ? `Case loaded. I have context on **${result.entities.length} entities**, ${result.timeline.length} timeline events, and risk level **${result.riskLevel}**.\n\nAsk me anything about the evidence — IPs, emails, wallets, alerts, or the full summary.`
        : `No evidence processed yet for this case. Upload a file on the Dashboard first, then come back here to ask questions.`,
      timestamp: new Date().toISOString(),
    },
  ]);

  const [input, setInput]           = useState('');
  const [loading, setLoading]       = useState(false);
  const [ollamaOnline, setOllamaOnline] = useState<boolean | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef       = useRef<HTMLInputElement>(null);

  // ── Scroll to bottom on new message ──────────────────────────────────────
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // ── Check Ollama once on mount ────────────────────────────────────────────
  useEffect(() => {
    checkOllamaStatus().then(setOllamaOnline);
  }, []);

  // ── Send a message ────────────────────────────────────────────────────────
  const handleSend = useCallback(async (text: string) => {
    const q = text.trim();
    if (!q || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: q,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const backendAnswer = await askBackendQuestion(caseId, q, result);
      let answerText: string;
      let source: AnswerSource | 'backend';

      if (backendAnswer) {
        answerText = backendAnswer.answer;
        source = 'backend';
      } else {
        const answer = await askQuestion(q, result);
        answerText = answer.text;
        source = answer.source;

        if (answer.ollamaUnavailable && ollamaOnline !== false) {
          setOllamaOnline(false);
        }
      }

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: answerText,
        timestamp: new Date().toISOString(),
        source,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (error: unknown) {
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: error instanceof Error ? error.message : 'Chat request failed.',
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } finally {
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [caseId, loading, result, ollamaOnline]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void handleSend(input);
  };

  const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  const hasEvidence = !!result && result.entities.length > 0;

  return (
    <div
      className="flex flex-col animate-fadein"
      style={{ height: 'calc(100vh - 100px)' }}
    >
      {/* ── Header ── */}
      <div className="flex-shrink-0 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-foreground tracking-tight">AI Analyst Chat</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Ask questions about the evidence for Case #{caseId.slice(0, 8)}
          </p>
        </div>

        {/* Ollama status pill */}
        <div
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium self-start"
          style={{
            borderColor: ollamaOnline === true
              ? 'rgba(34,197,94,0.3)'
              : ollamaOnline === false
              ? 'rgba(232,184,75,0.3)'
              : 'var(--color-border)',
            background: ollamaOnline === true
              ? 'rgba(34,197,94,0.07)'
              : ollamaOnline === false
              ? 'rgba(232,184,75,0.07)'
              : 'transparent',
            color: ollamaOnline === true ? '#22c55e' : ollamaOnline === false ? '#e8b84b' : '#6b7280',
          }}
        >
          <Cpu size={13} />
          {ollamaOnline === null && 'Checking Ollama…'}
          {ollamaOnline === true  && 'Ollama online — using llama3'}
          {ollamaOnline === false && 'Ollama offline — using local engine'}
        </div>
      </div>

      {/* ── No-evidence notice ── */}
      {!hasEvidence && (
        <div
          className="flex-shrink-0 mb-4 rounded-xl px-4 py-3 flex items-start gap-3 text-sm border"
          style={{ background: 'rgba(232,184,75,0.06)', borderColor: 'rgba(232,184,75,0.25)' }}
        >
          <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" style={{ color: '#e8b84b' }} />
          <span style={{ color: '#e8b84b' }}>
            No evidence processed yet. Upload a file on the Dashboard and click "Process Evidence"
            — then the chat will have case context to answer your questions.
          </span>
        </div>
      )}

      {/* ── Ollama setup hint (shown when offline) ── */}
      {ollamaOnline === false && (
        <div
          className="flex-shrink-0 mb-4 rounded-xl px-4 py-3 flex items-start gap-3 text-xs border"
          style={{ background: 'rgba(59,130,246,0.05)', borderColor: 'rgba(59,130,246,0.2)' }}
        >
          <Info size={14} className="flex-shrink-0 mt-0.5" style={{ color: '#3b82f6' }} />
          <span style={{ color: '#93c5fd' }}>
            <span className="font-semibold">Want AI-powered answers?</span> Install Ollama and run:{' '}
            <code className="font-mono bg-black/20 px-1 rounded">OLLAMA_ORIGINS="*" ollama serve</code>
            {' '}then{' '}
            <code className="font-mono bg-black/20 px-1 rounded">ollama pull llama3</code>.
            The local keyword engine is active in the meantime.
          </span>
        </div>
      )}

      {/* ── Main chat area ── */}
      <div
        className="flex-1 flex flex-col rounded-xl border overflow-hidden"
        style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)', minHeight: 0 }}
      >
        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}
            >
              {/* Avatar */}
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0"
                style={{
                  background: msg.role === 'user' ? 'var(--color-gold)' : 'rgba(59,130,246,0.2)',
                  border: msg.role === 'assistant' ? '1px solid rgba(59,130,246,0.3)' : 'none',
                }}
              >
                {msg.role === 'user'
                  ? <User size={16} style={{ color: '#111' }} />
                  : <Bot size={16} style={{ color: '#93c5fd' }} />}
              </div>

              {/* Bubble */}
              <div className={`flex flex-col max-w-[75%] ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className="px-4 py-3 rounded-xl text-sm leading-relaxed whitespace-pre-wrap break-words"
                  style={
                    msg.role === 'user'
                      ? { background: 'var(--color-gold)', color: '#111', borderRadius: '18px 18px 4px 18px' }
                      : { background: 'var(--color-surface-2)', color: 'var(--color-foreground)', border: '1px solid var(--color-border)', borderRadius: '18px 18px 18px 4px' }
                  }
                >
                  {msg.content}
                </div>
                <div className="flex items-center gap-2 mt-1 px-1">
                  <span className="text-[10px] text-muted-foreground">{formatTime(msg.timestamp)}</span>
                  {msg.role === 'assistant' && <SourceBadge source={msg.source} />}
                </div>
              </div>
            </div>
          ))}

          {/* Typing indicator */}
          {loading && (
            <div className="flex gap-3">
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0"
                style={{ background: 'rgba(59,130,246,0.2)', border: '1px solid rgba(59,130,246,0.3)' }}
              >
                <Bot size={16} style={{ color: '#93c5fd' }} />
              </div>
              <div
                className="rounded-xl"
                style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)', borderRadius: '18px 18px 18px 4px' }}
              >
                <TypingDots />
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Suggestions (only shown before first user message and when evidence is loaded) */}
        {hasEvidence && messages.filter((m) => m.role === 'user').length === 0 && (
          <div
            className="flex-shrink-0 px-5 pb-4 border-t pt-3"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <p className="text-[11px] text-muted-foreground mb-2 uppercase tracking-wider font-semibold">
              Suggested questions
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void handleSend(s)}
                  disabled={loading}
                  className="text-xs px-3 py-1.5 rounded-full border transition-colors hover:opacity-80 disabled:opacity-40"
                  style={{
                    borderColor: 'rgba(232,184,75,0.3)',
                    color: 'var(--color-gold)',
                    background: 'rgba(232,184,75,0.06)',
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input */}
        <div
          className="flex-shrink-0 px-4 py-4 border-t"
          style={{ borderColor: 'var(--color-border)' }}
        >
          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={hasEvidence ? 'Ask about IPs, emails, risk level, timeline…' : 'Process evidence first to enable Q&A…'}
              disabled={loading}
              className="flex-1 px-4 py-2.5 rounded-xl text-sm outline-none transition-all disabled:opacity-50"
              style={{
                background: 'var(--color-surface-2)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-foreground)',
              }}
              onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(232,184,75,0.5)'; }}
              onBlur={(e)  => { e.currentTarget.style.borderColor = 'var(--color-border)'; }}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 transition-opacity hover:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed"
              style={{ background: 'var(--color-gold)' }}
              aria-label="Send"
            >
              <Send size={16} style={{ color: '#111' }} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

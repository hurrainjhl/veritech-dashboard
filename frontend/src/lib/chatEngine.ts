/**
 * VERITECH Chat Engine
 * ════════════════════
 * Provides Q&A over locally-parsed forensic case data.
 *
 * Strategy (tried in order):
 *
 *  1. Ollama  — POST http://localhost:11434/api/generate with llama3 (or
 *               whatever model is configured). The full case context is
 *               injected into the system prompt so the model can answer
 *               specific questions about the evidence.
 *
 *               To allow the browser to reach Ollama you must start it with:
 *                 OLLAMA_ORIGINS="*" ollama serve
 *               or on Windows (PowerShell):
 *                 $env:OLLAMA_ORIGINS="*"; ollama serve
 *               Without this header Ollama returns a CORS error and we fall
 *               through to strategy 2 automatically.
 *
 *  2. Local search engine — a deterministic keyword + regex matcher that
 *               works entirely against the ParsedResult data already in
 *               memory. No network, no model, always available.
 */

import type { ParsedResult, ExtractedEntity } from './forensics';

// ─── Types ─────────────────────────────────────────────────────────────────

export type AnswerSource = 'ollama' | 'local';

export interface ChatAnswer {
  text: string;
  source: AnswerSource;
  /** true if Ollama was tried but unavailable */
  ollamaUnavailable?: boolean;
}

// ─── Ollama config ─────────────────────────────────────────────────────────

const OLLAMA_URL   = 'http://localhost:11434/api/generate';
const OLLAMA_MODEL = 'llama3';          // change to 'mistral', 'phi3', etc.
const OLLAMA_TIMEOUT_MS = 30_000;

// ─── Context builder ────────────────────────────────────────────────────────

/**
 * Convert a ParsedResult into a compact system-prompt string.
 * We deliberately keep it structured but terse to fit within context windows.
 */
function buildSystemPrompt(result: ParsedResult): string {
  const entityLines = result.entities
    .slice(0, 60) // cap at 60 so we don't blow the context window
    .map((e) => `  - [${e.type}] ${e.value} (seen ${e.occurrences}x, confidence: ${e.confidence})`)
    .join('\n');

  const timelineLines = result.timeline
    .map((t) => `  - ${new Date(t.timestamp).toLocaleTimeString()} | ${t.severity.toUpperCase()} | ${t.title}: ${t.description}`)
    .join('\n');

  const alertLines = result.crossCaseAlerts.length > 0
    ? result.crossCaseAlerts
        .map((a) => `  - ${a.entityType} "${a.entityValue}" also found in case "${a.previousCaseName}"`)
        .join('\n')
    : '  None detected.';

  return [
    'You are VERITECH, an expert forensic analyst AI assistant.',
    'You have been given the following evidence data extracted from a case file.',
    'Answer the user\'s questions strictly based on this data.',
    'Be concise, specific, and cite entity values when relevant.',
    'If the answer is not in the data, say so clearly.',
    '',
    `CASE SUMMARY: ${result.summary}`,
    `RISK LEVEL: ${result.riskLevel}`,
    `SOURCE FILE: ${result.fileName}`,
    `PROCESSED AT: ${result.processedAt}`,
    '',
    'EXTRACTED ENTITIES:',
    entityLines || '  None found.',
    '',
    'TIMELINE EVENTS:',
    timelineLines || '  None.',
    '',
    'CROSS-CASE ALERTS:',
    alertLines,
  ].join('\n');
}

// ─── Ollama integration ─────────────────────────────────────────────────────

async function askOllama(
  question: string,
  systemPrompt: string,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OLLAMA_TIMEOUT_MS);

  const body = JSON.stringify({
    model: OLLAMA_MODEL,
    prompt: `${systemPrompt}\n\nUSER QUESTION: ${question}\n\nANSWER:`,
    stream: false,
    options: {
      temperature: 0.3,   // low temp for factual forensic answers
      num_predict: 512,
    },
  });

  try {
    const res = await fetch(OLLAMA_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: controller.signal,
    });

    if (!res.ok) throw new Error(`Ollama returned HTTP ${res.status}`);

    const json = await res.json() as { response?: string };
    if (!json.response) throw new Error('Ollama response was empty');

    return json.response.trim();
  } finally {
    clearTimeout(timer);
  }
}

// ─── Local search engine ─────────────────────────────────────────────────────

/**
 * Keyword slots: maps normalised trigger words to entity types / query kinds.
 * Order matters — more specific entries first.
 */
interface QuerySlot {
  keywords: string[];
  handler: (q: string, result: ParsedResult) => string | null;
}

function plural(n: number, word: string, suffix = 's'): string {
  return `${n} ${word}${n !== 1 ? suffix : ''}`;
}

function listValues(entities: ExtractedEntity[], max = 8): string {
  const vals = entities.slice(0, max).map((e) => e.value);
  if (entities.length > max) vals.push(`…and ${entities.length - max} more`);
  return vals.join(', ');
}

function findByType(result: ParsedResult, type: ExtractedEntity['type']): ExtractedEntity[] {
  return result.entities.filter((e) => e.type === type);
}

const QUERY_SLOTS: QuerySlot[] = [
  // ── Risk / summary ──────────────────────────────────────────────────────
  {
    keywords: ['risk', 'danger', 'threat', 'severity', 'level'],
    handler: (_q, r) =>
      `The overall risk level for this case is **${r.riskLevel}**.\n\n${r.summary}`,
  },
  {
    keywords: ['summary', 'overview', 'what happened', 'tell me about', 'describe'],
    handler: (_q, r) => r.summary,
  },

  // ── Entity type queries ──────────────────────────────────────────────────
  {
    keywords: ['email', 'emails', 'mail', 'address'],
    handler: (_q, r) => {
      const found = findByType(r, 'Email');
      if (found.length === 0) return 'No email addresses were found in this case.';
      return `Found ${plural(found.length, 'email address', 'es')}:\n\n${found.map((e) => `• ${e.value} (×${e.occurrences})`).join('\n')}`;
    },
  },
  {
    keywords: ['ip', 'ips', 'ip address', 'ip addresses', 'addresses', 'server', 'host'],
    handler: (_q, r) => {
      const found = findByType(r, 'IP Address');
      if (found.length === 0) return 'No IP addresses were found in this case.';
      const internal = found.filter((e) =>
        e.value.startsWith('10.') || e.value.startsWith('192.168.') || e.value.startsWith('172.')
      );
      let msg = `Found ${plural(found.length, 'IP address', 'es')}:\n\n${found.map((e) => `• ${e.value} (×${e.occurrences})`).join('\n')}`;
      if (internal.length > 0) {
        msg += `\n\n⚠️ ${plural(internal.length, 'private/internal address', 'es')}: ${listValues(internal)}.`;
      }
      return msg;
    },
  },
  {
    keywords: ['phone', 'phones', 'number', 'mobile', 'telephone', 'call'],
    handler: (_q, r) => {
      const found = findByType(r, 'Phone Number');
      if (found.length === 0) return 'No phone numbers were found in this case.';
      return `Found ${plural(found.length, 'phone number')}:\n\n${found.map((e) => `• ${e.value} (×${e.occurrences})`).join('\n')}`;
    },
  },
  {
    keywords: ['wallet', 'wallets', 'crypto', 'bitcoin', 'btc', 'eth', 'ethereum', 'blockchain', 'coin'],
    handler: (_q, r) => {
      const found = findByType(r, 'Crypto Wallet');
      if (found.length === 0) return 'No cryptocurrency wallet addresses were found in this case.';
      return `Found ${plural(found.length, 'crypto wallet')}:\n\n${found.map((e) => `• ${e.value.slice(0, 20)}… (×${e.occurrences})`).join('\n')}\n\nThis may indicate financial fraud or money laundering activity.`;
    },
  },
  {
    keywords: ['url', 'urls', 'link', 'links', 'website', 'domain', 'http', 'https'],
    handler: (_q, r) => {
      const found = findByType(r, 'URL');
      if (found.length === 0) return 'No URLs were found in this case.';
      return `Found ${plural(found.length, 'URL')}:\n\n${found.map((e) => `• ${e.value} (×${e.occurrences})`).join('\n')}`;
    },
  },
  {
    keywords: ['hash', 'hashes', 'md5', 'sha', 'sha256', 'checksum', 'digest'],
    handler: (_q, r) => {
      const found = findByType(r, 'Hash (MD5/SHA)');
      if (found.length === 0) return 'No file hashes were found in this case.';
      return `Found ${plural(found.length, 'file hash', 'es')}:\n\n${found.map((e) => `• ${e.value} (×${e.occurrences})`).join('\n')}`;
    },
  },
  {
    keywords: ['name', 'names', 'person', 'people', 'suspect', 'individual', 'who'],
    handler: (_q, r) => {
      const found = findByType(r, 'Name');
      if (found.length === 0) return 'No person names were detected in this case.';
      return `Detected ${plural(found.length, 'name')}:\n\n${found.map((e) => `• ${e.value} (×${e.occurrences})`).join('\n')}`;
    },
  },
  {
    keywords: ['date', 'dates', 'time', 'when', 'timestamp', 'occurred', 'happened'],
    handler: (_q, r) => {
      const found = findByType(r, 'Date/Time');
      if (found.length === 0) return 'No date/time values were extracted.';
      return `Found ${plural(found.length, 'date/time value')}:\n\n${found.map((e) => `• ${e.value} (×${e.occurrences})`).join('\n')}`;
    },
  },

  // ── Alerts ───────────────────────────────────────────────────────────────
  {
    keywords: ['alert', 'alerts', 'cross-case', 'cross case', 'other case', 'previous', 'related', 'match', 'matches', 'connection'],
    handler: (_q, r) => {
      if (r.crossCaseAlerts.length === 0) {
        return 'No cross-case alerts were detected. None of the extracted entities appear in other recorded cases.';
      }
      const lines = r.crossCaseAlerts.map(
        (a) => `• [${a.entityType}] "${a.entityValue}" was also found in case "${a.previousCaseName}"`
      );
      return `⚠️ ${plural(r.crossCaseAlerts.length, 'cross-case alert')} detected:\n\n${lines.join('\n')}`;
    },
  },

  // ── Timeline ─────────────────────────────────────────────────────────────
  {
    keywords: ['timeline', 'events', 'sequence', 'chronolog', 'order', 'steps'],
    handler: (_q, r) => {
      if (r.timeline.length === 0) return 'No timeline events were generated for this case.';
      const lines = r.timeline.map(
        (t) => `• ${new Date(t.timestamp).toLocaleTimeString()} — ${t.title}: ${t.description}`
      );
      return `Case timeline (${r.timeline.length} events):\n\n${lines.join('\n')}`;
    },
  },

  // ── Counts ───────────────────────────────────────────────────────────────
  {
    keywords: ['how many', 'count', 'total', 'number of', 'found', 'extracted'],
    handler: (_q, r) => {
      if (r.entities.length === 0) return 'No entities were extracted from the evidence files.';
      const byType: Record<string, number> = {};
      for (const e of r.entities) byType[e.type] = (byType[e.type] ?? 0) + 1;
      const lines = Object.entries(byType).map(([t, n]) => `• ${t}: ${n}`);
      return `Extracted ${plural(r.entities.length, 'entity', 'ies')} in total:\n\n${lines.join('\n')}`;
    },
  },

  // ── High-confidence / high-risk ──────────────────────────────────────────
  {
    keywords: ['high confidence', 'most common', 'top', 'important', 'key', 'significant'],
    handler: (_q, r) => {
      const high = r.entities.filter((e) => e.confidence === 'High');
      if (high.length === 0) return 'No high-confidence entities were found.';
      return `${plural(high.length, 'high-confidence entity', 'ies')} found:\n\n${high.map((e) => `• [${e.type}] ${e.value} (×${e.occurrences})`).join('\n')}`;
    },
  },
];

/**
 * Normalise a string for keyword matching:
 * lowercase, collapse whitespace, strip punctuation.
 */
function normalise(s: string): string {
  return s.toLowerCase().replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Run the local keyword engine.
 * Returns null if no slot matched (caller should use a generic fallback).
 */
function localSearch(question: string, result: ParsedResult): string | null {
  const q = normalise(question);

  // Try each slot in order; return the first match
  for (const slot of QUERY_SLOTS) {
    if (slot.keywords.some((kw) => q.includes(kw))) {
      const answer = slot.handler(q, result);
      if (answer) return answer;
    }
  }

  // Generic fallback: show all entity types present and invite a follow-up
  if (result.entities.length > 0) {
    const types = [...new Set(result.entities.map((e) => e.type))].join(', ');
    return (
      `I didn't find a specific match for your question in the case data.\n\n` +
      `The evidence contains: ${types}.\n\n` +
      `Try asking about a specific category — for example:\n` +
      `"What IP addresses were found?", "List all emails", "Any cross-case alerts?", ` +
      `"What is the risk level?", or "Show the timeline."`
    );
  }

  return (
    `No evidence has been processed yet for this case. ` +
    `Upload a file on the Dashboard and click "Process Evidence" first.`
  );
}

// ─── Public API ─────────────────────────────────────────────────────────────

/**
 * Ask a question about a parsed case result.
 *
 * Tries Ollama first; on any failure (network error, CORS, timeout,
 * model not loaded) silently falls back to the local search engine.
 */
export async function askQuestion(
  question: string,
  result: ParsedResult | null,
): Promise<ChatAnswer> {
  if (!result) {
    return {
      text: 'No evidence has been processed for this case yet. Upload a file on the Dashboard and click "Process Evidence" first.',
      source: 'local',
    };
  }

  const systemPrompt = buildSystemPrompt(result);

  // ── Try Ollama ─────────────────────────────────────────────────────────
  try {
    const text = await askOllama(question, systemPrompt);
    return { text, source: 'ollama' };
  } catch {
    // Ollama unavailable — fall through to local engine silently
  }

  // ── Local search engine ────────────────────────────────────────────────
  const text = localSearch(question, result) ??
    'I could not find a relevant answer in the case data.';

  return { text, source: 'local', ollamaUnavailable: true };
}

/** Check whether Ollama is reachable (used for the status indicator). */
export async function checkOllamaStatus(): Promise<boolean> {
  try {
    const res = await fetch('http://localhost:11434/api/tags', {
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

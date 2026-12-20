import { getEvidenceTimeline, type ParsedResult } from './forensics';
import { getApiBaseUrl } from '../services/api';

export type AnswerSource = 'backend' | 'local' | 'offline';

export interface ChatAnswer {
  text: string;
  source: AnswerSource;
  model: string;
}

export interface AIStatus {
  backendAvailable: boolean;
  ollamaAvailable: boolean;
  modelAvailable: boolean;
  message: string;
}

interface ChatStatusResponse {
  backend_available: boolean;
  ollama_available: boolean;
  model_available: boolean;
  message: string;
}

function buildEvidenceContext(result: ParsedResult | null) {
  if (!result) return null;

  return {
    evidence_files: [{
      source_file: result.fileName,
      summary: {
        summary: result.summary.slice(0, 2000),
        risk_level: result.riskLevel,
        cross_case_alerts: result.crossCaseAlerts.slice(0, 10).map((alert) => ({
          entity_type: alert.entityType,
          entity_value: alert.entityValue.slice(0, 150),
          previous_case_name: alert.previousCaseName.slice(0, 100),
        })),
      },
      entities: result.entities.slice(0, 25).map((entity) => ({
        type: entity.type,
        value: entity.value.slice(0, 250),
        occurrences: entity.occurrences,
        confidence: entity.confidence,
      })),
      timeline: getEvidenceTimeline(result.entities).slice(0, 25).map((event) => ({
        timestamp: event.timestamp,
        description: event.description.slice(0, 250),
      })),
    }],
  };
}

async function readError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null && 'detail' in body) {
      const detail = body.detail;
      if (typeof detail === 'string') return detail;
    }
  } catch {
    // Use the HTTP status when the server does not return a JSON error.
  }
  return response.statusText || `HTTP ${response.status}`;
}

export function localKeywordEngine(question: string, result: ParsedResult | null): ChatAnswer {
  const q = question.toLocaleLowerCase();
  if (!result || result.entities.length === 0) {
    return {
      text: 'No parsed evidence is available for this case yet. Process evidence first, then ask again.',
      source: 'offline',
      model: 'Local keyword engine',
    };
  }

  const entitiesOfType = (type: ParsedResult['entities'][number]['type']) =>
    result.entities.filter((entity) => entity.type === type);
  const listValues = (type: ParsedResult['entities'][number]['type']) => {
    const values = entitiesOfType(type).map((entity) => entity.value);
    return values.length ? [...new Set(values)].join('\n• ') : `No ${type.toLocaleLowerCase()} entities were extracted.`;
  };

  let text: string;
  if (/timeline|chronolog|when did|dates? and times?/.test(q)) {
    const events = getEvidenceTimeline(result.entities);
    text = events.length
      ? events.map((event) => {
          const date = new Date(event.timestamp);
          const formatted = Number.isNaN(date.getTime())
            ? event.timestamp
            : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
          return `• ${formatted}${event.description ? ` — ${event.description}` : ''}`;
        }).join('\n')
      : 'No parseable evidence dates were found in this case.';
  } else if (/risk|severity/.test(q)) {
    text = `The current rule-based case risk level is ${result.riskLevel}.\n\n${result.summary}`;
  } else if (/suspicious|suspicion|threat|indicator/.test(q)) {
    const indicators = [
      ...entitiesOfType('IP Address'),
      ...entitiesOfType('Hash (MD5/SHA)'),
      ...entitiesOfType('Crypto Wallet'),
    ];
    text = indicators.length
      ? `Review these extracted indicators in context (their presence alone does not establish suspicious activity):\n• ${[...new Set(indicators.map((entity) => `${entity.type}: ${entity.value}`))].join('\n• ')}`
      : 'No IP addresses, file hashes, or crypto wallets were extracted. The local engine cannot determine suspiciousness from evidence that was not parsed.';
  } else if (/cross.?case|previous case|matches?/.test(q)) {
    text = result.crossCaseAlerts.length
      ? result.crossCaseAlerts.map((alert) => `• ${alert.entityType}: ${alert.entityValue} — matched ${alert.previousCaseName}`).join('\n')
      : 'No cross-case matches are recorded for the current case.';
  } else if (/email|e-mail/.test(q)) {
    text = listValues('Email');
  } else if (/\bip\b|ip address/.test(q)) {
    text = listValues('IP Address');
  } else if (/phone|telephone/.test(q)) {
    text = listValues('Phone Number');
  } else if (/wallet|crypto/.test(q)) {
    text = listValues('Crypto Wallet');
  } else if (/url|website|link/.test(q)) {
    text = listValues('URL');
  } else if (/hash|checksum/.test(q)) {
    text = listValues('Hash (MD5/SHA)');
  } else if (/location|gps|coordinate/.test(q)) {
    text = listValues('Location');
  } else if (/name|person|people/.test(q)) {
    text = listValues('Name');
  } else if (/how many|count|number of entities|entities extracted/.test(q)) {
    const counts = new Map<string, number>();
    result.entities.forEach(({ type }) => counts.set(type, (counts.get(type) ?? 0) + 1));
    text = `Extracted ${result.entities.length} entities:\n${[...counts].map(([type, count]) => `• ${type}: ${count}`).join('\n')}`;
  } else {
    text = `${result.summary}\n\nThe offline engine can answer about the case risk, extracted entities, cross-case matches, and evidence timestamps.`;
  }

  return { text, source: 'offline', model: 'Local keyword engine' };
}

export async function askQuestion(
  caseId: string,
  question: string,
  result: ParsedResult | null,
): Promise<ChatAnswer> {
  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        case_id: caseId,
        question,
        include_context: true,
        evidence_context: buildEvidenceContext(result),
      }),
    });
  } catch {
    return localKeywordEngine(question, result);
  }

  if (!response.ok) {
    if (response.status >= 500) return localKeywordEngine(question, result);
    throw new Error(`Chat request failed (${response.status}): ${await readError(response)}`);
  }

  const body: unknown = await response.json();
  if (
    typeof body !== 'object'
    || body === null
    || !('answer' in body)
    || typeof body.answer !== 'string'
    || !('model_used' in body)
    || typeof body.model_used !== 'string'
  ) {
    throw new Error('Backend chat returned an invalid response.');
  }

  const model = body.model_used;
  return {
    text: body.answer,
    source: model.toLocaleLowerCase().includes('keyword') ? 'local' : 'backend',
    model,
  };
}

export async function checkAIStatus(): Promise<AIStatus> {
  try {
    const response = await fetch(`${getApiBaseUrl()}/api/chat/status`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) {
      return {
        backendAvailable: false,
        ollamaAvailable: false,
        modelAvailable: false,
        message: `VERITECH backend returned HTTP ${response.status}.`,
      };
    }

    const body: unknown = await response.json();
    if (typeof body !== 'object' || body === null) {
      throw new Error('Backend returned an invalid AI status response.');
    }

    const value = body as Partial<ChatStatusResponse>;
    if (
      typeof value.backend_available !== 'boolean'
      || typeof value.ollama_available !== 'boolean'
      || typeof value.model_available !== 'boolean'
      || typeof value.message !== 'string'
    ) {
      throw new Error('Backend returned an invalid AI status response.');
    }

    return {
      backendAvailable: value.backend_available,
      ollamaAvailable: value.ollama_available,
      modelAvailable: value.model_available,
      message: value.message,
    };
  } catch (error: unknown) {
    return {
      backendAvailable: false,
      ollamaAvailable: false,
      modelAvailable: false,
      message: error instanceof Error ? error.message : 'VERITECH backend is unavailable.',
    };
  }
}

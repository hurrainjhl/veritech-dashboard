/**
 * VERITECH Local Forensics Engine
 * - Reads files via FileReader API (no network)
 * - Extracts entities with Regex
 * - Builds timeline events from extracted data
 * - Cross-case alert system via LocalStorage
 */

export type EntityType =
  | 'Email'
  | 'IP Address'
  | 'Phone Number'
  | 'Crypto Wallet'
  | 'URL'
  | 'Name'
  | 'Hash (MD5/SHA)'
  | 'Date/Time'
  | 'Location';

export interface ExtractedEntity {
  id: string;
  type: EntityType;
  value: string;
  occurrences: number;
  confidence: 'High' | 'Medium' | 'Low';
  sourceFile?: string;
  coordinates?: {
    latitude: number;
    longitude: number;
  };
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  type: 'upload' | 'extraction' | 'alert' | 'analysis' | 'finding';
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface GraphNode {
  id: string;
  label: string;
  entityType: EntityType;
  group: string;
  val: number; // size hint for force graph
}

export interface GraphLink {
  source: string;
  target: string;
  label: string;
}

export interface ParsedResult {
  caseId: string;
  fileName: string;
  entities: ExtractedEntity[];
  timeline: TimelineEvent[];
  graphNodes: GraphNode[];
  graphLinks: GraphLink[];
  summary: string;
  riskLevel: 'Low' | 'Medium' | 'High' | 'Critical';
  crossCaseAlerts: CrossCaseAlert[];
  processedAt: string;
}

export interface CrossCaseAlert {
  id: string;
  entityValue: string;
  entityType: EntityType;
  currentCaseId: string;
  previousCaseId: string;
  previousCaseName: string;
  detectedAt: string;
}

// ─── LocalStorage key for cross-case entity store ────────────────────────────
const ENTITY_STORE_KEY = 'vt_entity_store';

interface StoredEntity {
  value: string;
  type: EntityType;
  caseId: string;
  caseName: string;
  detectedAt: string;
}

function getEntityStore(): StoredEntity[] {
  try {
    return JSON.parse(localStorage.getItem(ENTITY_STORE_KEY) ?? '[]');
  } catch {
    return [];
  }
}

function saveEntityStore(store: StoredEntity[]) {
  localStorage.setItem(ENTITY_STORE_KEY, JSON.stringify(store));
}

// ─── File reading ─────────────────────────────────────────────────────────────

export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error(`Failed to read file: ${file.name}`));
    reader.readAsText(file, 'utf-8');
  });
}

export async function readFileAsBinaryText(file: File): Promise<{ buffer: ArrayBuffer; text: string }> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  // Extract printable UTF-8/ASCII runs from binary/office/image files so regex extraction never crashes
  let printable = '';
  const maxScan = Math.min(bytes.length, 2 * 1024 * 1024);
  for (let i = 0; i < maxScan; i++) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 9 || b === 10 || b === 13) {
      printable += String.fromCharCode(b);
    } else if (printable.length > 0 && printable[printable.length - 1] !== ' ') {
      printable += ' ';
    }
  }
  return { buffer, text: printable };
}

// ─── Entity Extraction ───────────────────────────────────────────────────────

const PATTERNS: { type: EntityType; regex: RegExp }[] = [
  {
    type: 'Email',
    regex: /\b[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}\b/g,
  },
  {
    type: 'IP Address',
    regex: /\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g,
  },
  {
    type: 'Phone Number',
    regex: /\b(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\d{3})[-.\s]?\d{3}[-.\s]?\d{4}\b/g,
  },
  {
    // Bitcoin / Ethereum / common crypto wallet patterns
    type: 'Crypto Wallet',
    regex: /\b(?:0x[a-fA-F0-9]{40}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|bc1[ac-hj-np-z02-9]{6,87})\b/g,
  },
  {
    type: 'URL',
    regex: /https?:\/\/(?:[\w\-]+\.)+[\w\-]+(\/[\w\-./?%&=#]*)?/g,
  },
  {
    type: 'Hash (MD5/SHA)',
    regex: /\b[a-fA-F0-9]{32}\b|\b[a-fA-F0-9]{40}\b|\b[a-fA-F0-9]{64}\b/g,
  },
  {
    type: 'Date/Time',
    regex: /\b\d{4}[-/]\d{2}[-/]\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?\b/g,
  },
];

// Very lightweight heuristic for proper names (CapitalWord CapitalWord)
const NAME_REGEX = /\b([A-Z][a-z]{1,20})\s+([A-Z][a-z]{1,20})\b/g;

function extractEntities(text: string, sourceFile?: string): ExtractedEntity[] {
  const counts = new Map<string, { type: EntityType; count: number }>();

  for (const { type, regex } of PATTERNS) {
    const matches = text.match(new RegExp(regex.source, 'g')) ?? [];
    for (const m of matches) {
      const key = `${type}::${m.trim()}`;
      const prev = counts.get(key);
      if (prev) prev.count++;
      else counts.set(key, { type, count: 1 });
    }
  }

  // Name extraction
  const nameMatches = [...text.matchAll(new RegExp(NAME_REGEX.source, 'g'))];
  for (const m of nameMatches) {
    const name = m[0].trim();
    const key = `Name::${name}`;
    const prev = counts.get(key);
    if (prev) prev.count++;
    else counts.set(key, { type: 'Name', count: 1 });
  }

  const results: ExtractedEntity[] = [];
  let idx = 0;
  for (const [key, { type, count }] of counts) {
    const value = key.split('::').slice(1).join('::');
    results.push({
      id: `ent-${idx++}`,
      type,
      value,
      occurrences: count,
      confidence: count >= 3 ? 'High' : count >= 2 ? 'Medium' : 'Low',
      sourceFile,
    });
  }

  const locations = new Map<string, { latitude: number; longitude: number; count: number }>();
  const coordinatePatterns = [
    /\b(?:gps(?:\s+coordinates?)?|coordinates?|location)\s*[:=]\s*["']?\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)/gi,
    /\b(?:gps)?latitude\s*[:=]\s*(-?\d{1,2}(?:\.\d+)?)[^0-9+-]{1,40}?(?:gps)?(?:longitude|long|lng)\s*[:=]\s*(-?\d{1,3}(?:\.\d+)?)/gi,
  ];
  for (const pattern of coordinatePatterns) {
    for (const match of text.matchAll(pattern)) {
      const latitude = Number(match[1]);
      const longitude = Number(match[2]);
      if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) continue;

      const key = `${latitude},${longitude}`;
      const existing = locations.get(key);
      if (existing) existing.count++;
      else locations.set(key, { latitude, longitude, count: 1 });
    }
  }

  for (const [value, location] of locations) {
    results.push({
      id: `ent-${idx++}`,
      type: 'Location',
      value,
      occurrences: location.count,
      confidence: location.count >= 3 ? 'High' : location.count >= 2 ? 'Medium' : 'Low',
      sourceFile,
      coordinates: {
        latitude: location.latitude,
        longitude: location.longitude,
      },
    });
  }

  // Sort: most occurrences first
  return results.sort((a, b) => b.occurrences - a.occurrences);
}

// ─── Timeline Builder ────────────────────────────────────────────────────────

function buildTimeline(
  fileName: string,
  entities: ExtractedEntity[],
  crossAlerts: CrossCaseAlert[]
): TimelineEvent[] {
  const now = Date.now();
  const events: TimelineEvent[] = [];

  events.push({
    id: 'tl-upload',
    timestamp: new Date(now).toISOString(),
    type: 'upload',
    title: 'Evidence File Ingested',
    description: `File "${fileName}" was uploaded and queued for analysis.`,
    severity: 'info',
  });

  const emails = entities.filter((e) => e.type === 'Email');
  if (emails.length > 0) {
    events.push({
      id: 'tl-email',
      timestamp: new Date(now + 1200).toISOString(),
      type: 'extraction',
      title: `${emails.length} Email Address${emails.length > 1 ? 'es' : ''} Extracted`,
      description: `Identified: ${emails
        .slice(0, 3)
        .map((e) => e.value)
        .join(', ')}${emails.length > 3 ? ` +${emails.length - 3} more` : ''}.`,
      severity: 'info',
    });
  }

  const ips = entities.filter((e) => e.type === 'IP Address');
  if (ips.length > 0) {
    const suspicious = ips.filter(
      (e) =>
        e.value.startsWith('10.') ||
        e.value.startsWith('192.168.') ||
        e.value.startsWith('172.')
    );
    events.push({
      id: 'tl-ip',
      timestamp: new Date(now + 2400).toISOString(),
      type: 'finding',
      title: `${ips.length} IP Address${ips.length > 1 ? 'es' : ''} Detected`,
      description: `Found ${ips.length} IP${ips.length > 1 ? 's' : ''}${
        suspicious.length > 0
          ? ` — ${suspicious.length} appear to be internal/private range addresses`
          : ''
      }. Top: ${ips
        .slice(0, 2)
        .map((e) => e.value)
        .join(', ')}.`,
      severity: suspicious.length > 0 ? 'warning' : 'info',
    });
  }

  const wallets = entities.filter((e) => e.type === 'Crypto Wallet');
  if (wallets.length > 0) {
    events.push({
      id: 'tl-wallet',
      timestamp: new Date(now + 3600).toISOString(),
      type: 'finding',
      title: `${wallets.length} Crypto Wallet${wallets.length > 1 ? 's' : ''} Identified`,
      description: `Potential crypto transaction evidence found. Wallet${
        wallets.length > 1 ? 's' : ''
      }: ${wallets
        .slice(0, 2)
        .map((e) => e.value.slice(0, 12) + '…')
        .join(', ')}.`,
      severity: 'warning',
    });
  }

  const phones = entities.filter((e) => e.type === 'Phone Number');
  if (phones.length > 0) {
    events.push({
      id: 'tl-phone',
      timestamp: new Date(now + 4800).toISOString(),
      type: 'extraction',
      title: `${phones.length} Phone Number${phones.length > 1 ? 's' : ''} Found`,
      description: `Extracted: ${phones
        .slice(0, 3)
        .map((e) => e.value)
        .join(', ')}.`,
      severity: 'info',
    });
  }

  if (crossAlerts.length > 0) {
    events.push({
      id: 'tl-crosscase',
      timestamp: new Date(now + 5000).toISOString(),
      type: 'alert',
      title: `${crossAlerts.length} Cross-Case Match${crossAlerts.length > 1 ? 'es' : ''} Detected`,
      description: `Entity "${crossAlerts[0].entityValue}" (${crossAlerts[0].entityType}) was previously seen in case "${crossAlerts[0].previousCaseName}".`,
      severity: 'critical',
    });
  }

  events.push({
    id: 'tl-complete',
    timestamp: new Date(now + 6000).toISOString(),
    type: 'analysis',
    title: 'Analysis Complete',
    description: `All agents finished. Extracted ${entities.length} entities across ${
      new Set(entities.map((e) => e.type)).size
    } categories.`,
    severity: 'info',
  });

  return events;
}

// ─── Graph Builder ────────────────────────────────────────────────────────────

function buildGraph(
  entities: ExtractedEntity[]
): { nodes: GraphNode[]; links: GraphLink[] } {
  const nodes: GraphNode[] = [];
  const links: GraphLink[] = [];

  // Add a central "Case" node
  nodes.push({
    id: 'node-case',
    label: 'Case Evidence',
    entityType: 'Name',
    group: 'case',
    val: 20,
  });

  const typeGroups: Partial<Record<EntityType, string>> = {
    Email: 'email',
    'IP Address': 'ip',
    'Phone Number': 'phone',
    'Crypto Wallet': 'wallet',
    Name: 'person',
    URL: 'url',
    'Hash (MD5/SHA)': 'hash',
    'Date/Time': 'datetime',
    Location: 'location',
  };

  // Group nodes by type — add one "type hub" node per EntityType found
  const typeHubs = new Map<EntityType, string>();
  const typeCount = new Map<EntityType, number>();
  for (const ent of entities) {
    typeCount.set(ent.type, (typeCount.get(ent.type) ?? 0) + 1);
  }

  for (const [type, count] of typeCount) {
    const hubId = `hub-${type.replace(/[^a-zA-Z]/g, '')}`;
    typeHubs.set(type, hubId);
    nodes.push({
      id: hubId,
      label: `${type} (${count})`,
      entityType: type,
      group: typeGroups[type] ?? 'unknown',
      val: 12 + count,
    });
    links.push({ source: 'node-case', target: hubId, label: 'contains' });
  }

  // Add individual entity nodes (cap at 30 per type to keep graph readable)
  const typeCountSeen = new Map<EntityType, number>();
  for (const ent of entities) {
    const seen = typeCountSeen.get(ent.type) ?? 0;
    if (seen >= 15) continue;
    typeCountSeen.set(ent.type, seen + 1);

    const nodeId = `node-${ent.id}`;
    const truncated =
      ent.value.length > 30 ? `${ent.value.slice(0, 27)}…` : ent.value;
    nodes.push({
      id: nodeId,
      label: truncated,
      entityType: ent.type,
      group: typeGroups[ent.type] ?? 'unknown',
      val: 4 + ent.occurrences * 2,
    });
    const hubId = typeHubs.get(ent.type)!;
    links.push({ source: hubId, target: nodeId, label: ent.type });

    // Cross-link: Email ↔ IP if both exist
    if (ent.type === 'Email') {
      const ipNodes = entities.filter((e) => e.type === 'IP Address').slice(0, 2);
      for (const ip of ipNodes) {
        links.push({
          source: nodeId,
          target: `node-${ip.id}`,
          label: 'associated_with',
        });
      }
    }
  }

  return { nodes, links };
}

// ─── Summary Generator ───────────────────────────────────────────────────────

function computeRisk(entities: ExtractedEntity[], crossAlerts: CrossCaseAlert[]): 'Low' | 'Medium' | 'High' | 'Critical' {
  const hasWallet = entities.some((e) => e.type === 'Crypto Wallet');
  const hasMultipleIPs = entities.filter((e) => e.type === 'IP Address').length >= 3;
  const hasAlerts = crossAlerts.length > 0;

  if (hasAlerts && (hasWallet || hasMultipleIPs)) return 'Critical';
  if (hasAlerts || (hasWallet && hasMultipleIPs)) return 'High';
  if (hasWallet || hasMultipleIPs) return 'Medium';
  return 'Low';
}

function buildSummary(
  fileName: string,
  entities: ExtractedEntity[],
  crossAlerts: CrossCaseAlert[],
  riskLevel: string
): string {
  const counts: Partial<Record<EntityType, number>> = {};
  for (const ent of entities) {
    counts[ent.type] = (counts[ent.type] ?? 0) + 1;
  }

  const parts: string[] = [`File "${fileName}" processed successfully.`];

  const findings: string[] = [];
  if (counts['Email']) findings.push(`${counts['Email']} email address${counts['Email'] > 1 ? 'es' : ''}`);
  if (counts['IP Address']) findings.push(`${counts['IP Address']} IP address${counts['IP Address'] > 1 ? 'es' : ''}`);
  if (counts['Phone Number']) findings.push(`${counts['Phone Number']} phone number${counts['Phone Number'] > 1 ? 's' : ''}`);
  if (counts['Crypto Wallet']) findings.push(`${counts['Crypto Wallet']} crypto wallet${counts['Crypto Wallet'] > 1 ? 's' : ''}`);
  if (counts['Name']) findings.push(`${counts['Name']} person name${counts['Name'] > 1 ? 's' : ''}`);
  if (counts['URL']) findings.push(`${counts['URL']} URL${counts['URL'] > 1 ? 's' : ''}`);
  if (counts['Hash (MD5/SHA)']) findings.push(`${counts['Hash (MD5/SHA)']} file hash${counts['Hash (MD5/SHA)'] > 1 ? 'es' : ''}`);
  if (counts.Location) findings.push(`${counts.Location} GPS location${counts.Location > 1 ? 's' : ''}`);

  if (findings.length > 0) {
    parts.push(`Found ${findings.join(', ')}.`);
  } else {
    parts.push('No recognizable entities extracted — file may be binary or encrypted.');
  }

  if (counts['Crypto Wallet']) {
    parts.push('Crypto wallet addresses detected — possible financial fraud or money laundering indicators.');
  }

  if (crossAlerts.length > 0) {
    parts.push(
      `⚠️ ${crossAlerts.length} cross-case match${crossAlerts.length > 1 ? 'es' : ''} found — shared entities with previous investigations.`
    );
  }

  parts.push(`Overall risk assessment: ${riskLevel}.`);
  return parts.join(' ');
}

// ─── Cross-Case Alert Engine ──────────────────────────────────────────────────

function checkCrossCaseAlerts(
  entities: ExtractedEntity[],
  currentCaseId: string,
  currentCaseName: string
): CrossCaseAlert[] {
  const store = getEntityStore();
  const alerts: CrossCaseAlert[] = [];
  const seen = new Set<string>();

  for (const ent of entities) {
    // Only check high-value entity types
    if (!['Email', 'IP Address', 'Crypto Wallet', 'Phone Number'].includes(ent.type)) continue;

    const matches = store.filter(
      (s) => s.value === ent.value && s.caseId !== currentCaseId
    );
    for (const match of matches) {
      const alertKey = `${ent.value}::${match.caseId}`;
      if (!seen.has(alertKey)) {
        seen.add(alertKey);
        alerts.push({
          id: `alert-${Date.now()}-${alerts.length}`,
          entityValue: ent.value,
          entityType: ent.type,
          currentCaseId,
          previousCaseId: match.caseId,
          previousCaseName: match.caseName,
          detectedAt: new Date().toISOString(),
        });
      }
    }
  }

  // Persist current entities into store for future cross-case matching
  const newEntries: StoredEntity[] = entities
    .filter((e) => ['Email', 'IP Address', 'Crypto Wallet', 'Phone Number'].includes(e.type))
    .map((e) => ({
      value: e.value,
      type: e.type,
      caseId: currentCaseId,
      caseName: currentCaseName,
      detectedAt: new Date().toISOString(),
    }));

  // Merge (avoid duplicates for same case + value)
  const existing = store.filter((s) => s.caseId !== currentCaseId);
  saveEntityStore([...existing, ...newEntries]);

  return alerts;
}

// ─── Main parse entry point ───────────────────────────────────────────────────

export async function parseEvidence(
  file: File,
  caseId: string,
  caseName: string
): Promise<ParsedResult> {
  let text = '';

  if (file.type.startsWith('text/') || /\.(txt|log|csv|json|xml|md|html|js|ts|py|eml)$/i.test(file.name)) {
    text = await readFileAsText(file);
  } else if (file.type === 'application/json' || file.name.endsWith('.json')) {
    text = await readFileAsText(file);
  } else {
    // Read actual binary ArrayBuffer for images, office docs (.docx, .xlsx, .pptx), ZIPs, etc.
    try {
      const { buffer, text: printable } = await readFileAsBinaryText(file);
      text = printable || `Binary file: ${file.name} (${buffer.byteLength} bytes)`;
    } catch {
      text = `Binary file: ${file.name} (${file.size} bytes)`;
    }
  }

  const entities = extractEntities(text, file.name);
  const crossAlerts = checkCrossCaseAlerts(entities, caseId, caseName);
  const timeline = buildTimeline(file.name, entities, crossAlerts);
  const { nodes, links } = buildGraph(entities);
  const riskLevel = computeRisk(entities, crossAlerts);
  const summary = buildSummary(file.name, entities, crossAlerts, riskLevel);

  return {
    caseId,
    fileName: file.name,
    entities,
    timeline,
    graphNodes: nodes,
    graphLinks: links,
    summary,
    riskLevel,
    crossCaseAlerts: crossAlerts,
    processedAt: new Date().toISOString(),
  };
}

/** Clear the cross-case entity store (useful for testing) */
export function clearEntityStore() {
  localStorage.removeItem(ENTITY_STORE_KEY);
}

// ─── Folder / multi-file batch processing ────────────────────────────────────

export interface FolderParseOptions {
  /**
   * 'combined'  — concatenate all file texts first, then run entity
   *               extraction once over the full corpus. Best for detecting
   *               entities that appear across multiple files (higher counts).
   *
   * 'per-file'  — extract entities from each file separately, then merge
   *               occurrence counts. Preserves per-file attribution.
   *
   * Default: 'combined'
   */
  mode?: 'combined' | 'per-file';
  onProgress?: (done: number, total: number, currentFile: string) => void;
}

/**
 * Parse multiple files and produce one merged ParsedResult.
 *
 * Uses 'combined' mode by default: all readable file texts are concatenated
 * into one large corpus before extraction. This means an IP address that
 * appears in 5 different log files gets an occurrence count of 5+, making
 * it rank higher in the graph and summary — which is exactly what a
 * forensic analyst wants.
 */
export async function parseFolderEvidence(
  files: File[],
  caseId: string,
  caseName: string,
  onProgress?: (done: number, total: number, currentFile: string) => void,
  options?: FolderParseOptions,
): Promise<ParsedResult> {
  const mode = options?.mode ?? 'combined';
  const progress = onProgress ?? options?.onProgress;

  if (files.length === 0) throw new Error('No files to parse');

  if (mode === 'per-file' || files.length > 1) {
    return parsePerFile(files, caseId, caseName, progress);
  }
  return parseCombined(files, caseId, caseName, progress);
}

/**
 * Combined mode: read all files, join text with a separator, run
 * extraction once. O(n) reads, one extraction pass.
 */
async function parseCombined(
  files: File[],
  caseId: string,
  caseName: string,
  onProgress?: (done: number, total: number, currentFile: string) => void,
): Promise<ParsedResult> {
  const textParts: string[] = [];
  const fileNames: string[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(i, files.length, file.name);
    fileNames.push(file.name);
    try {
      const text = await readFileAsText(file);
      // Separate files with a clear boundary so regex matches don't bleed
      textParts.push(`\n\n=== ${file.name} ===\n${text}`);
    } catch {
      // Binary / unreadable: skip content, keep filename for record
    }
  }
  onProgress?.(files.length, files.length, '');

  if (textParts.length === 0) throw new Error('None of the files contained readable text');

  const corpus   = textParts.join('\n');
  const entities = extractEntities(corpus);
  const crossAlerts = checkCrossCaseAlerts(entities, caseId, caseName);

  // Label: use root folder name if determinable, else file count
  const folderLabel = deriveFolderLabel(files);
  const timeline = buildTimeline(folderLabel, entities, crossAlerts);
  const { nodes, links } = buildGraph(entities);
  const riskLevel = computeRisk(entities, crossAlerts);
  const summary = buildSummary(folderLabel, entities, crossAlerts, riskLevel);

  return {
    caseId,
    fileName: folderLabel,
    entities,
    timeline,
    graphNodes: nodes,
    graphLinks: links,
    summary,
    riskLevel,
    crossCaseAlerts: crossAlerts,
    processedAt: new Date().toISOString(),
  };
}

/**
 * Per-file mode: extract from each file separately, then merge occurrence
 * counts into one consolidated entity list.
 */
async function parsePerFile(
  files: File[],
  caseId: string,
  caseName: string,
  onProgress?: (done: number, total: number, currentFile: string) => void,
): Promise<ParsedResult> {
  const entityMap = new Map<string, ExtractedEntity>();

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(i, files.length, file.name);
    try {
      const isText = file.type.startsWith('text/') || /\.(txt|log|csv|json|xml|md|html|js|ts|py|eml)$/i.test(file.name);
      const text = isText ? await readFileAsText(file) : (await readFileAsBinaryText(file)).text;
      for (const ent of extractEntities(text, file.name)) {
        const key = `${ent.type}::${ent.value}`;
        const existing = entityMap.get(key);
        if (existing) {
          existing.occurrences += ent.occurrences;
          if (existing.sourceFile && !existing.sourceFile.includes(file.name)) {
            existing.sourceFile = `${existing.sourceFile}, ${file.name}`;
          }
          existing.confidence =
            existing.occurrences >= 3 ? 'High'
            : existing.occurrences >= 2 ? 'Medium'
            : 'Low';
        } else {
          entityMap.set(key, { ...ent, sourceFile: file.name });
        }
      }
    } catch {
      // Skip unreadable files
    }
  }
  onProgress?.(files.length, files.length, '');

  const mergedEntities = Array.from(entityMap.values())
    .sort((a, b) => b.occurrences - a.occurrences)
    .map((e, i) => ({ ...e, id: `ent-${i}` }));

  const crossAlerts = checkCrossCaseAlerts(mergedEntities, caseId, caseName);
  const folderLabel = deriveFolderLabel(files);
  const timeline = buildTimeline(folderLabel, mergedEntities, crossAlerts);
  const { nodes, links } = buildGraph(mergedEntities);
  const riskLevel = computeRisk(mergedEntities, crossAlerts);
  const summary = buildSummary(folderLabel, mergedEntities, crossAlerts, riskLevel);

  return {
    caseId,
    fileName: folderLabel,
    entities: mergedEntities,
    timeline,
    graphNodes: nodes,
    graphLinks: links,
    summary,
    riskLevel,
    crossCaseAlerts: crossAlerts,
    processedAt: new Date().toISOString(),
  };
}

/** Derive a human-readable label for the batch from webkitRelativePath if available */
function deriveFolderLabel(files: File[]): string {
  if (files.length === 0) return 'Unknown';
  const first = files[0] as File & { webkitRelativePath?: string };
  if (first.webkitRelativePath) {
    const root = first.webkitRelativePath.split('/')[0];
    if (root) return root;
  }
  return `${files.length} file${files.length !== 1 ? 's' : ''}`;
}

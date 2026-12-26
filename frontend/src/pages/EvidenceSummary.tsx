'use client';

import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { 
  FileText, 
  AlertTriangle, 
  MapPin, 
  Wifi, 
  Shield, 
  CheckCircle2,
  Loader2,
  ArrowLeft,
  Clock
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useForensics } from '../context/ForensicsContext';
import { api } from '../services/api';

interface LocationData {
  type: string;
  latitude?: number;
  longitude?: number;
  location_name?: string;
  source: string;
  location_string?: string;
}

interface SummaryData {
  evidence_id: string;
  file_name: string;
  original_filename: string;
  uploaded_at: string;
  analysis_status: string;
  files_processed?: number;
  is_archive?: boolean;
  suspicious_text_found: string[];
  threat_indicators?: Array<{ category: string; evidence_quote: string }>;
  threat_assessment_status?: string;
  ip_addresses_found: string[];
  locations_found: LocationData[];
  financial_case_analysis?: {
    transactions_normalized?: number;
    alert_count?: number;
    alerts?: Array<Record<string, unknown>>;
    normalization_warnings?: Array<Record<string, unknown>>;
    limitations?: string[];
  };
  location_track_analysis?: {
    observations_received?: number;
    valid_observations?: number;
    invalid_observations?: Array<Record<string, unknown>>;
    metadata_consistency_flags?: Array<Record<string, unknown>>;
    proximity_candidates?: Array<Record<string, unknown>>;
    movement_segments?: Array<Record<string, unknown>>;
    speed_review_flags?: Array<Record<string, unknown>>;
    authenticity_assessment?: string;
    limitations?: string[];
  };
  processing_outcome?: string;
  files_failed?: number;
  parse_failures?: Array<Record<string, unknown>>;
  is_local?: boolean;
  entities_found?: {
    emails?: string[];
    ips?: string[];
    phones?: string[];
    crypto_wallets?: any[];
    urls?: string[];
  };
  message?: string;
}

interface SummaryResponse {
  case_id: string;
  total_files: number;
  summaries: SummaryData[];
  source?: 'backend' | 'local';
}

export function EvidenceSummary() {
  const { id: caseId } = useParams<{ id: string }>();
  const { theme } = useTheme();
  const { getResult, getWorkspace } = useForensics();
  const localResult = caseId ? getResult(caseId) : null;
  const localWorkspace = caseId ? getWorkspace(caseId) : { files: [], phase: 'idle' as const };
  const isLight = theme === 'light';

  const [loading, setLoading] = useState(true);
  const [summaryData, setSummaryData] = useState<SummaryResponse | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (caseId) {
      void fetchSummary(() => active);
    } else {
      setSummaryData(null);
      setLoading(false);
    }
    return () => { active = false; };
  }, [caseId]);

  const buildLocalSummary = (): SummaryResponse => {
    const entities = localResult?.entities ?? [];
    const files = localWorkspace.files;
    if (!localResult && files.length === 0) {
      return { case_id: caseId ?? '', total_files: 0, summaries: [], source: 'local' };
    }

    const fileName = localResult?.fileName
      ?? (files.length === 1 ? files[0].name : `${files.length} local evidence files`);
    const locations = entities
      .filter((entity) => entity.type === 'Location')
      .map((entity) => ({
        type: entity.coordinates ? 'gps_exif' : 'text_mention',
        latitude: entity.coordinates?.latitude,
        longitude: entity.coordinates?.longitude,
        location_name: entity.coordinates ? undefined : entity.value,
        location_string: entity.coordinates ? entity.value : undefined,
        source: entity.sourceFile ?? 'browser parser',
      }));

    return {
      case_id: caseId ?? '',
      total_files: Math.max(files.length, 1),
      source: 'local',
      summaries: [{
        evidence_id: `local-${caseId}`,
        file_name: fileName,
        original_filename: fileName,
        uploaded_at: localResult?.processedAt ?? '',
        analysis_status: localResult ? 'parsed' : localWorkspace.phase,
        is_local: true,
        suspicious_text_found: localResult?.crossCaseAlerts.map((alert) => alert.entityValue) ?? [],
        threat_indicators: [],
        threat_assessment_status: 'not_assessed_browser_local',
        ip_addresses_found: entities
          .filter((entity) => entity.type === 'IP Address')
          .map((entity) => entity.value),
        locations_found: locations,
        entities_found: {
          emails: entities.filter((entity) => entity.type === 'Email').map((entity) => entity.value),
          ips: entities.filter((entity) => entity.type === 'IP Address').map((entity) => entity.value),
          phones: entities.filter((entity) => entity.type === 'Phone Number').map((entity) => entity.value),
          crypto_wallets: entities.filter((entity) => entity.type === 'Crypto Wallet').map((entity) => entity.value),
          urls: entities.filter((entity) => entity.type === 'URL').map((entity) => entity.value),
        },
        message: localResult ? undefined : 'Evidence is stored locally. Process it on the Dashboard to create a parsed summary.',
      }],
    };
  };

  const fetchSummary = async (isActive: () => boolean = () => true) => {
    setLoading(true);
    setSummaryError(null);

    try {
      const data = await api.getSummary<SummaryResponse>(caseId ?? '');
      if (!isActive()) return;
      if (data && typeof data === 'object' && Array.isArray(data.summaries)) {
        // A successful empty backend response is authoritative; never replace it
        // with browser-local analysis simply because no persisted summary exists.
        setSummaryData({ ...data, source: 'backend' });
        return;
      }
      throw new Error('The backend returned an invalid case summary response.');
    } catch (error: unknown) {
      if (!isActive()) return;
      setSummaryData(buildLocalSummary());
      setSummaryError(error instanceof Error ? error.message : 'Backend summary unavailable.');
    } finally {
      if (isActive()) setLoading(false);
    }
  };

  const getSuspiciousBadge = (summary: SummaryData) => {
    const hasIndicators = (summary.threat_indicators?.length ?? 0) > 0
      || (summary.suspicious_text_found?.length ?? 0) > 0;
    const hasIPs = summary.ip_addresses_found?.length > 0;

    if (hasIndicators) {
      return (
        <span 
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold"
          style={{ background: 'rgba(239,68,68,0.15)', color: '#ef4444' }}
        >
          <AlertTriangle size={12} />
          Indicator match
        </span>
      );
    } else if (hasIPs) {
      return (
        <span 
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold"
          style={{ background: 'rgba(245,158,11,0.15)', color: '#f59e0b' }}
        >
          <Shield size={12} />
          Review
        </span>
      );
    } else {
      return (
        <span 
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold"
          style={{ background: 'rgba(34,197,94,0.15)', color: '#22c55e' }}
        >
          <CheckCircle2 size={12} />
          Not confirmed
        </span>
      );
    }
  };

  const cardStyle = {
    background: isLight ? '#ffffff' : 'var(--color-surface)',
    border: `1px solid var(--color-border)`,
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <Loader2 size={32} className="animate-spin mx-auto mb-3" style={{ color: 'var(--color-gold)' }} />
          <p style={{ color: '#6b7280' }}>Loading evidence summary...</p>
        </div>
      </div>
    );
  }

  if (!summaryData || summaryData.total_files === 0) {
    return (
      <div className="rounded-xl p-10 text-center" style={cardStyle}>
        <FileText size={40} className="mx-auto mb-4 opacity-50" style={{ color: '#6b7280' }} />
        <h3 className="text-lg font-semibold mb-2" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
          No Evidence Files Yet
        </h3>
        <p className="text-sm mb-4" style={{ color: '#6b7280' }}>
          {summaryData?.source === 'backend'
            ? 'No evidence files are currently persisted for this case.'
            : 'No evidence summary is available. Upload evidence or check the backend connection.'}
        </p>
        {summaryData?.source === 'local' && summaryError && (
          <p className="mb-4 text-xs" style={{ color: 'var(--color-muted-foreground)' }}>
            Backend summary unavailable: {summaryError}. Browser-local data is not confirmed as persisted.
          </p>
        )}
        <Link
          to={`/cases/${caseId}/evidence`}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold"
          style={{ background: 'var(--color-gold)', color: '#111111' }}
        >
          Upload Evidence
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {summaryData.source === 'local' && (
        <div
          className="rounded-lg border px-4 py-3 text-xs"
          role="status"
          style={{ background: 'rgba(217,119,6,0.08)', borderColor: 'rgba(217,119,6,0.3)', color: '#d97706' }}
        >
          Showing browser-local analysis. Backend summary data is unavailable or has no processed evidence.
        </div>
      )}
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <Link
              to={`/cases/${caseId}/evidence`}
              className="p-2 rounded-lg hover:opacity-80"
              style={{ background: 'var(--color-surface-2)' }}
            >
              <ArrowLeft size={18} style={{ color: 'var(--color-foreground)' }} />
            </Link>
            <h1 className="text-2xl font-bold" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
              Evidence Summary
            </h1>
            <span className="rounded-full border px-2 py-1 text-[10px] font-medium" style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-foreground)' }}>
              {summaryData.source === 'backend' ? 'Backend-persisted' : 'Browser-local fallback'}
            </span>
          </div>
          <p className="text-sm" style={{ color: '#6b7280' }}>
            {summaryData.source === 'backend'
              ? `Persisted summary records for ${summaryData.total_files} evidence file${summaryData.total_files !== 1 ? 's' : ''}`
              : `Browser-local preview for ${summaryData.total_files} evidence file${summaryData.total_files !== 1 ? 's' : ''}`}
          </p>
          {summaryError && (
            <p className="mt-1 text-xs" style={{ color: 'var(--color-muted-foreground)' }} role="status">
              Backend summary unavailable: {summaryError}. Local results are not confirmed as persisted findings.
            </p>
          )}
        </div>
        <button
          onClick={() => void fetchSummary()}
          className="px-4 py-2 rounded-lg text-sm font-medium hover:opacity-80"
          style={{ background: 'var(--color-surface-2)', color: 'var(--color-foreground)' }}
        >
          Refresh
        </button>
      </div>

      {summaryData.summaries.some((summary) => summary.processing_outcome === 'partial' || (summary.files_failed ?? 0) > 0) && (
        <div className="rounded-lg border px-4 py-3 text-xs" role="status"
          style={{ background: 'rgba(217,119,6,0.08)', borderColor: 'rgba(217,119,6,0.3)', color: '#d97706' }}>
          Some archive members could not be parsed. Review each evidence card's processing details; successful members remain available and failed members are not treated as analyzed.
        </div>
      )}

      {/* Summary Cards */}
      <div className="space-y-4">
        {summaryData.summaries.map((summary) => (
          <div key={summary.evidence_id} className="rounded-xl p-6" style={cardStyle}>
            {/* Header */}
            <div className="flex items-start justify-between mb-4 pb-4 border-b" style={{ borderColor: 'var(--color-border)' }}>
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  <FileText size={20} style={{ color: 'var(--color-gold)' }} />
                  <h3 className="font-semibold" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
                    {summary.original_filename}
                  </h3>
                  {getSuspiciousBadge(summary)}
                </div>
                <div className="flex items-center gap-4 text-xs" style={{ color: '#6b7280' }}>
                  <span className="flex items-center gap-1">
                    <Clock size={12} />
                    {summary.is_local
                      ? summary.uploaded_at
                        ? `Local analysis completed ${new Date(summary.uploaded_at).toLocaleString()}`
                        : 'Local evidence'
                      : new Date(summary.uploaded_at).toLocaleString()}
                  </span>
                  {summary.is_archive && (
                    <span className="font-medium" style={{ color: 'var(--color-gold)' }}>
                      Archive: {summary.files_processed} files
                    </span>
                  )}
                  <span className="capitalize">{summary.analysis_status}</span>
                </div>
              </div>
              {summary.threat_assessment_status && (
                <div className="text-right">
                  <div className="text-xs mb-1" style={{ color: '#6b7280' }}>
                    Communication indicators
                  </div>
                  <div className="text-xs font-semibold" role="status">
                    {summary.threat_assessment_status === 'review_required'
                      ? 'Review rule-matched excerpts'
                      : summary.threat_assessment_status === 'no_configured_indicators'
                        ? 'No configured rule matched; this does not establish safety'
                        : 'Not assessed'}
                  </div>
                </div>
              )}
            </div>

            {/* Content Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Suspicious Text */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <AlertTriangle size={16} style={{ color: '#ef4444' }} />
                  <h4 className="text-sm font-semibold" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
                    Rule-matched excerpts
                  </h4>
                </div>
                {summary.suspicious_text_found?.length > 0 ? (
                  <div className="space-y-1.5">
                    {summary.suspicious_text_found.slice(0, 3).map((text, idx) => (
                      <div 
                        key={idx}
                        className="text-xs p-2 rounded"
                        style={{ background: 'rgba(239,68,68,0.08)', color: '#ef4444' }}
                      >
                        {text.length > 60 ? text.substring(0, 60) + '...' : text}
                      </div>
                    ))}
                    {summary.suspicious_text_found.length > 3 && (
                      <div className="text-xs" style={{ color: '#6b7280' }}>
                        +{summary.suspicious_text_found.length - 3} more
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs" style={{ color: '#6b7280' }}>
                    {summary.threat_assessment_status === 'no_configured_indicators'
                      ? 'No configured indicator matched. This does not establish that the communication is safe.'
                      : 'No communication indicator assessment is available for this evidence.'}
                  </p>
                )}
              </div>

              {/* IP Addresses */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Wifi size={16} style={{ color: '#3b82f6' }} />
                  <h4 className="text-sm font-semibold" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
                    IP Addresses
                  </h4>
                </div>
                {summary.ip_addresses_found?.length > 0 ? (
                  <div className="space-y-1.5">
                    {summary.ip_addresses_found.slice(0, 5).map((ip, idx) => (
                      <div 
                        key={idx}
                        className="text-xs font-mono px-2 py-1 rounded"
                        style={{ background: 'var(--color-surface-2)', color: '#3b82f6' }}
                      >
                        {ip}
                      </div>
                    ))}
                    {summary.ip_addresses_found.length > 5 && (
                      <div className="text-xs" style={{ color: '#6b7280' }}>
                        +{summary.ip_addresses_found.length - 5} more
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs" style={{ color: '#6b7280' }}>No IP addresses found</p>
                )}
              </div>

              {/* Locations */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <MapPin size={16} style={{ color: '#22c55e' }} />
                  <h4 className="text-sm font-semibold" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
                    Locations
                  </h4>
                </div>
                {summary.locations_found?.length > 0 ? (
                  <div className="space-y-1.5">
                    {summary.locations_found.slice(0, 3).map((loc, idx) => (
                      <div 
                        key={idx}
                        className="text-xs p-2 rounded"
                        style={{ background: 'var(--color-surface-2)' }}
                      >
                        <div className="font-semibold mb-0.5" style={{ color: '#22c55e' }}>
                          {loc.type === 'gps_exif' ? 'GPS' : 'Text mention'}
                        </div>
                        <div className="font-mono" style={{ color: '#6b7280' }}>
                          {loc.location_string || loc.location_name || 
                           `${loc.latitude?.toFixed(4)}, ${loc.longitude?.toFixed(4)}`}
                        </div>
                      </div>
                    ))}
                    {summary.locations_found.length > 3 && (
                      <div className="text-xs" style={{ color: '#6b7280' }}>
                        +{summary.locations_found.length - 3} more
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs" style={{ color: '#6b7280' }}>No locations found</p>
                )}
              </div>
            </div>

            {/* Deterministic financial and geospatial review results */}
            {(summary.financial_case_analysis || summary.location_track_analysis) && (
              <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
                {summary.financial_case_analysis && (
                  <section className="rounded-lg border p-4" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface-2)' }}>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h4 className="text-sm font-semibold" style={{ color: 'var(--color-foreground)' }}>Financial review candidates</h4>
                      <span className="text-xs" style={{ color: 'var(--color-muted-foreground)' }}>
                        {summary.financial_case_analysis.alert_count ?? summary.financial_case_analysis.alerts?.length ?? 0} candidate(s)
                      </span>
                    </div>
                    {summary.financial_case_analysis.alerts?.length ? (
                      <div className="space-y-2">
                        {summary.financial_case_analysis.alerts.slice(0, 4).map((alert, idx) => (
                          <div key={idx} className="rounded-md p-3" style={{ background: 'var(--color-surface)' }}>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold" style={{ color: 'var(--color-foreground)' }}>
                                {String(alert.pattern ?? 'Financial review pattern')}
                              </span>
                              <span className="text-[10px] uppercase" style={{ color: 'var(--color-muted-foreground)' }}>
                                {String(alert.severity ?? 'review')}
                              </span>
                            </div>
                            <p className="mt-1 text-xs" style={{ color: 'var(--color-muted-foreground)' }}>
                              {String(alert.interpretation ?? 'Review the source transactions and context.')}
                            </p>
                          </div>
                        ))}
                        {(summary.financial_case_analysis.alerts.length > 4) && (
                          <p className="text-xs" style={{ color: 'var(--color-muted-foreground)' }}>
                            +{summary.financial_case_analysis.alerts.length - 4} more candidate(s)
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs" style={{ color: 'var(--color-muted-foreground)' }}>
                        No deterministic financial review candidates were generated from the extracted transactions.
                      </p>
                    )}
                    <p className="mt-3 text-[11px]" style={{ color: 'var(--color-muted-foreground)' }}>
                      Statistical patterns are review leads, not proof of fraud, money laundering or structuring.
                    </p>
                  </section>
                )}

                {summary.location_track_analysis && (
                  <section className="rounded-lg border p-4" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface-2)' }}>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h4 className="text-sm font-semibold" style={{ color: 'var(--color-foreground)' }}>Geospatial review</h4>
                      <span className="text-xs" style={{ color: 'var(--color-muted-foreground)' }}>
                        {summary.location_track_analysis.valid_observations ?? 0} valid observation(s)
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div><span style={{ color: 'var(--color-muted-foreground)' }}>Proximity candidates: </span><strong>{summary.location_track_analysis.proximity_candidates?.length ?? 0}</strong></div>
                      <div><span style={{ color: 'var(--color-muted-foreground)' }}>Movement segments: </span><strong>{summary.location_track_analysis.movement_segments?.length ?? 0}</strong></div>
                      <div><span style={{ color: 'var(--color-muted-foreground)' }}>Metadata flags: </span><strong>{summary.location_track_analysis.metadata_consistency_flags?.length ?? 0}</strong></div>
                      <div><span style={{ color: 'var(--color-muted-foreground)' }}>Speed flags: </span><strong>{summary.location_track_analysis.speed_review_flags?.length ?? 0}</strong></div>
                    </div>
                    {(summary.location_track_analysis.metadata_consistency_flags?.length ?? 0) > 0 && (
                      <div className="mt-3 space-y-2">
                        {summary.location_track_analysis.metadata_consistency_flags!.slice(0, 3).map((flag, idx) => (
                          <p key={idx} className="text-xs" style={{ color: 'var(--color-muted-foreground)' }}>
                            {String(flag.interpretation ?? flag.type ?? 'Metadata consistency flag')}
                          </p>
                        ))}
                      </div>
                    )}
                    <p className="mt-3 text-[11px]" style={{ color: 'var(--color-muted-foreground)' }}>
                      GPS authenticity cannot be verified from metadata alone. Proximity and movement outputs are device-level review candidates, not proof of a person's presence or travel.
                    </p>
                  </section>
                )}
              </div>
            )}

            {summary.parse_failures?.length ? (
              <div className="mt-4 rounded-lg border p-3" style={{ borderColor: 'rgba(217,119,6,0.3)', background: 'rgba(217,119,6,0.06)' }}>
                <h4 className="text-xs font-semibold" style={{ color: '#d97706' }}>Parser failures ({summary.files_failed ?? summary.parse_failures.length})</h4>
                <div className="mt-2 space-y-1">
                  {summary.parse_failures.slice(0, 3).map((failure, idx) => (
                    <p key={idx} className="text-xs" style={{ color: 'var(--color-muted-foreground)' }}>
                      {String(failure.source_file ?? 'Unknown artifact')}: {String(failure.error ?? 'Parser failed')}
                    </p>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Additional Entities */}
            {summary.entities_found && (
              <div className="mt-4 pt-4 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <h4 className="text-sm font-semibold mb-3" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
                  Additional Findings
                </h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  {summary.entities_found.emails && summary.entities_found.emails.length > 0 && (
                    <div>
                      <span style={{ color: '#6b7280' }}>Emails: </span>
                      <span className="font-semibold" style={{ color: 'var(--color-foreground)' }}>
                        {summary.entities_found.emails.length}
                      </span>
                    </div>
                  )}
                  {summary.entities_found.phones && summary.entities_found.phones.length > 0 && (
                    <div>
                      <span style={{ color: '#6b7280' }}>Phones: </span>
                      <span className="font-semibold" style={{ color: 'var(--color-foreground)' }}>
                        {summary.entities_found.phones.length}
                      </span>
                    </div>
                  )}
                  {summary.entities_found.crypto_wallets && summary.entities_found.crypto_wallets.length > 0 && (
                    <div>
                      <span style={{ color: '#6b7280' }}>Crypto Wallets: </span>
                      <span className="font-semibold" style={{ color: 'var(--color-foreground)' }}>
                        {summary.entities_found.crypto_wallets.length}
                      </span>
                    </div>
                  )}
                  {summary.entities_found.urls && summary.entities_found.urls.length > 0 && (
                    <div>
                      <span style={{ color: '#6b7280' }}>URLs: </span>
                      <span className="font-semibold" style={{ color: 'var(--color-foreground)' }}>
                        {summary.entities_found.urls.length}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Message if analysis not complete */}
            {summary.message && (
              <div className="mt-4 p-3 rounded text-xs" style={{ background: 'var(--color-surface-2)', color: '#6b7280' }}>
                {summary.message}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

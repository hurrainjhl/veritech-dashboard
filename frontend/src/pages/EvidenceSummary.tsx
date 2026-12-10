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
  ip_addresses_found: string[];
  locations_found: LocationData[];
  threat_score?: number;
  threat_level?: string;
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

  useEffect(() => {
    if (caseId) {
      void fetchSummary();
    }
  }, [caseId]);

  const buildLocalSummary = (): SummaryResponse => {
    const entities = localResult?.entities ?? [];
    const files = localWorkspace.files;
    if (!localResult && files.length === 0) {
      return { case_id: caseId ?? '', total_files: 0, summaries: [], source: 'local' };
    }

    const riskScore: Record<string, number> = {
      Low: 0.1,
      Medium: 0.4,
      High: 0.7,
      Critical: 0.95,
    };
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
        ip_addresses_found: entities
          .filter((entity) => entity.type === 'IP Address')
          .map((entity) => entity.value),
        locations_found: locations,
        threat_score: localResult ? riskScore[localResult.riskLevel] ?? 0 : undefined,
        threat_level: localResult?.riskLevel.toLowerCase(),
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

  const fetchSummary = async () => {
    setLoading(true);

    try {
      const data = await api.getSummary(caseId ?? '');
      if (
        data
        && typeof data === 'object'
        && Array.isArray(data.summaries)
        && data.summaries.length > 0
      ) {
        setSummaryData({ ...data, source: 'backend' });
        return;
      }
      setSummaryData(buildLocalSummary());
    } catch {
      setSummaryData(buildLocalSummary());
    } finally {
      setLoading(false);
    }
  };

  const getSuspiciousBadge = (summary: SummaryData) => {
    const hasThreats = summary.suspicious_text_found?.length > 0;
    const hasIPs = summary.ip_addresses_found?.length > 0;
    const hasThreatScore = (summary.threat_score ?? 0) > 0.5;

    if (hasThreats || hasThreatScore) {
      return (
        <span 
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold"
          style={{ background: 'rgba(239,68,68,0.15)', color: '#ef4444' }}
        >
          <AlertTriangle size={12} />
          Suspicious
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
          Clean
        </span>
      );
    }
  };

  const getThreatLevelColor = (level?: string) => {
    switch (level) {
      case 'critical': return '#ef4444';
      case 'high': return '#f59e0b';
      case 'medium': return '#eab308';
      case 'low': return '#22c55e';
      default: return '#6b7280';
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
          Upload evidence files to see the analysis summary here.
        </p>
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
          </div>
          <p className="text-sm" style={{ color: '#6b7280' }}>
            Analysis results from {summaryData.total_files} evidence file{summaryData.total_files !== 1 ? 's' : ''}
          </p>
        </div>
        <button
          onClick={fetchSummary}
          className="px-4 py-2 rounded-lg text-sm font-medium hover:opacity-80"
          style={{ background: 'var(--color-surface-2)', color: 'var(--color-foreground)' }}
        >
          Refresh
        </button>
      </div>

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
              {summary.threat_level && summary.threat_level !== 'none' && (
                <div className="text-right">
                  <div className="text-xs mb-1" style={{ color: '#6b7280' }}>Threat Level</div>
                  <div 
                    className="px-3 py-1 rounded-full text-xs font-bold uppercase"
                    style={{ 
                      background: `${getThreatLevelColor(summary.threat_level)}20`,
                      color: getThreatLevelColor(summary.threat_level)
                    }}
                  >
                    {summary.threat_level}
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
                    Suspicious Text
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
                  <p className="text-xs" style={{ color: '#6b7280' }}>No suspicious text detected</p>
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

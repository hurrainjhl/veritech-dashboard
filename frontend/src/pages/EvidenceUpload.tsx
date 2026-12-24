import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Upload,
  FileText,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Search,
  ShieldCheck,
  Plus,
  FolderOpen,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCases } from '../context/CaseContext';
import { useTheme } from '../context/ThemeContext';
import { useForensics } from '../context/ForensicsContext';
import { useToast } from '../context/ToastContext';
import { parseEvidence, parseFolderEvidence } from '../lib/forensics';
import { readFileAsBinaryBlob } from '../lib/folderReader';
import {
  CaseRow,
  EvidenceRow,
  getCase,
  listEvidence,
  uploadAndRegisterEvidence,
} from '../lib/db';

interface PendingUploadItem {
  tempId: string;
  name: string;
  size: number;
  state: 'uploading' | 'parsing' | 'error';
  errorMessage?: string;
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

export function EvidenceUpload() {
  const { id: routeCaseId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { cases, activeCase, setActiveCaseId } = useCases();
  const { theme } = useTheme();
  const { saveResult } = useForensics();
  const { notify, dismiss } = useToast();
  const isLight = theme === 'light';

  const effectiveCaseId = routeCaseId || activeCase?.id || null;

  const [currentCase, setCurrentCase] = useState<CaseRow | null>(activeCase);
  const [evidenceList, setEvidenceList] = useState<EvidenceRow[]>([]);
  const [pendingUploads, setPendingUploads] = useState<PendingUploadItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [crossAlertCount, setCrossAlertCount] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (routeCaseId) setActiveCaseId(routeCaseId);
  }, [routeCaseId, setActiveCaseId]);

  const loadCaseAndEvidence = useCallback(async () => {
    if (!effectiveCaseId) {
      setCurrentCase(null);
      setEvidenceList([]);
      return;
    }
    setLoadingList(true);
    setListError(null);
    try {
      const matched = cases.find((c) => c.id === effectiveCaseId);
      const [caseRow, evidenceRows] = await Promise.all([
        matched ? Promise.resolve(matched) : getCase(effectiveCaseId),
        listEvidence(effectiveCaseId),
      ]);
      setCurrentCase(caseRow);
      setEvidenceList(evidenceRows);
    } catch (err: unknown) {
      setListError(err instanceof Error ? err.message : 'Unable to load evidence');
    } finally {
      setLoadingList(false);
    }
  }, [effectiveCaseId, cases]);

  useEffect(() => {
    void loadCaseAndEvidence();
  }, [loadCaseAndEvidence]);

  const uploadFiles = async (fileList: File[]) => {
    if (!user || !effectiveCaseId) return;
    const caseName = currentCase?.case_name ?? 'Unknown Case';

    if (fileList.length === 0) return;

    // Single file: register individually, then parse
    if (fileList.length === 1) {
      const file = fileList[0];
      const tempId = `${file.name}-${Date.now()}-${Math.random()}`;
      const processingToastId = notify('Processing 1 file... Please wait.', 'loading');
      setPendingUploads((prev) => [
        { tempId, name: file.name, size: file.size, state: 'uploading' },
        ...prev,
      ]);
      try {
        const extension = file.name.split('.').pop()?.toLowerCase() || '';
        const isDiskImage = ['e01', 'ex01', 'dd', 'raw', 'img', '001', 'vhd', 'vhdx', 'vmdk'].includes(extension);
        if (file.size > 50 * 1024 * 1024 * 1024) {
          throw new Error('Evidence files must be 50 GB or smaller.');
        }
        // Disk images and large files go directly to the backend. Avoid arrayBuffer()
        // so a 10-50 GB image is not copied into browser memory.
        const uploadFile = isDiskImage || file.size > 50 * 1024 * 1024
          ? file
          : new File([await readFileAsBinaryBlob(file).then(({ blob }) => blob)], file.name, {
              type: file.type || 'application/octet-stream',
            });
        const created = await uploadAndRegisterEvidence({
          caseId: effectiveCaseId,
          file: uploadFile,
          autoAnalyze: true,
        });
        setEvidenceList((prev) => [created, ...prev.filter((row) => row.id !== created.id)]);
        setPendingUploads((prev) =>
          prev.map((item) => item.tempId === tempId ? { ...item, state: 'parsing' } : item)
        );
        if (isDiskImage || file.size > 50 * 1024 * 1024) {
          setPendingUploads((prev) => prev.filter((item) => item.tempId !== tempId));
          await loadCaseAndEvidence();
          dismiss(processingToastId);
          notify('Evidence uploaded securely. Server-side forensic extraction and analysis have been queued.', 'success');
          return;
        }
        const binaryFile = uploadFile;
        const parsed = await parseEvidence(binaryFile, effectiveCaseId, caseName);
        saveResult(parsed);
        if (parsed.crossCaseAlerts.length > 0) setCrossAlertCount((n) => n + parsed.crossCaseAlerts.length);
        setPendingUploads((prev) => prev.filter((item) => item.tempId !== tempId));
        await loadCaseAndEvidence();
        dismiss(processingToastId);
        notify(
          `Evidence processed! Found ${parsed.entities.length} entities and ${parsed.crossCaseAlerts.length} alerts.`,
          'success',
        );
        if (parsed.crossCaseAlerts.length > 0) {
          notify('High Priority: Shared entity found in previous investigations!', 'warning');
        }
      } catch (err: unknown) {
        await loadCaseAndEvidence();
        const message = err instanceof Error ? err.message : `Processing failed for ${file.name}`;
        setPendingUploads((prev) =>
          prev.map((item) => item.tempId === tempId ? { ...item, state: 'error', errorMessage: message } : item)
        );
        dismiss(processingToastId);
        notify(message, 'error');
      }
      return;
    }

    // Multiple files (folder): register each, then parse together
    const tempId = `folder-${Date.now()}`;
    const label = `${fileList.length} files`;
    const processingToastId = notify(
      `Processing ${fileList.length} files... Please wait.`,
      'loading',
    );
    setPendingUploads((prev) => [
      { tempId, name: label, size: fileList.reduce((s, f) => s + f.size, 0), state: 'uploading' },
      ...prev,
    ]);
    try {
      // Register each file after reading its actual binary ArrayBuffer/Blob
      const rows: EvidenceRow[] = [];
      const binaryFiles: File[] = [];
      for (const file of fileList) {
        const { blob } = await readFileAsBinaryBlob(file);
        const binaryFile = new File([blob], file.name, { type: file.type || 'application/octet-stream' });
        binaryFiles.push(binaryFile);
        const r = await uploadAndRegisterEvidence({
          caseId: effectiveCaseId,
          file: binaryFile,
          autoAnalyze: true,
        });
        rows.push(r);
      }
      setEvidenceList((prev) => [...rows, ...prev]);
      setPendingUploads((prev) =>
        prev.map((item) => item.tempId === tempId ? { ...item, state: 'parsing' } : item)
      );
      const parsed = await parseFolderEvidence(binaryFiles, effectiveCaseId, caseName);
      saveResult(parsed);
      if (parsed.crossCaseAlerts.length > 0) setCrossAlertCount((n) => n + parsed.crossCaseAlerts.length);
      setPendingUploads((prev) => prev.filter((item) => item.tempId !== tempId));
      await loadCaseAndEvidence();
      dismiss(processingToastId);
      notify(
        `Evidence processed! Found ${parsed.entities.length} entities and ${parsed.crossCaseAlerts.length} alerts.`,
        'success',
      );
      if (parsed.crossCaseAlerts.length > 0) {
        notify('High Priority: Shared entity found in previous investigations!', 'warning');
      }
    } catch (err: unknown) {
      await loadCaseAndEvidence();
      const message = err instanceof Error ? err.message : 'Folder processing failed';
      setPendingUploads((prev) =>
        prev.map((item) => item.tempId === tempId ? { ...item, state: 'error', errorMessage: message } : item)
      );
      dismiss(processingToastId);
      notify(message, 'error');
    }
  };

  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = () => setIsDragging(false);
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) void uploadFiles(Array.from(e.dataTransfer.files));
  };
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      void uploadFiles(Array.from(e.target.files));
      e.target.value = '';
    }
  };

  const distinctTypes = Array.from(new Set(evidenceList.map((e) => e.file_type))).filter(Boolean);
  const filteredEvidence = evidenceList.filter((item) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      item.file_name.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q) ||
      (item.sha256_hash ?? '').toLowerCase().includes(q);
    const matchesType = typeFilter === 'all' || item.file_type === typeFilter;
    const matchesStatus = statusFilter === 'all' || item.status.toLowerCase() === statusFilter.toLowerCase();
    return matchesSearch && matchesType && matchesStatus;
  });

  const cardStyle = {
    background: isLight ? '#ffffff' : 'var(--color-surface)',
    border: `1px solid var(--color-border)`,
  };
  const inputStyle = {
    background: isLight ? '#f9fafb' : 'var(--color-surface-2)',
    border: `1px solid var(--color-border)`,
    color: isLight ? '#111827' : 'var(--color-foreground)',
  };
  const statusPill = (status: EvidenceRow['status']) => {
    switch (status) {
      case 'Pending':    return { bg: 'rgba(245,158,11,0.14)',  color: '#f59e0b' };
      case 'Processing': return { bg: 'rgba(59,130,246,0.14)',  color: '#3b82f6' };
      case 'Analyzed':   return { bg: 'rgba(34,197,94,0.14)',   color: '#22c55e' };
      case 'Failed':       return { bg: 'rgba(239,68,68,0.14)', color: '#ef4444' };
      case 'Unsupported':  return { bg: 'rgba(107,114,128,0.16)', color: '#9ca3af' };
      case 'Corrupt':      return { bg: 'rgba(239,68,68,0.14)', color: '#ef4444' };
      case 'Type mismatch':return { bg: 'rgba(245,158,11,0.14)', color: '#f59e0b' };
      case 'Unknown':      return { bg: 'rgba(107,114,128,0.16)', color: '#9ca3af' };
    }
  };

  if (!effectiveCaseId) {
    return (
      <div className="rounded-xl p-10 text-center max-w-xl mx-auto mt-10" style={cardStyle}>
        <FolderOpen size={36} className="mx-auto mb-3 opacity-50" style={{ color: '#6b7280' }} />
        <h2 className="text-lg font-semibold" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
          Select or create a case first
        </h2>
        <p className="text-xs mt-1.5 mb-5" style={{ color: '#6b7280' }}>
          All evidence uploads are linked to a case with SHA-256 chain-of-custody tracking.
        </p>
        <Link
          to="/cases"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold"
          style={{ background: 'var(--color-gold)', color: '#111111' }}
        >
          <Plus size={14} /> Go to Cases
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6" style={{ animation: 'fadein 0.4s ease' }}>
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
            Evidence Workspace
          </h1>
          <p className="text-xs mt-1" style={{ color: '#6b7280' }}>
Evidence is uploaded to the local VERITECH backend, validated by content, and queued for server-side analysis when a compatible parser is available.
            {currentCase && (
              <span className="ml-2 font-mono">
                · {currentCase.case_number || currentCase.id.slice(0, 8)} ({currentCase.case_name})
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {effectiveCaseId && (
            <Link
              to={`/cases/${effectiveCaseId}/summary`}
              className="px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer"
              style={{ background: 'var(--color-gold)', color: '#111111' }}
            >
              View Summary
            </Link>
          )}
          {cases.length > 1 && (
            <select
              value={effectiveCaseId}
              onChange={(e) => navigate(`/cases/${e.target.value}/evidence`)}
              className="px-3 py-2 rounded-lg text-xs font-medium outline-none cursor-pointer"
              style={inputStyle}
            >
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.case_number ? `${c.case_number} · ` : ''}{c.case_name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => navigate('/cases')}
            className="px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer"
            style={{ background: isLight ? '#fff' : 'var(--color-surface)', border: `1px solid var(--color-border)`, color: isLight ? '#374151' : 'var(--color-foreground)' }}
          >
            All cases
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
            style={{ background: 'var(--color-gold)', color: '#111111' }}
          >
            <Plus size={14} /> Add evidence
          </button>
        </div>
      </div>

      {/* Top row: Drop zone + Integrity card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Drop zone */}
        <div className="lg:col-span-2 rounded-xl p-5" style={cardStyle}>
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className="rounded-xl border-2 border-dashed p-10 text-center cursor-pointer transition-all"
            style={{
              borderColor: isDragging ? 'var(--color-gold)' : 'rgba(232,184,75,0.4)',
              background: isDragging ? 'rgba(232,184,75,0.05)' : 'transparent',
            }}
          >
            <div className="mx-auto w-11 h-11 rounded-lg flex items-center justify-center mb-4"
              style={{ background: 'rgba(232,184,75,0.1)', color: 'var(--color-gold)' }}>
              <Upload size={20} />
            </div>
            <h2 className="text-base font-semibold" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
              {isDragging ? 'Drop files to ingest' : 'Drop evidence here — parsed locally'}
            </h2>
            <p className="text-xs mt-1.5 mb-5" style={{ color: '#6b7280' }}>
              TXT, JSON, CSV, LOG, HTML — entities extracted by regex, no network required
            </p>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
              className="inline-flex items-center justify-center px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
              style={{ background: 'var(--color-gold)', color: '#111111' }}
            >
              Browse files
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); folderInputRef.current?.click(); }}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer border"
              style={{ borderColor: 'rgba(232,184,75,0.4)', color: 'var(--color-gold)' }}
            >
              <FolderOpen size={13} />
              Upload folder
            </button>
            <input ref={fileInputRef} type="file" multiple onChange={handleFileSelect} className="hidden" />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              // @ts-expect-error – webkitdirectory is non-standard
              webkitdirectory=""
              onChange={handleFileSelect}
              className="hidden"
            />
          </div>

          {/* Pending uploads */}
          {pendingUploads.length > 0 && (
            <div className="mt-4 space-y-2">
              {pendingUploads.map((item) => (
                <div
                  key={item.tempId}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-lg text-xs"
                  style={{
                    background: item.state === 'error' ? 'rgba(239,68,68,0.08)' : 'var(--color-surface-2)',
                    border: `1px solid ${item.state === 'error' ? 'rgba(239,68,68,0.25)' : 'var(--color-border)'}`,
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.state === 'error' ? (
                      <AlertCircle size={14} className="flex-shrink-0" style={{ color: '#ef4444' }} />
                    ) : (
                      <Loader2 size={14} className="animate-spin flex-shrink-0" style={{ color: 'var(--color-gold)' }} />
                    )}
                    <div className="truncate">
                      <span className="font-medium">{item.name}</span>
                      <span className="ml-2" style={{ color: '#6b7280' }}>({formatFileSize(item.size)})</span>
                      {item.errorMessage && (
                        <div className="text-[11px] mt-0.5" style={{ color: '#ef4444' }}>{item.errorMessage}</div>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] font-medium flex-shrink-0 ml-3" style={{ color: item.state === 'error' ? '#ef4444' : 'var(--color-gold)' }}>
                    {item.state === 'uploading' ? 'Hashing…' : item.state === 'parsing' ? 'Parsing…' : 'Failed'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Integrity card */}
        <div className="rounded-xl p-6" style={cardStyle}>
          <div className="flex items-center gap-2 mb-1">
            <ShieldCheck size={16} style={{ color: '#22c55e' }} />
            <h2 className="text-sm font-semibold" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
              Integrity by design
            </h2>
          </div>
          <p className="text-xs mb-5 pb-4 border-b" style={{ color: '#6b7280', borderColor: 'var(--color-border)' }}>
            Original evidence is never modified.
          </p>
          <div className="space-y-4">
            {[
              { title: 'SHA-256 integrity', desc: 'Calculated and stored by the backend at ingestion' },
              { title: 'Content validation', desc: 'Server checks file signatures and extension consistency' },
              { title: 'Controlled processing', desc: 'Only identified formats with a registered parser are queued' },
            ].map((item) => (
              <div key={item.title} className="flex items-start gap-2.5">
                <CheckCircle2 size={15} className="mt-0.5 flex-shrink-0" style={{ color: '#22c55e' }} />
                <div>
                  <div className="text-xs font-semibold" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
                    {item.title}
                  </div>
                  <div className="text-[11px]" style={{ color: '#6b7280' }}>{item.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom row: Evidence table + Cross-case alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Evidence table */}
        <div className="lg:col-span-2 rounded-xl p-6" style={cardStyle}>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm font-semibold" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
                Uploaded evidence
              </h2>
              <span className="text-xs" style={{ color: '#6b7280' }}>
                {evidenceList.length} item{evidenceList.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-2.5 mb-5">
            <div className="flex-1 relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: '#6b7280' }} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name or hash"
                className="w-full pl-9 pr-3 py-2 rounded-lg text-xs outline-none"
                style={inputStyle}
              />
            </div>
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="px-3 py-2 rounded-lg text-xs outline-none cursor-pointer" style={inputStyle}>
              <option value="all">All types</option>
              {distinctTypes.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-lg text-xs outline-none cursor-pointer" style={inputStyle}>
              <option value="all">Status</option>
              <option value="Pending">Pending</option>
              <option value="Processing">Processing</option>
              <option value="Analyzed">Analyzed</option>
              <option value="Failed">Failed</option>
              <option value="Unsupported">Unsupported</option>
              <option value="Corrupt">Corrupt</option>
              <option value="Type mismatch">Type mismatch</option>
              <option value="Unknown">Unknown</option>
            </select>
          </div>

          {listError && (
            <div className="mb-4 px-4 py-3 rounded-lg text-xs flex items-start gap-2" style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.25)' }}>
              <AlertCircle size={15} className="mt-0.5 flex-shrink-0" /><span>{listError}</span>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-[10px] uppercase tracking-wider" style={{ color: '#6b7280', borderColor: 'var(--color-border)' }}>
                  <th className="py-2.5 pr-4 font-semibold">File / Evidence ID</th>
                  <th className="py-2.5 pr-4 font-semibold">Size</th>
                  <th className="py-2.5 pr-4 font-semibold">Added</th>
                  <th className="py-2.5 pr-4 font-semibold">Hash</th>
                  <th className="py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
                {loadingList ? (
                  <tr><td colSpan={5} className="py-10 text-center" style={{ color: '#6b7280' }}>
                    <Loader2 size={16} className="inline animate-spin mr-2" />Loading…
                  </td></tr>
                ) : filteredEvidence.length === 0 ? (
                  <tr><td colSpan={5} className="py-10 text-center" style={{ color: '#6b7280' }}>
                    {evidenceList.length === 0
                      ? 'No evidence uploaded yet. Drop files above to start.'
                      : 'No evidence matches your filters.'}
                  </td></tr>
                ) : (
                  filteredEvidence.map((item) => {
                    const pill = statusPill(item.status);
                    const shortHash = item.sha256_hash
                      ? `${item.sha256_hash.slice(0, 6)}…${item.sha256_hash.slice(-4)}`
                      : '—';
                    return (
                      <tr key={item.id} className="transition hover:opacity-80">
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0" style={{ background: 'var(--color-surface-2)', color: '#6b7280' }}>
                              <FileText size={14} />
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold truncate max-w-[200px]" title={item.file_name} style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
                                {item.file_name}
                              </div>
                              <div className="text-[10px] font-mono" style={{ color: '#6b7280' }}>
                                EV-{item.id.slice(0, 6).toUpperCase()} · {item.file_type}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-4 tabular-nums" style={{ color: '#9ca3af' }}>{formatFileSize(item.file_size)}</td>
                        <td className="py-3 pr-4" style={{ color: '#9ca3af' }}>{new Date(item.created_at).toLocaleDateString()}</td>
                        <td className="py-3 pr-4 font-mono text-[11px]" title={item.sha256_hash ?? undefined} style={{ color: '#9ca3af' }}>{shortHash}</td>
                        <td className="py-3">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium" style={{ background: pill.bg, color: pill.color }}>
                            <span className="w-1.5 h-1.5 rounded-full bg-current" />{item.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 pt-3 border-t text-[11px]" style={{ color: '#6b7280', borderColor: 'var(--color-border)' }}>
            Evidence is stored by the configured backend. SHA-256 is recorded at ingestion. Case:{' '}
            <span className="font-mono">{currentCase?.case_number || effectiveCaseId.slice(0, 8)}</span>
          </div>
        </div>

        {/* Cross-case alerts */}
        <div className="rounded-xl p-6" style={cardStyle}>
          <div className="flex items-center justify-between mb-1">
            <h2 className="text-sm font-semibold" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
              Cross-case alerts
            </h2>
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded"
              style={
                crossAlertCount > 0
                  ? { background: 'rgba(239,68,68,0.15)', color: '#ef4444' }
                  : { background: 'var(--color-surface-2)', color: '#6b7280' }
              }
            >
              {String(crossAlertCount).padStart(2, '0')}
            </span>
          </div>
          <p className="text-xs mb-5 pb-4 border-b" style={{ color: '#6b7280', borderColor: 'var(--color-border)' }}>
            Connections beyond the current investigation.
          </p>

          {crossAlertCount === 0 ? (
            <div className="py-4 text-center">
              <p className="text-xs" style={{ color: '#6b7280' }}>
                No cross-case alerts yet. Alerts appear when an entity (IP, email, wallet) already exists in a previous case.
              </p>
            </div>
          ) : (
            <div className="py-2 text-center">
              <p className="text-sm font-semibold" style={{ color: '#ef4444' }}>
                {crossAlertCount} match{crossAlertCount > 1 ? 'es' : ''} found
              </p>
              <p className="text-xs mt-1" style={{ color: '#6b7280' }}>
                Check the Dashboard for full alert details.
              </p>
            </div>
          )}

          <div
            className="mt-4 rounded-lg p-3 flex items-start gap-2.5 text-[11px]"
            style={{ background: isLight ? '#f9fafb' : 'var(--color-surface-2)', border: `1px solid var(--color-border)`, color: '#6b7280' }}
          >
            <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
            <div>
              <span className="font-semibold block mb-0.5" style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}>
                Matches are leads, not conclusions.
              </span>
              Confirm the source before acting on a match.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

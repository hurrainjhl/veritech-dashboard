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
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCases } from '../context/CaseContext';
import { useToast } from '../context/ToastContext';
import { api } from '../services/api';
import {
  CaseRow,
  EvidenceRow,
  getCase,
  listEvidence,
  uploadAndRegisterEvidence,
  uploadEvidenceBatch,
} from '../lib/db';

interface PendingUploadItem {
  tempId: string;
  name: string;
  size: number;
  state: 'uploading' | 'queued' | 'error';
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
  const { notify, dismiss } = useToast();

  const effectiveCaseId = routeCaseId || activeCase?.id || null;

  const [currentCase, setCurrentCase] = useState<CaseRow | null>(activeCase);
  const [evidenceList, setEvidenceList] = useState<EvidenceRow[]>([]);
  const [pendingUploads, setPendingUploads] = useState<PendingUploadItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [isReprocessing, setIsReprocessing] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const crossAlertCount: number | null = null;

  const [searchQuery, setSearchQuery] = useState('');
  const evidenceSearchRef = useRef<HTMLInputElement>(null);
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

  const eligibleEvidence = evidenceList.filter(
    (item) =>
      item.validation_status === 'identified' &&
      item.status !== 'Processing' &&
      item.status !== 'Pending',
  );

  const reprocessCaseEvidence = useCallback(async () => {
    if (!effectiveCaseId || eligibleEvidence.length === 0 || isReprocessing) return;
    setIsReprocessing(true);
    try {
      const response = await api.analyzeCaseEvidence(
        effectiveCaseId,
        eligibleEvidence.map((item) => item.id),
      );
      notify(response.message, response.status === 'QUEUED' ? 'success' : 'warning');
      await loadCaseAndEvidence();
    } catch (error) {
      notify(
        error instanceof Error ? error.message : 'Unable to queue evidence re-analysis.',
        'error',
      );
    } finally {
      setIsReprocessing(false);
    }
  }, [effectiveCaseId, eligibleEvidence, isReprocessing, loadCaseAndEvidence, notify]);

  // Refresh backend-owned lifecycle states while evidence is queued or processing.
  useEffect(() => {
    const hasActiveEvidence = evidenceList.some((item) =>
      item.status === 'Pending' || item.status === 'Processing'
    );
    if (!effectiveCaseId || !hasActiveEvidence) return;
    const intervalId = window.setInterval(() => {
      void loadCaseAndEvidence();
    }, 5000);
    return () => window.clearInterval(intervalId);
  }, [effectiveCaseId, evidenceList, loadCaseAndEvidence]);

  const uploadFiles = async (fileList: File[]) => {
    if (!user || !effectiveCaseId) return;
    if (fileList.length === 0) return;

    // Single file: let the backend validate, store and queue the evidence
    if (fileList.length === 1) {
      const file = fileList[0];
      const tempId = `${file.name}-${Date.now()}-${Math.random()}`;
      const processingToastId = notify('Processing 1 file... Please wait.', 'loading');
      setPendingUploads((prev) => [
        { tempId, name: file.name, size: file.size, state: 'uploading' },
        ...prev,
      ]);
      try {
        const created = await uploadAndRegisterEvidence({
          caseId: effectiveCaseId,
          file,
          autoAnalyze: true,
        });
        setEvidenceList((prev) => [created, ...prev.filter((row) => row.id !== created.id)]);
        setPendingUploads((prev) =>
          prev.map((item) => item.tempId === tempId ? { ...item, state: 'queued' } : item)
        );
        setPendingUploads((prev) => prev.filter((item) => item.tempId !== tempId));
        await loadCaseAndEvidence();
        dismiss(processingToastId);
        notify(
          created.status === 'Processing'
            ? 'Evidence uploaded and queued for server-side forensic analysis.'
            : `Evidence uploaded. Backend validation status: ${created.validation_status || created.status}.`,
          ['Failed', 'Corrupt', 'Type mismatch', 'Unsupported', 'Unknown'].includes(created.status)
            ? 'warning'
            : 'success',
        );
      } catch (err: unknown) {
        await loadCaseAndEvidence();
        const message = err instanceof Error ? err.message : `Processing failed for ${file.name}`;
        const storedButNotQueued =
          err instanceof Error &&
          /Request failed \(503\): Evidence was stored, but the analysis task could not be queued\./i.test(err.message);
        if (storedButNotQueued) {
          setPendingUploads((prev) => prev.filter((item) => item.tempId !== tempId));
          dismiss(processingToastId);
          notify(
            'Evidence was stored securely, but the analysis task could not be queued. The evidence remains in this case and requires processing recovery.',
            'warning',
          );
          return;
        }
        setPendingUploads((prev) =>
          prev.map((item) => item.tempId === tempId ? { ...item, state: 'error', errorMessage: message } : item)
        );
        dismiss(processingToastId);
        notify(message, 'error');
      }
      return;
    }

    // Multiple files (including folder selections): submit one backend batch request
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
      const { response, evidence } = await uploadEvidenceBatch({
        caseId: effectiveCaseId,
        files: fileList,
        autoAnalyze: true,
      });
      setEvidenceList(evidence);
      setPendingUploads((prev) =>
        prev.map((item) => item.tempId === tempId ? { ...item, state: 'queued' } : item)
      );
      setPendingUploads((prev) => prev.filter((item) => item.tempId !== tempId));
      await loadCaseAndEvidence();
      dismiss(processingToastId);
      if (response.failed_files > 0) {
        notify(
          `Batch upload finished: ${response.uploaded_files} stored, ${response.failed_files} failed. Review evidence statuses for details.`,
          response.uploaded_files > 0 ? 'warning' : 'error',
        );
      } else {
        notify(
          `Batch upload complete: ${response.uploaded_files} files stored and handed to backend validation/analysis.`,
          'success',
        );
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
    background: 'var(--color-surface)',
    border: `1px solid var(--color-border)`,
  };
  const inputStyle = {
    background: 'var(--color-surface-2)',
    border: `1px solid var(--color-border)`,
    color: 'var(--color-foreground)',
  };
  const statusPill = (status: EvidenceRow['status']) => {
    switch (status) {
      case 'Pending':
      case 'Type mismatch':
        return { bg: 'var(--color-surface-2)', color: 'var(--color-warning)' };
      case 'Processing':
        return { bg: 'var(--color-surface-2)', color: 'var(--color-info)' };
      case 'Analyzed':
        return { bg: 'var(--color-surface-2)', color: 'var(--color-success)' };
      case 'Failed':
      case 'Corrupt':
        return { bg: 'var(--color-surface-2)', color: 'var(--color-danger)' };
      case 'Unsupported':
      case 'Unknown':
      default:
        return { bg: 'var(--color-surface-2)', color: 'var(--color-muted-foreground)' };
    }
  };

  if (!effectiveCaseId) {
    return (
      <div className="rounded-xl p-10 text-center max-w-xl mx-auto mt-10" style={cardStyle}>
        <FolderOpen size={36} className="mx-auto mb-3 opacity-50" style={{ color: 'var(--color-muted-foreground)' }} />
        <h2 className="text-lg font-semibold" style={{ color: 'var(--color-foreground)' }}>
          Select or create a case first
        </h2>
        <p className="text-xs mt-1.5 mb-5" style={{ color: 'var(--color-muted-foreground)' }}>
          All evidence uploads are linked to a case with SHA-256 chain-of-custody tracking.
        </p>
        <Link
          to="/cases"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold"
          style={{ background: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}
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
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--color-foreground)' }}>
            Evidence Workspace
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--color-muted-foreground)' }}>
Add files to this case. VERITECH checks file content and records integrity details before supported analysis begins.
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
              style={{ background: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}
            >
              Evidence summary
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
            style={{ background: 'var(--color-surface)', border: `1px solid var(--color-border)`, color: 'var(--color-foreground)' }}
          >
            All cases
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
            style={{ background: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}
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
            role="region"
            aria-label="Evidence file drop area"
            className="rounded-lg border-2 border-dashed p-8 text-center transition-colors"
            style={{
              borderColor: isDragging ? 'var(--color-gold)' : 'var(--color-border)',
              background: isDragging ? 'var(--color-gold-dim)' : 'transparent',
            }}
          >
            <div className="mx-auto w-11 h-11 rounded-lg flex items-center justify-center mb-4"
              style={{ background: 'var(--color-gold-dim)', color: 'var(--color-gold)' }}>
              <Upload size={20} />
            </div>
            <h2 className="text-base font-semibold" style={{ color: 'var(--color-foreground)' }}>
              {isDragging ? 'Drop files to add them to this case' : 'Drop evidence files here'}
            </h2>
            <p className="text-xs mt-1.5 mb-5" style={{ color: 'var(--color-muted-foreground)' }}>
              Files are checked for format and integrity. Supported formats are queued for analysis.
            </p>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
              className="inline-flex items-center justify-center px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
              style={{ background: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}
            >
              Choose files
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); folderInputRef.current?.click(); }}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer border"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-foreground)' }}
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
                    background: 'var(--color-surface-2)',
                    border: `1px solid ${item.state === 'error' ? 'var(--color-danger)' : 'var(--color-border)'}`,
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.state === 'error' ? (
                      <AlertCircle size={14} className="flex-shrink-0" style={{ color: 'var(--color-danger)' }} />
                    ) : (
                      <Loader2 size={14} className="animate-spin flex-shrink-0" style={{ color: 'var(--color-gold)' }} />
                    )}
                    <div className="truncate">
                      <span className="font-medium">{item.name}</span>
                      <span className="ml-2" style={{ color: 'var(--color-muted-foreground)' }}>({formatFileSize(item.size)})</span>
                      {item.errorMessage && (
                        <div className="text-[11px] mt-0.5" style={{ color: 'var(--color-danger)' }}>{item.errorMessage}</div>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] font-medium flex-shrink-0 ml-3" style={{ color: item.state === 'error' ? 'var(--color-danger)' : 'var(--color-gold)' }}>
                    {item.state === 'uploading' ? 'Uploading…' : item.state === 'queued' ? 'Queued' : 'Failed'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Integrity card */}
        <div className="rounded-xl p-6" style={cardStyle}>
          <div className="flex items-center gap-2 mb-1">
            <ShieldCheck size={16} style={{ color: 'var(--color-success)' }} />
            <h2 className="text-sm font-semibold" style={{ color: 'var(--color-foreground)' }}>
              Evidence handling
            </h2>
          </div>
          <p className="text-xs mb-5 pb-4 border-b" style={{ color: 'var(--color-muted-foreground)', borderColor: 'var(--color-border)' }}>
            Each upload receives integrity and format checks before analysis.
          </p>
          <div className="space-y-4">
            {[
              { title: 'SHA-256 hash', desc: 'Recorded when evidence is received' },
              { title: 'File identification', desc: 'Content signatures are checked against the file extension' },
              { title: 'Supported analysis', desc: 'Only identified formats with an available parser are queued' },
            ].map((item) => (
              <div key={item.title} className="flex items-start gap-2.5">
                <CheckCircle2 size={15} className="mt-0.5 flex-shrink-0" style={{ color: 'var(--color-success)' }} />
                <div>
                  <div className="text-xs font-semibold" style={{ color: 'var(--color-foreground)' }}>
                    {item.title}
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--color-muted-foreground)' }}>{item.desc}</div>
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
              <h2 className="text-sm font-semibold" style={{ color: 'var(--color-foreground)' }}>
                Uploaded evidence
              </h2>
              <span className="text-xs" style={{ color: 'var(--color-muted-foreground)' }}>
                {evidenceList.length} item{evidenceList.length === 1 ? '' : 's'}
              </span>
              {eligibleEvidence.length > 0 && (
                <button
                  type="button"
                  onClick={() => void reprocessCaseEvidence()}
                  disabled={isReprocessing}
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-60"
                  style={{
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-foreground)',
                    background: 'var(--color-surface-2)',
                  }}
                  title={`Re-run analysis for ${eligibleEvidence.length} identified evidence file(s)`}
                >
                  {isReprocessing ? <Loader2 size={12} className="animate-spin" /> : <Search size={12} />}
                  {isReprocessing ? 'Queueing…' : `Re-run analysis (${eligibleEvidence.length})`}
                </button>
              )}
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-2.5 mb-5">
            <div className="flex-1 relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--color-muted-foreground)' }} />
              <input
                ref={evidenceSearchRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by filename or hash"
                aria-label="Search evidence by filename or hash"
                className="w-full rounded-md py-2 pl-9 pr-9 text-xs outline-none"
                style={inputStyle}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => { setSearchQuery(''); evidenceSearchRef.current?.focus(); }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-surface-3 hover:text-foreground"
                  aria-label="Clear evidence search"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <select aria-label="Filter evidence by type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="px-3 py-2 rounded-md text-xs outline-none cursor-pointer" style={inputStyle}>
              <option value="all">All types</option>
              {distinctTypes.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select aria-label="Filter evidence by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-md text-xs outline-none cursor-pointer" style={inputStyle}>
              <option value="all">All statuses</option>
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
            <div className="mb-4 flex items-start gap-2 rounded-md border px-4 py-3 text-xs" role="alert" style={{ background: 'var(--color-surface-2)', color: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}>
              <AlertCircle size={15} className="mt-0.5 flex-shrink-0" /><span>{listError}</span>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs" aria-label="Evidence files in this case">
              <thead>
                <tr className="border-b text-[10px] uppercase tracking-wider" style={{ color: 'var(--color-muted-foreground)', borderColor: 'var(--color-border)' }}>
                  <th className="py-2.5 pr-4 font-semibold">File / Evidence ID</th>
                  <th className="py-2.5 pr-4 font-semibold">Size</th>
                  <th className="py-2.5 pr-4 font-semibold">Added</th>
                  <th className="py-2.5 pr-4 font-semibold">Hash</th>
                  <th className="py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
                {loadingList ? (
                  <tr><td colSpan={5} className="py-10 text-center" style={{ color: 'var(--color-muted-foreground)' }}>
                    <Loader2 size={16} className="inline animate-spin mr-2" />Loading…
                  </td></tr>
                ) : filteredEvidence.length === 0 ? (
                  <tr><td colSpan={5} className="py-10 text-center" style={{ color: 'var(--color-muted-foreground)' }}>
                    {evidenceList.length === 0
                      ? 'No evidence has been added to this case yet. Choose files above to begin.'
                      : 'No evidence matches these filters. Clear a filter or change your search.'}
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
                            <div className="w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0" style={{ background: 'var(--color-surface-2)', color: 'var(--color-muted-foreground)' }}>
                              <FileText size={14} />
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold truncate max-w-[200px]" title={item.file_name} style={{ color: 'var(--color-foreground)' }}>
                                {item.file_name}
                              </div>
                              <div className="text-[10px] font-mono" style={{ color: 'var(--color-muted-foreground)' }}>
                                EV-{item.id.slice(0, 6).toUpperCase()} · {item.file_type}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-4 tabular-nums" style={{ color: 'var(--color-muted-foreground)' }}>{formatFileSize(item.file_size)}</td>
                        <td className="py-3 pr-4" style={{ color: 'var(--color-muted-foreground)' }}>{new Date(item.created_at).toLocaleDateString()}</td>
                        <td className="py-3 pr-4 font-mono text-[11px]" title={item.sha256_hash ?? undefined} style={{ color: 'var(--color-muted-foreground)' }}>{shortHash}</td>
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

          <div className="mt-4 pt-3 border-t text-[11px]" style={{ color: 'var(--color-muted-foreground)', borderColor: 'var(--color-border)' }}>
            Evidence is stored by the configured backend. SHA-256 is recorded at ingestion. Case:{' '}
            <span className="font-mono">{currentCase?.case_number || effectiveCaseId.slice(0, 8)}</span>
          </div>
        </div>

        {/* Cross-case alerts */}
        <div className="rounded-xl p-6" style={cardStyle}>
          <div className="flex items-center justify-between mb-1">
            <h2 className="text-sm font-semibold" style={{ color: 'var(--color-foreground)' }}>
              Cross-case alerts
            </h2>
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded"
              style={
                crossAlertCount !== null && crossAlertCount > 0
                  ? { background: 'rgba(239,68,68,0.15)', color: '#ef4444' }
                  : { background: 'var(--color-surface-2)', color: 'var(--color-muted-foreground)' }
              }
            >
              {crossAlertCount === null ? '—' : String(crossAlertCount).padStart(2, '0')}
            </span>
          </div>
          <p className="text-xs mb-5 pb-4 border-b" style={{ color: 'var(--color-muted-foreground)', borderColor: 'var(--color-border)' }}>
            Connections beyond the current investigation.
          </p>

          {crossAlertCount === null ? (
            <div className="py-4 text-center">
              <p className="text-xs" style={{ color: 'var(--color-muted-foreground)' }}>
                This view does not load a persisted alert count. Review backend-generated cross-case alerts in the Dashboard.
              </p>
            </div>
          ) : crossAlertCount === 0 ? (
            <div className="py-4 text-center">
              <p className="text-xs" style={{ color: 'var(--color-muted-foreground)' }}>No persisted cross-case alerts are recorded for this view.</p>
            </div>
          ) : (
            <div className="py-2 text-center">
              <p className="text-sm font-semibold" style={{ color: 'var(--color-danger)' }}>
                {crossAlertCount} match{crossAlertCount > 1 ? 'es' : ''} found
              </p>
              <p className="text-xs mt-1" style={{ color: 'var(--color-muted-foreground)' }}>
                Check the Dashboard for full alert details.
              </p>
            </div>
          )}

          <div
            className="mt-4 rounded-lg p-3 flex items-start gap-2.5 text-[11px]"
            style={{ background: 'var(--color-surface-2)', border: `1px solid var(--color-border)`, color: 'var(--color-muted-foreground)' }}
          >
            <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
            <div>
              <span className="font-semibold block mb-0.5" style={{ color: 'var(--color-foreground)' }}>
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

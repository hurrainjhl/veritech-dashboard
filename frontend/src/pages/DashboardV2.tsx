import { useEffect, useRef, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card } from '../components/common/Card'
import { useForensics, type FileItem } from '../context/ForensicsContext'
import { useCases } from '../context/CaseContext'
import { useTheme } from '../context/ThemeContext'
import { useToast } from '../context/ToastContext'
import { uploadAndRegisterEvidence } from '../lib/db'
import {
  parseEvidence,
  parseFolderEvidence,
  type ParsedResult,
  type ExtractedEntity,
  type TimelineEvent,
} from '../lib/forensics'
import {
  readDroppedItems,
  readInputFiles,
  readFileAsBinaryBlob,
  formatBytes,
  type DroppedFile,
} from '../lib/folderReader'
import {
  Activity,
  UploadCloud,
  Loader2,
  Play,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Network,
  FileText,
  ShieldAlert,
  Info,
  FolderOpen,
  RefreshCw,
  X,
  ChevronDown,
  ChevronRight,
} from 'lucide-react'
import {
  ReactFlow,
  Node,
  Edge,
  Background,
  Controls,
  useNodesState,
  useEdgesState,
  MarkerType,
  type FitViewOptions,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'

// ─── Node colour map ──────────────────────────────────────────────────────────

const GROUP_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  case: { bg: 'var(--color-gold-dim)', border: 'var(--color-gold)', text: 'var(--color-foreground)' },
  email: { bg: 'var(--color-surface-2)', border: 'var(--color-info)', text: 'var(--color-foreground)' },
  ip: { bg: 'var(--color-surface-2)', border: 'var(--color-danger)', text: 'var(--color-foreground)' },
  phone: { bg: 'var(--color-surface-2)', border: 'var(--color-success)', text: 'var(--color-foreground)' },
  wallet: { bg: 'var(--color-surface-2)', border: 'var(--color-warning)', text: 'var(--color-foreground)' },
  person: { bg: 'var(--color-surface-2)', border: 'var(--color-gold)', text: 'var(--color-foreground)' },
  url: { bg: 'var(--color-surface-2)', border: 'var(--color-info)', text: 'var(--color-foreground)' },
  hash: { bg: 'var(--color-surface-2)', border: 'var(--color-muted-foreground)', text: 'var(--color-foreground)' },
  datetime: { bg: 'var(--color-surface-2)', border: 'var(--color-info)', text: 'var(--color-foreground)' },
  unknown: { bg: 'var(--color-surface-2)', border: 'var(--color-border)', text: 'var(--color-muted-foreground)' },
}

function nodeStyleFromGroup(group: string, isHub: boolean) {
  const c = GROUP_COLORS[group] ?? GROUP_COLORS.unknown
  return {
    background: c.bg,
    border: `2px solid ${c.border}`,
    color: c.text,
    borderRadius: isHub ? '8px' : '50%',
    fontSize: isHub ? '11px' : '10px',
    fontWeight: isHub ? '700' : '500',
    padding: isHub ? '8px 12px' : '6px',
    minWidth: isHub ? '110px' : '80px',
    textAlign: 'center' as const,
    boxShadow: 'none',
  }
}

function buildFlowNodes(result: ParsedResult): Node[] {
  return result.graphNodes.map((n, i) => {
    const isHub = n.id.startsWith('hub-')
    const isCentral = n.id === 'node-case'
    const angle = (i / result.graphNodes.length) * 2 * Math.PI
    const radius = isCentral ? 0 : isHub ? 160 : 320
    return {
      id: n.id,
      type: 'default',
      position: {
        x: 500 + radius * Math.cos(angle),
        y: 320 + radius * Math.sin(angle),
      },
      data: { label: n.label },
      style: nodeStyleFromGroup(n.group, isHub || isCentral),
    }
  })
}

function buildFlowEdges(result: ParsedResult): Edge[] {
  return result.graphLinks.map((l, i) => ({
    id: `edge-${i}`,
    source: l.source,
    target: l.target,
    label: l.label,
    type: 'smoothstep',
    animated: l.label === 'contains',
    style: { stroke: 'var(--color-muted-foreground)', strokeWidth: 1 },
    labelStyle: { fill: 'var(--color-muted-foreground)', fontSize: 9 },
    markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--color-muted-foreground)' },
  }))
}

// ─── Small UI atoms ───────────────────────────────────────────────────────────

function FileStatus({ status }: { status: FileItem['status'] }) {
  const styles: Record<string, React.CSSProperties> = {
    Queued: { border: '1px solid var(--color-border)', color: 'var(--color-muted-foreground)' },
    Processing: { border: '1px solid var(--color-warning)', background: 'var(--color-surface-2)', color: 'var(--color-warning)' },
    Processed: { border: '1px solid var(--color-success)', background: 'var(--color-surface-2)', color: 'var(--color-success)' },
    Failed: { border: '1px solid var(--color-danger)', background: 'var(--color-surface-2)', color: 'var(--color-danger)' },
    Skipped: { border: '1px solid var(--color-border)', background: 'var(--color-surface-2)', color: 'var(--color-muted-foreground)' },
  }
  return <span className="inline-flex rounded px-2 py-0.5 text-xs font-medium" style={styles[status] ?? styles.Queued}>{status}</span>
}

function RiskBadge({ level }: { level: string }) {
  const normalized = level.toLowerCase()
  const color = normalized === 'critical' || normalized === 'high' ? 'var(--color-danger)' : normalized === 'medium' ? 'var(--color-warning)' : 'var(--color-success)'
  return <span className="inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] font-semibold uppercase tracking-wide" style={{ borderColor: color, color }}><span className="h-1.5 w-1.5 rounded-full bg-current" />Preview risk · {level}</span>
}

function TlIcon({ type, severity }: { type: TimelineEvent['type']; severity: TimelineEvent['severity'] }) {
  const color = severity === 'critical' ? 'var(--color-danger)' : severity === 'warning' ? 'var(--color-warning)' : 'var(--color-muted-foreground)'
  const map = {
    upload: <UploadCloud size={14} style={{ color }} />,
    extraction: <FileText size={14} style={{ color }} />,
    alert: <ShieldAlert size={14} style={{ color: 'var(--color-danger)' }} />,
    analysis: <Network size={14} style={{ color }} />,
    finding: <Info size={14} style={{ color }} />,
  }
  return map[type] ?? map.analysis
}

function EntityTypePill({ type }: { type: string }) {
  return <span className="rounded border px-1.5 py-0.5 text-[10px] font-medium" style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)', color: 'var(--color-muted-foreground)' }}>{type}</span>
}

// ─── Folder group row ─────────────────────────────────────────────────────────

function FolderGroupRow({
  folderName,
  items,
  expanded,
  onToggle,
  onRemove,
  isProcessing,
}: {
  folderName: string
  items: FileItem[]
  expanded: boolean
  onToggle: () => void
  onRemove: (id: string) => void
  isProcessing: boolean
}) {
  const processed = items.filter((f) => f.status === 'Processed').length
  const failed    = items.filter((f) => f.status === 'Failed').length
  const queued    = items.filter((f) => f.status === 'Queued').length
  const totalSize = items.reduce((s, f) => s + f.size, 0)

  const headerStatus: FileItem['status'] =
    items.every((f) => f.status === 'Processed') ? 'Processed' :
    items.some((f)  => f.status === 'Failed')    ? 'Failed'    :
    items.some((f)  => f.status === 'Processing')? 'Processing':
    'Queued'

  return (
    <>
      {/* Folder header row */}
      <tr style={{ background: 'var(--color-surface-2)' }}>
        <td className="px-4 py-2.5" colSpan={2}>
          <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex w-full items-center gap-2 rounded text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" style={{ outlineColor: 'var(--color-gold)' }}>
            {expanded ? <ChevronDown size={13} style={{ color: 'var(--color-gold)', flexShrink: 0 }} /> : <ChevronRight size={13} style={{ color: 'var(--color-gold)', flexShrink: 0 }} />}
            <FolderOpen size={14} style={{ color: 'var(--color-gold)', flexShrink: 0 }} />
            <span className="text-xs font-semibold text-foreground truncate max-w-[180px]" title={folderName}>{folderName || 'Loose files'}</span>
            <span className="text-[10px] text-muted-foreground">{items.length} file{items.length !== 1 ? 's' : ''}{failed > 0 && ` · ${failed} failed`}{processed > 0 && ` · ${processed} done`}{queued > 0 && ` · ${queued} queued`}</span>
          </button>
        </td>
        <td className="px-4 py-2.5 text-muted-foreground text-xs whitespace-nowrap">
          {formatBytes(totalSize)}
        </td>
        <td className="px-4 py-2.5">
          <FileStatus status={headerStatus} />
        </td>
        <td className="px-2 py-2.5" />
      </tr>

      {/* Individual file rows (collapsed by default) */}
      {expanded && items.map((f) => (
        <tr
          key={f.id}
          style={{ background: 'var(--color-surface)' }}
        >
          <td className="pl-10 pr-4 py-2 text-xs text-foreground max-w-[160px] truncate" title={f.relativePath ?? f.name}>
            {f.name}
          </td>
          <td className="px-4 py-2 text-[11px] text-muted-foreground hidden sm:table-cell max-w-[120px] truncate" title={f.relativePath}>
            {f.relativePath
              ? f.relativePath.split('/').slice(1, -1).join('/') || '—'
              : '—'}
          </td>
          <td className="px-4 py-2 text-xs text-muted-foreground whitespace-nowrap">
            {formatBytes(f.size)}
          </td>
          <td className="px-4 py-2">
            <FileStatus status={f.status} />
          </td>
          <td className="px-2 py-2">
            {f.status === 'Queued' && !isProcessing && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onRemove(f.id) }}
                className="p-1 rounded hover:text-foreground text-muted-foreground transition-colors"
                aria-label="Remove file"
              >
                <X size={11} />
              </button>
            )}
          </td>
        </tr>
      ))}
    </>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

const FIT_VIEW: FitViewOptions = { padding: 0.2 }

export function DashboardV2() {
  const navigate = useNavigate()
  const { activeCase } = useCases()
  const {
    saveResult,
    getResult,
    getWorkspace,
    setFiles,
    setPhase,
    addFiles,
    resetCase,
  } = useForensics()
  const { notify, dismiss } = useToast()
  const { theme } = useTheme()

  const caseId   = activeCase?.id ?? 'offline-default'
  const caseName = activeCase?.case_name ?? 'Default Case'

  const workspace = getWorkspace(caseId)
  const files     = workspace.files
  const phase     = workspace.phase

  const [result, setResult]           = useState<ParsedResult | null>(getResult(caseId))
  const [isDragging, setIsDragging]   = useState(false)
  const [parseError, setParseError]   = useState<string | null>(null)
  const [expandedFolders, setExpanded] = useState<Set<string>>(new Set())

  // Progress state for folder reads AND batch processing
  const [readProgress, setReadProgress]     = useState<{ done: number; total: number; label: string } | null>(null)
  const [processProgress, setProcessProgress] = useState<{ done: number; total: number; file: string } | null>(null)

  // Raw File objects — not JSON-serialisable, live only in this session
  const rawFilesRef = useRef<Map<string, File>>(new Map())

  const fileInputRef   = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)

  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<Node>([])
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState<Edge>([])

  const handleUploadNewEvidence = useCallback(() => {
    if (!activeCase) {
      navigate('/evidence')
      return
    }
    if (phase === 'processing' || readProgress || processProgress) return

    try {
      resetCase(activeCase.id)
      rawFilesRef.current.clear()
      setResult(null)
      setFlowNodes([])
      setFlowEdges([])
      setExpanded(new Set())
      setParseError(null)
      setReadProgress(null)
      setProcessProgress(null)
      notify('Analysis workspace reset. Previously uploaded evidence remains in the case vault.', 'info')
      navigate(`/cases/${activeCase.id}/evidence`)
    } catch (error: unknown) {
      notify(error instanceof Error ? error.message : 'Unable to clear this case.', 'error')
    }
  }, [
    activeCase,
    navigate,
    notify,
    phase,
    processProgress,
    readProgress,
    resetCase,
    setFlowEdges,
    setFlowNodes,
  ])

  // ── Restore persisted result on case switch ────────────────────────────────
  useEffect(() => {
    const persisted = getResult(caseId)
    if (persisted) {
      setResult(persisted)
      setFlowNodes(buildFlowNodes(persisted))
      setFlowEdges(buildFlowEdges(persisted))
    } else {
      setResult(null)
      setFlowNodes([])
      setFlowEdges([])
    }
    setParseError(null)
  }, [caseId]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Register accepted DroppedFile objects into context ────────────────────

  const registerDropped = useCallback((dropped: DroppedFile[], skipped: string[]) => {
    const newItems: FileItem[] = dropped.map((d) => {
      const id = `${d.file.name}-${d.file.size}-${crypto.randomUUID()}`
      rawFilesRef.current.set(id, d.file)
      return {
        id,
        name: d.file.name,
        size: d.file.size,
        type: d.file.type || (d.file.name.includes('.') ? d.file.name.split('.').pop()!.toUpperCase() : 'Unknown'),
        relativePath: d.relativePath,
        folderName: d.folderName,
        status: 'Queued' as const,
      }
    })

    // Also register skipped files so the user can see them
    const skippedItems: FileItem[] = skipped.map((path) => {
      const name = path.split('/').pop() ?? path
      return {
        id: `skipped-${path}-${Date.now()}`,
        name,
        size: 0,
        type: name.includes('.') ? name.split('.').pop()!.toUpperCase() : '—',
        relativePath: path,
        folderName: path.includes('/') ? path.split('/')[0] : '',
        status: 'Skipped' as const,
      }
    })

    addFiles(caseId, [...newItems, ...skippedItems])
  }, [caseId, addFiles])

  // ── Drag and drop (recursive via FileSystemEntry API) ─────────────────────

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback(() => setIsDragging(false), [])

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    setReadProgress({ done: 0, total: 0, label: 'Reading folder structure…' })

    try {
      const readResult = await readDroppedItems(
        e.dataTransfer,
        (done, total, name) => {
          setReadProgress({
            done,
            total,
            label: total === 0 ? 'Scanning…' : name ? `Reading ${name}` : 'Done',
          })
        },
      )
      setReadProgress(null)

      if (readResult.accepted.length === 0 && readResult.errors.length === 0) {
        setParseError('No readable text files found in the dropped items.')
        return
      }

      registerDropped(readResult.accepted, readResult.skipped)
    } catch (err) {
      setReadProgress(null)
      setParseError(err instanceof Error ? err.message : 'Failed to read dropped files')
    }
  }, [registerDropped])

  // ── File input (flat files) ───────────────────────────────────────────────

  const handleBrowse = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return
    const r = readInputFiles(e.target.files)
    registerDropped(r.accepted, r.skipped)
    e.target.value = ''
  }, [registerDropped])

  // ── Folder input (webkitdirectory) ────────────────────────────────────────

  const handleFolderBrowse = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return
    const r = readInputFiles(e.target.files)
    registerDropped(r.accepted, r.skipped)
    e.target.value = ''
  }, [registerDropped])

  // ── Remove a single file ──────────────────────────────────────────────────

  const removeFile = useCallback((id: string) => {
    rawFilesRef.current.delete(id)
    setFiles(caseId, (prev) => prev.filter((f) => f.id !== id))
  }, [caseId, setFiles])

  // ── Process ───────────────────────────────────────────────────────────────

  const handleProcess = useCallback(async () => {
    if (phase === 'processing') return

    const queued = files.filter((f) => f.status === 'Queued')
    if (queued.length === 0) return

    // Resolve raw File objects — skipped items won't be in rawFilesRef
    const rawFiles = queued
      .map((item) => rawFilesRef.current.get(item.id))
      .filter((f): f is File => f !== undefined)

    if (rawFiles.length === 0) return

    setPhase(caseId, 'processing')
    const processingToastId = notify(
      `Processing ${rawFiles.length} file${rawFiles.length === 1 ? '' : 's'}... Please wait.`,
      'loading',
    )
    setParseError(null)
    setFiles(caseId, (prev) =>
      prev.map((f) => f.status === 'Queued' ? { ...f, status: 'Processing' } : f)
    )

    try {
      const binaryFiles: File[] = []
      for (const f of rawFiles) {
        const { blob } = await readFileAsBinaryBlob(f)
        const binFile = new File([blob], f.name, { type: f.type || 'application/octet-stream' })
        binaryFiles.push(binFile)
        await uploadAndRegisterEvidence({ caseId, file: binFile, autoAnalyze: true })
      }

      let parsed: ParsedResult

      if (binaryFiles.length === 1) {
        parsed = await parseEvidence(binaryFiles[0], caseId, caseName)
      } else {
        parsed = await parseFolderEvidence(
          binaryFiles,
          caseId,
          caseName,
          (done, total, file) => setProcessProgress({ done, total, file }),
        )
      }

      setProcessProgress(null)
      saveResult(parsed)
      setResult(parsed)
      setFlowNodes(buildFlowNodes(parsed))
      setFlowEdges(buildFlowEdges(parsed))
      setFiles(caseId, (prev) =>
        prev.map((f) => f.status === 'Processing' ? { ...f, status: 'Processed' } : f)
      )
      setPhase(caseId, 'completed')
      dismiss(processingToastId)
      notify(
        `Local preview generated: ${parsed.entities.length} entities. Backend processing is tracked separately in the case workspace.`,
        'success',
      )
    } catch (err) {
      setProcessProgress(null)
      setParseError(err instanceof Error ? err.message : 'Parsing failed')
      setFiles(caseId, (prev) =>
        prev.map((f) => f.status === 'Processing' ? { ...f, status: 'Failed' } : f)
      )
      setPhase(caseId, 'idle')
      dismiss(processingToastId)
      notify(err instanceof Error ? err.message : 'Evidence processing failed.', 'error')
    }
  }, [
    phase,
    files,
    caseId,
    caseName,
    saveResult,
    setFiles,
    setPhase,
    notify,
    dismiss,
  ])

  // ── Folder expand/collapse ────────────────────────────────────────────────

  const toggleFolder = useCallback((name: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }, [])

  // ── Derived values ────────────────────────────────────────────────────────

  const canProcess   = phase !== 'processing' && files.some((f) => f.status === 'Queued')
  const isProcessing = phase === 'processing'

  // Group files by folderName for the table
  const fileGroups: Map<string, FileItem[]> = (() => {
    const map = new Map<string, FileItem[]>()
    for (const f of files) {
      const key = f.folderName || ''
      const bucket = map.get(key)
      if (bucket) bucket.push(f)
      else map.set(key, [f])
    }
    return map
  })()

  const folderCount = Array.from(fileGroups.keys()).filter(Boolean).length

  const entityCounts = result
    ? Object.entries(
        result.entities.reduce<Record<string, number>>((acc, e) => {
          acc[e.type] = (acc[e.type] ?? 0) + 1
          return acc
        }, {}),
      )
    : []

  // Active progress: read phase takes priority
  const activeProgress = readProgress ?? (processProgress
    ? { done: processProgress.done, total: processProgress.total, label: processProgress.file }
    : null)

  return (
    <div className="space-y-5">

      {/* Investigation workspace header */}
      <section
        className="rounded-lg border px-5 py-5 sm:px-6"
        style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
      >
        <div className="relative flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-2xl">
            <div className="mb-2 inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider" style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-foreground)' }}>
              <Activity size={12} style={{ color: 'var(--color-gold)' }} /> Investigation workspace
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Evidence analysis</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Upload evidence to the VERITECH backend and review a separate browser-local preview. Persisted case findings and agent execution are reviewed in Case Workspace.
            </p>
            {activeCase && (
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-lg border px-3 py-1.5 font-mono text-muted-foreground" style={{ borderColor: 'var(--color-border)' }}>
                  {activeCase.case_number ?? activeCase.id.slice(0, 8)}
                </span>
                <span className="font-medium text-foreground">{activeCase.case_name}</span>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-[11px] font-medium" style={{ background: 'var(--color-gold-dim)', color: 'var(--color-gold)' }}>
              <Info size={13} /> Browser preview
            </span>
            <button
              type="button"
              onClick={handleUploadNewEvidence}
              disabled={phase === 'processing' || Boolean(readProgress) || Boolean(processProgress)}
              className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              style={{ background: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}
            >
              <RefreshCw size={14} /> New evidence batch
            </button>
          </div>
        </div>
      </section>

      {/* Browser-local preview metrics */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: 'Preview files', value: files.filter((f) => f.status !== 'Skipped').length, icon: FileText, detail: 'Selected in this browser' },
          { label: 'Preview processed', value: files.filter((f) => f.status === 'Processed').length, icon: CheckCircle2, detail: 'Local preview parsing' },
          { label: 'Preview entities', value: result?.entities.length ?? 0, icon: Network, detail: 'Not a persisted case count' },
          { label: 'Preview matches', value: result?.crossCaseAlerts.length ?? '—', icon: ShieldAlert, detail: 'Verify matches in Case Workspace' },
        ].map(({ label, value, icon: Icon, detail }) => (
          <div
            key={label}
            className="rounded-lg border p-4 sm:p-5"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
              <span className="flex h-8 w-8 items-center justify-center rounded-md" style={{ background: 'var(--color-gold-dim)', color: 'var(--color-gold)' }}><Icon size={16} /></span>
            </div>
            <p className="mt-3 text-2xl font-semibold tracking-tight text-foreground">{value}</p>
            <p className="mt-1 text-[10px] text-muted-foreground">{detail}</p>
          </div>
        ))}
      </div>

      {/* ── 3-col grid ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 items-start gap-6">

        {/* Left 2 columns */}
        <div className="lg:col-span-2 space-y-6">

          {/* Upload card */}
          <Card>
            <div
              className="flex flex-col gap-3 border-b px-5 py-4 -mx-6 -mt-6 mb-5 sm:flex-row sm:items-center sm:justify-between"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <div>
                <h2 className="text-sm font-semibold text-foreground">Evidence intake</h2>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Files are uploaded for backend validation and analysis; a separate local preview is generated here.
                </p>
              </div>
              <button
                type="button"
                onClick={handleProcess}
                disabled={!canProcess}
                className="flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                style={{ background: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}
              >
                {isProcessing ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                {isProcessing ? 'Building preview…' : 'Upload evidence & build preview'}
              </button>
            </div>

            {/* Drop zone */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              role="region"
              aria-label="Evidence preview file drop area"
              className="flex flex-col items-center justify-center rounded-md border border-dashed px-6 py-8 text-center transition-colors"
              style={{
                borderColor: isDragging ? 'var(--color-gold)' : 'var(--color-border)',
                background:  isDragging ? 'var(--color-gold-dim)' : 'transparent',
              }}
            >
              <UploadCloud size={28} style={{ color: isDragging ? 'var(--color-gold)' : 'var(--color-muted-foreground)' }} />
              <p className="mt-2 text-sm font-medium text-foreground">
                {isDragging
                  ? 'Drop files to add them to this preview'
                  : 'Drop files or folders here'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                TXT · JSON · CSV · LOG · HTML · JS · XML · and more
              </p>
              <div className="flex items-center gap-2 mt-4" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-medium text-foreground hover:opacity-80 transition-opacity"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <FileText size={13} />
                  Browse files
                </button>
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-medium hover:opacity-80 transition-opacity"
                  style={{ borderColor: 'var(--color-border)', color: 'var(--color-foreground)' }}
                >
                  <FolderOpen size={13} />
                  Upload folder
                </button>
              </div>

              <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleBrowse} />
              <input
                ref={folderInputRef}
                type="file"
                multiple
                // @ts-expect-error – non-standard but universally supported
                webkitdirectory=""
                className="hidden"
                onChange={handleFolderBrowse}
              />
            </div>

            {/* Progress bar (read phase or parse phase) */}
            {activeProgress && activeProgress.total > 0 && (
              <div
                className="mt-3 rounded-md border px-4 py-3 text-xs"
                style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
              >
                <div className="flex items-center justify-between mb-2">
                  <span style={{ color: 'var(--color-gold)' }}>
                    {readProgress
                      ? `Scanning folder — ${activeProgress.done}/${activeProgress.total} files`
                      : `Processing file ${activeProgress.done + 1} of ${activeProgress.total}`}
                  </span>
                  <span className="text-muted-foreground text-[11px] truncate max-w-[200px]">
                    {activeProgress.label}
                  </span>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--color-border)' }}>
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      background: 'var(--color-gold)',
                      width: `${Math.round((activeProgress.done / Math.max(activeProgress.total, 1)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Scanning spinner (before total is known) */}
            {readProgress && readProgress.total === 0 && (
              <div
                className="mt-3 flex items-center gap-2 rounded-md border px-4 py-2.5 text-xs"
                style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)' }}
              >
                <Loader2 size={12} className="animate-spin flex-shrink-0" style={{ color: 'var(--color-gold)' }} />
                <span style={{ color: 'var(--color-gold)' }}>Scanning folder structure…</span>
              </div>
            )}

            {parseError && (
              <div
                className="mt-3 flex items-start gap-2 rounded-md border px-3 py-2 text-xs"
                role="alert"
                style={{ background: 'var(--color-surface-2)', color: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}
              >
                <AlertTriangle size={13} className="mt-0.5 flex-shrink-0" />
                {parseError}
              </div>
            )}

            {/* File table (grouped by folder) */}
            <div className="mt-4 overflow-x-auto rounded-md border" style={{ borderColor: 'var(--color-border)' }}>
              {/* Table toolbar */}
              <div
                className="flex items-center justify-between px-4 py-2 text-[11px] border-b"
                style={{ background: 'rgba(255,255,255,0.03)', borderColor: 'var(--color-border)' }}
              >
                <span className="text-muted-foreground">
                  {files.filter((f) => f.status !== 'Skipped').length} file{files.filter((f) => f.status !== 'Skipped').length !== 1 ? 's' : ''}
                  {folderCount > 0 && ` in ${folderCount} folder${folderCount !== 1 ? 's' : ''}`}
                  {files.filter((f) => f.status === 'Skipped').length > 0 && (
                    <span className="ml-2 opacity-60">
                      · {files.filter((f) => f.status === 'Skipped').length} skipped (binary/large)
                    </span>
                  )}
                </span>
                {files.length > 0 && !isProcessing && (
                  <button
                    type="button"
                    onClick={() => { rawFilesRef.current.clear(); setFiles(caseId, () => []); setPhase(caseId, 'idle') }}
                    className="text-muted-foreground hover:text-foreground transition-colors"
                  >
                    Clear all
                  </button>
                )}
              </div>

              <table className="w-full min-w-[620px] text-left text-sm" aria-label="Files selected for browser preview">
                <thead className="text-xs text-muted-foreground" style={{ background: 'rgba(255,255,255,0.02)' }}>
                  <tr>
                    <th className="px-4 py-2.5 font-medium">File / Folder</th>
                    <th className="px-4 py-2.5 font-medium hidden sm:table-cell">Subfolder</th>
                    <th className="px-4 py-2.5 font-medium">Size</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
                  {files.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-sm text-muted-foreground">
                        No evidence uploaded yet — drop files or a folder above.
                      </td>
                    </tr>
                  ) : (
                    Array.from(fileGroups.entries()).map(([folderName, groupFiles]) => (
                      folderName
                        // Named folder → grouped row
                        ? <FolderGroupRow
                            key={folderName}
                            folderName={folderName}
                            items={groupFiles}
                            expanded={expandedFolders.has(folderName)}
                            onToggle={() => toggleFolder(folderName)}
                            onRemove={removeFile}
                            isProcessing={isProcessing}
                          />
                        // Loose files → flat rows
                        : groupFiles.map((f) => (
                            <tr key={f.id}>
                              <td className="max-w-[180px] truncate px-4 py-2.5 text-foreground text-xs" title={f.name}>
                                {f.name}
                              </td>
                              <td className="px-4 py-2.5 text-muted-foreground text-[11px] hidden sm:table-cell">—</td>
                              <td className="px-4 py-2.5 text-muted-foreground text-xs whitespace-nowrap">
                                {formatBytes(f.size)}
                              </td>
                              <td className="px-4 py-2.5">
                                <FileStatus status={f.status} />
                              </td>
                              <td className="px-2 py-2.5">
                                {f.status === 'Queued' && !isProcessing && (
                                  <button
                                    type="button"
                                    onClick={() => removeFile(f.id)}
                                    className="p-1 rounded hover:text-foreground text-muted-foreground transition-colors"
                                    aria-label="Remove"
                                  >
                                    <X size={12} />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Knowledge Graph */}
          <Card title="Preview knowledge graph" subtitle="Relationships generated by the browser preview; not persisted case relationships">
            <div
              className="rounded-lg overflow-hidden border"
              style={{ height: 460, borderColor: 'var(--color-border)' }}
            >
              {phase === 'idle' && !result ? (
                <div className="flex h-full items-center justify-center flex-col gap-2">
                  <Network size={32} style={{ color: '#374151' }} />
                  <p className="text-sm text-muted-foreground">
                    Upload and process evidence to generate the graph
                  </p>
                </div>
              ) : phase === 'processing' ? (
                <div className="flex h-full items-center justify-center flex-col gap-3">
                  <Loader2 size={24} className="animate-spin" style={{ color: 'var(--color-gold)' }} />
                  <p className="text-sm text-muted-foreground">Building knowledge graph…</p>
                  {processProgress && processProgress.total > 1 && (
                    <p className="text-xs text-muted-foreground">
                      File {processProgress.done + 1} / {processProgress.total}: {processProgress.file}
                    </p>
                  )}
                </div>
              ) : (
                <ReactFlow
                  nodes={flowNodes}
                  edges={flowEdges}
                  onNodesChange={onNodesChange}
                  onEdgesChange={onEdgesChange}
                  fitView
                  fitViewOptions={FIT_VIEW}
                  colorMode={theme === 'light' ? 'light' : 'dark'}
                  style={{ background: 'var(--color-background)' }}
                  nodesDraggable
                  nodesConnectable={false}
                >
                  <Background color="var(--color-border)" gap={20} />
                  <Controls />
                </ReactFlow>
              )}
            </div>
          </Card>

          {/* Timeline */}
          {result && (
            <Card title="Preview timeline" subtitle="Chronology generated by the browser preview; compare with saved case timeline">
              <div className="relative">
                <div className="absolute left-[22px] top-0 bottom-0 w-px" style={{ background: 'var(--color-border)' }} />
                <div className="space-y-4">
                  {result.timeline.map((ev) => (
                    <div key={ev.id} className="relative flex gap-4 pl-12">
                      <div
                        className="absolute left-0 w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 border"
                        style={{
                          background:   ev.severity === 'critical' ? 'rgba(239,68,68,0.1)' : ev.severity === 'warning' ? 'rgba(245,158,11,0.1)' : 'var(--color-surface)',
                          borderColor:  ev.severity === 'critical' ? 'rgba(239,68,68,0.4)' : ev.severity === 'warning' ? 'rgba(245,158,11,0.4)' : 'var(--color-border)',
                        }}
                      >
                        <TlIcon type={ev.type} severity={ev.severity} />
                      </div>
                      <div
                        className="flex-1 rounded-lg px-4 py-3 border"
                        style={{
                          background:  ev.severity === 'critical' ? 'rgba(239,68,68,0.05)' : 'var(--color-surface)',
                          borderColor: ev.severity === 'critical' ? 'rgba(239,68,68,0.2)'  : 'var(--color-border)',
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-foreground">{ev.title}</p>
                          <span className="text-[10px] text-muted-foreground flex-shrink-0 flex items-center gap-1">
                            <Clock size={10} />
                            {new Date(ev.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">{ev.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}
        </div>

        {/* Right column */}
        <div className="space-y-5">
          <section
            className="rounded-lg border p-5"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            <div className="flex items-start gap-2">
              <Info size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--color-muted-foreground)' }} />
              <div>
                <h3 className="text-sm font-semibold text-foreground">Backend agent execution</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  This screen builds a browser-local preview. Saved per-case agent results and execution status are available in the Case Workspace.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate(activeCase ? `/cases/${activeCase.id}` : '/cases')}
              className="mt-4 rounded-md border px-3 py-2 text-xs font-semibold transition hover:bg-surface-2"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-foreground)' }}
            >
              Open Case Workspace
            </button>
          </section>

          {/* Case Summary */}
          {result && (
            <div
              className="rounded-xl border p-5 space-y-3"
              style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-foreground">Local preview summary</h3>
                <RiskBadge level={result.riskLevel} />
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">{result.summary}</p>
              {entityCounts.length > 0 && (
                <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--color-border)' }}>
                  <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Entity Breakdown
                  </p>
                  {entityCounts.map(([type, count]) => (
                    <div key={type} className="flex items-center justify-between">
                      <EntityTypePill type={type} />
                      <span className="text-xs font-mono text-foreground">{count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Cross-Case Alerts */}
          <div
            className="rounded-xl border overflow-hidden"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
          >
            <div
              className="flex items-center justify-between px-5 py-4 border-b"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <h3 className="text-sm font-semibold text-foreground">Preview matches</h3>
              <span
                className="text-[11px] font-bold px-2 py-0.5 rounded"
                style={
                  (result?.crossCaseAlerts.length ?? 0) > 0
                    ? { background: 'rgba(239,68,68,0.15)', color: '#ef4444' }
                    : { background: 'var(--color-surface-2)', color: '#6b7280' }
                }
              >
                {result ? String(result.crossCaseAlerts.length).padStart(2, '0') : '—'}
              </span>
            </div>
            <div className="p-4">
              {!result || result.crossCaseAlerts.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4">
                  No preview matches were generated for this batch.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {result.crossCaseAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      className="rounded-lg p-3 text-xs border"
                      style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-danger)' }}
                    >
                      <div className="flex items-start gap-2">
                        <AlertTriangle size={13} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--color-danger)' }} />
                        <div>
                          <p className="font-semibold" style={{ color: 'var(--color-danger)' }}>
                            Potential {alert.entityType} match
                          </p>
                          <p className="font-mono text-[11px] mt-0.5 break-all" style={{ color: 'var(--color-muted-foreground)' }}>
                            {alert.entityValue}
                          </p>
                          <p className="text-muted-foreground mt-1">
                            Also in case{' '}
                            <span className="font-semibold text-foreground">"{alert.previousCaseName}"</span>
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div
                className="mt-3 rounded-lg p-2.5 flex items-start gap-2 text-[11px]"
                style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)', color: 'var(--color-muted-foreground)' }}
              >
                <AlertTriangle size={12} className="mt-0.5 flex-shrink-0" />
                Preview matches are leads, not conclusions. Confirm against saved case evidence before acting.
              </div>
            </div>
          </div>

          {/* Top Entities */}
          {result && result.entities.length > 0 && (
            <div
              className="rounded-xl border overflow-hidden"
              style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
            >
              <div
                className="flex items-center justify-between px-5 py-4 border-b"
                style={{ borderColor: 'var(--color-border)' }}
              >
                <h3 className="text-sm font-semibold text-foreground">Preview entities</h3>
                <span className="text-xs text-muted-foreground">{result.entities.length} total</span>
              </div>
              <ul className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
                {result.entities.slice(0, 10).map((ent: ExtractedEntity) => (
                  <li key={ent.id} className="px-5 py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-foreground truncate" title={ent.value}>
                        {ent.value.length > 36 ? ent.value.slice(0, 33) + '…' : ent.value}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1">
                        <EntityTypePill type={ent.type} />
                        <span className="text-[10px] text-muted-foreground">×{ent.occurrences}</span>
                      </div>
                    </div>
                    <span
                      className="text-[10px] font-medium flex-shrink-0"
                      style={{
                        color: ent.confidence === 'High' ? '#22c55e' : ent.confidence === 'Medium' ? '#f59e0b' : '#6b7280',
                      }}
                    >
                      {ent.confidence}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

      </div>
    </div>
  )
}

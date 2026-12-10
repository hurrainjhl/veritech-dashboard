/**
 * FullscreenWrapper
 * ─────────────────
 * A zero-dependency fullscreen container.
 *
 * Usage:
 *   <FullscreenWrapper title="Knowledge Graph">
 *     {({ isFullscreen }) => <MyGraph height={isFullscreen ? '100vh' : 480} />}
 *   </FullscreenWrapper>
 *
 * - Renders its own header with a Maximize / Minimize toggle button.
 * - ESC always collapses.
 * - Uses a fixed portal overlay so the component doesn't need to live at
 *   the document root — it escapes any overflow:hidden parent.
 * - The render-prop pattern lets children react to the fullscreen state
 *   (e.g. to change their own height).
 */

import { useEffect, useCallback, useState, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, Minimize2, X } from 'lucide-react';

interface FullscreenWrapperProps {
  title: string;
  subtitle?: string;
  /** Extra buttons to render in the header (left of the maximize toggle) */
  headerActions?: ReactNode;
  children: (ctx: { isFullscreen: boolean }) => ReactNode;
  /** Height of the card in normal (non-fullscreen) mode. Default 480 */
  normalHeight?: number;
  className?: string;
}

export function FullscreenWrapper({
  title,
  subtitle,
  headerActions,
  children,
  normalHeight = 480,
  className = '',
}: FullscreenWrapperProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setIsFullscreen(false), []);
  const toggle = useCallback(() => setIsFullscreen((p) => !p), []);

  // ESC key closes fullscreen
  useEffect(() => {
    if (!isFullscreen) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isFullscreen, close]);

  // Prevent body scroll when fullscreen
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = isFullscreen ? 'hidden' : '';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [isFullscreen]);

  const header = (
    <div
      className="flex items-center justify-between px-4 py-3 border-b flex-shrink-0"
      style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
    >
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-foreground truncate">{title}</h3>
        {subtitle && (
          <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{subtitle}</p>
        )}
      </div>

      <div className="flex items-center gap-1.5 flex-shrink-0 ml-3">
        {headerActions}

        <button
          type="button"
          onClick={toggle}
          className="p-1.5 rounded-lg transition-colors hover:opacity-80"
          style={{
            background: 'var(--color-surface-2)',
            border: '1px solid var(--color-border)',
            color: 'var(--color-gold)',
          }}
          title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Expand to fullscreen'}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        >
          {isFullscreen
            ? <Minimize2 size={14} />
            : <Maximize2 size={14} />}
        </button>

        {isFullscreen && (
          <button
            type="button"
            onClick={close}
            className="p-1.5 rounded-lg transition-colors hover:opacity-80"
            style={{
              background: 'var(--color-surface-2)',
              border: '1px solid var(--color-border)',
              color: '#6b7280',
            }}
            aria-label="Close fullscreen"
          >
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );

  // ── Normal (card) mode ──────────────────────────────────────────────────
  if (!isFullscreen) {
    return (
      <div
        ref={containerRef}
        className={`rounded-xl border overflow-hidden flex flex-col ${className}`}
        style={{
          background: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          height: normalHeight,
        }}
      >
        {header}
        <div className="flex-1 min-h-0 overflow-hidden">
          {children({ isFullscreen: false })}
        </div>
      </div>
    );
  }

  // ── Fullscreen overlay (portal) ─────────────────────────────────────────
  return (
    <>
      {/* Placeholder keeps the layout space intact */}
      <div
        className={`rounded-xl border overflow-hidden ${className}`}
        style={{
          background: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          height: normalHeight,
          opacity: 0.3,
        }}
      >
        {header}
      </div>

      {createPortal(
        <div
          className="fixed inset-0 z-[9999] flex flex-col"
          style={{ background: 'var(--color-background)' }}
        >
          {/* Full-screen header */}
          <div
            className="flex items-center justify-between px-6 py-3 border-b flex-shrink-0"
            style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}
          >
            <div>
              <h2 className="text-base font-bold text-foreground">{title}</h2>
              {subtitle && (
                <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {headerActions}
              <span className="text-xs text-muted-foreground mr-2">Press ESC to exit</span>
              <button
                type="button"
                onClick={close}
                className="p-2 rounded-lg transition-colors hover:opacity-80"
                style={{
                  background: 'var(--color-surface-2)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-gold)',
                }}
                aria-label="Exit fullscreen"
              >
                <Minimize2 size={16} />
              </button>
            </div>
          </div>

          {/* Content fills the rest */}
          <div className="flex-1 min-h-0 overflow-hidden">
            {children({ isFullscreen: true })}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

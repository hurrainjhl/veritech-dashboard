import { ReactNode, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { useForensics } from '../../context/ForensicsContext';

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  useEffect(() => setMobileNavOpen(false), [location.pathname]);
  const { workspaceLoading, workspaceError, retryWorkspaceSync } = useForensics();

  return (
    <div className="min-h-screen" style={{ background: 'var(--color-background)' }}>
      <a
        href="#main-content"
        className="sr-only fixed left-3 top-3 z-[100] rounded-md px-3 py-2 text-sm font-semibold focus:not-sr-only"
        style={{ background: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}
      >
        Skip to main content
      </a>
      <Sidebar mobileOpen={mobileNavOpen} onNavigate={() => setMobileNavOpen(false)} />
      {mobileNavOpen && <button type="button" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} className="fixed inset-0 z-[55] bg-black/55 lg:hidden" />}
      <button type="button" aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((open) => !open)} className="fixed left-3 top-3 z-[70] inline-flex h-8 w-8 items-center justify-center rounded-md border lg:hidden" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)', color: 'var(--color-foreground)' }}>{mobileNavOpen ? <X size={17}/> : <Menu size={17}/>}</button>
      <Header />
      {/* ml-64 = sidebar width, mt-14 = header height */}
      <main id="main-content" tabIndex={-1} className="ml-0 mt-14 min-h-[calc(100vh-3.5rem)] p-4 focus:outline-none lg:ml-64 lg:p-6">
        <div className="mx-auto max-w-[1600px]">
          {workspaceLoading && (
            <div
              className="mb-4 rounded-md border px-4 py-3 text-sm"
              role="status"
              aria-live="polite"
              style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-border)', color: 'var(--color-muted-foreground)' }}
            >
              Loading your workspace…
            </div>
          )}
          {workspaceError && (
            <div
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-sm"
              role="alert"
              style={{ background: 'var(--color-surface-2)', borderColor: 'var(--color-danger)', color: 'var(--color-foreground)' }}
            >
              <span>
                <span className="font-semibold" style={{ color: 'var(--color-danger)' }}>Workspace sync failed.</span>{' '}
                {workspaceError}
              </span>
              <button
                type="button"
                onClick={() => void retryWorkspaceSync().catch(() => undefined)}
                className="rounded-md border px-3 py-1.5 text-xs font-semibold transition hover:bg-surface-3"
                style={{ borderColor: 'var(--color-border)', color: 'var(--color-foreground)' }}
              >
                Try again
              </button>
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}

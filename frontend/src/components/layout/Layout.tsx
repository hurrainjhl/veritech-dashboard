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
      <Sidebar mobileOpen={mobileNavOpen} onNavigate={() => setMobileNavOpen(false)} />
      {mobileNavOpen && <button type="button" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} className="fixed inset-0 z-[55] bg-black/55 lg:hidden" />}
      <button type="button" aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((open) => !open)} className="fixed left-3 top-3 z-[70] inline-flex h-8 w-8 items-center justify-center rounded-md border lg:hidden" style={{ background: 'var(--color-surface)', borderColor: 'var(--color-border)', color: 'var(--color-foreground)' }}>{mobileNavOpen ? <X size={17}/> : <Menu size={17}/>}</button>
      <Header />
      {/* ml-64 = sidebar width, mt-14 = header height */}
      <main className="ml-0 mt-14 min-h-[calc(100vh-3.5rem)] p-4 animate-fadein lg:ml-64 lg:p-6">
        <div className="max-w-[1600px] mx-auto">
          {workspaceLoading && (
            <div className="mb-4 rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-sm text-blue-200" role="status">
              Loading account-owned workspace data from the server…
            </div>
          )}
          {workspaceError && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">
              <span>Workspace sync failed: {workspaceError}</span>
              <button
                type="button"
                onClick={() => void retryWorkspaceSync().catch(() => undefined)}
                className="rounded border border-red-300/40 px-3 py-1 text-xs font-semibold"
              >
                Retry
              </button>
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}

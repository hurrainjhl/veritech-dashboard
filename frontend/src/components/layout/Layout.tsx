import { ReactNode } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { useForensics } from '../../context/ForensicsContext';

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const { workspaceLoading, workspaceError, retryWorkspaceSync } = useForensics();

  return (
    <div className="min-h-screen" style={{ background: 'var(--color-background)' }}>
      <Sidebar />
      <Header />
      {/* ml-64 = sidebar width, mt-14 = header height */}
      <main className="ml-64 mt-14 p-6 min-h-[calc(100vh-3.5rem)] animate-fadein">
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

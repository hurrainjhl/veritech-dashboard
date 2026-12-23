import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CaseProvider } from './context/CaseContext';
import { ForensicsProvider } from './context/ForensicsContext';
import { ToastProvider } from './context/ToastContext';
import { Layout } from './components/layout/Layout';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Cases } from './pages/Cases';
import { EvidenceUpload } from './pages/EvidenceUpload';
import { EvidenceSummary } from './pages/EvidenceSummary';
import { Timeline } from './pages/Timeline';
import { CaseTimeline } from './pages/CaseTimeline';
import { Entities } from './pages/Entities';
import { Chat } from './pages/Chat';
import { DashboardV2 } from './pages/DashboardV2';
import { CaseDashboard } from './pages/CaseDashboard';
import { Analytics } from './pages/Analytics';
import { Settings } from './pages/Settings';
import { Reports } from './pages/Reports';
import { AnalystNotes } from './pages/AnalystNotes';
import { CrossCaseIntelligence } from './pages/CrossCaseIntelligence';

const KnowledgeGraph = lazy(() =>
  import('./pages/KnowledgeGraph').then((module) => ({ default: module.KnowledgeGraph })),
);
const NetworkGraph = lazy(() =>
  import('./pages/NetworkGraph').then((module) => ({ default: module.NetworkGraph })),
);
const GPSMap = lazy(() =>
  import('./pages/GPSMap').then((module) => ({ default: module.GPSMap })),
);
const GraphsHub = lazy(() =>
  import('./pages/GraphsHub').then((module) => ({ default: module.GraphsHub })),
);

function GraphLoading() {
  return (
    <div className="flex min-h-64 items-center justify-center text-sm text-muted-foreground" role="status">
      Loading graph...
    </div>
  );
}

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: 'var(--color-background)' }}
      >
        <div className="flex flex-col items-center gap-4">
          <div
            className="w-10 h-10 rounded-full border-4 border-t-transparent animate-spin"
            style={{ borderColor: 'var(--color-gold)', borderTopColor: 'transparent' }}
          />
          <span className="text-sm" style={{ color: '#6b7280' }}>
            Loading VERITECH...
          </span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

function AppRoutes() {
  const { user, loading } = useAuth();

  return (
    <Routes>
      <Route
        path="/login"
        element={!loading && user ? <Navigate to="/" replace /> : <Login />}
      />

      <Route
        path="/*"
        element={
          <PrivateRoute>
            <CaseProvider>
              <ForensicsProvider>
                <Layout>
                  <Routes>
                    <Route path="/" element={<DashboardV2 />} />
                    <Route path="/dashboard-old" element={<Dashboard />} />
                    <Route path="/cases" element={<Cases />} />
                    <Route path="/analytics" element={<Analytics />} />
                    <Route path="/settings" element={<Settings />} />
                    <Route path="/reports" element={<Reports />} />
                    <Route path="/cross-case-intelligence" element={<CrossCaseIntelligence />} />
                    <Route path="/cases/:id/notes" element={<AnalystNotes />} />
                    <Route path="/notes" element={<AnalystNotes />} />
                    <Route path="/cases/:id" element={<CaseDashboard />} />
                    <Route path="/evidence" element={<EvidenceUpload />} />
                    <Route path="/graphs" element={<Suspense fallback={<GraphLoading />}><GraphsHub /></Suspense>} />
                    <Route path="/cases/:id/evidence" element={<EvidenceUpload />} />
                    <Route path="/cases/:id/summary" element={<EvidenceSummary />} />
                    <Route path="/cases/:id/analysis" element={<Suspense fallback={<GraphLoading />}><KnowledgeGraph /></Suspense>} />
                    <Route path="/cases/:id/graphs" element={<Suspense fallback={<GraphLoading />}><GraphsHub /></Suspense>} />
                    <Route path="/cases/:id/network-graph" element={<Suspense fallback={<GraphLoading />}><NetworkGraph /></Suspense>} />
                    <Route path="/cases/:id/gps-map" element={<Suspense fallback={<GraphLoading />}><GPSMap /></Suspense>} />
                    <Route path="/cases/:id/timeline" element={<Timeline />} />
                    <Route path="/cases/:id/case-timeline" element={<CaseTimeline />} />
                    <Route path="/case-timeline" element={<CaseTimeline />} />
                    <Route path="/cases/:id/entities" element={<Entities />} />
                    <Route path="/cases/:id/chat" element={<Chat />} />
                    <Route path="/knowledge-graph" element={<Suspense fallback={<GraphLoading />}><KnowledgeGraph /></Suspense>} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </Layout>
              </ForensicsProvider>
            </CaseProvider>
          </PrivateRoute>
        }
      />
    </Routes>
  );
}

function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;

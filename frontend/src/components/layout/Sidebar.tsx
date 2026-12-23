import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderOpen,
  Upload,
  Network,
  FileText,
  Settings,
  MessageSquare,
  Clock,
  Users,
  Bell,
  ChevronDown,
  HardDrive,
  LogOut,
  BarChart3,
  NotebookPen,
  GitBranch,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useCases } from '../../context/CaseContext';
import { BrandLogo } from '../common/BrandLogo';

interface SidebarProps { mobileOpen?: boolean; onNavigate?: () => void; }

export function Sidebar({ mobileOpen = false, onNavigate }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const { user, signOut } = useAuth();
  const { cases, activeCase, setActiveCaseId } = useCases();

  const isLight = theme === 'light';

  const caseDashboardPath = activeCase ? `/cases/${activeCase.id}` : '/cases';
  const evidencePath     = activeCase ? `/cases/${activeCase.id}/evidence` : '/evidence';
  const entitiesPath     = activeCase ? `/cases/${activeCase.id}/entities` : '/knowledge-graph';
  const timelinePath     = activeCase ? `/cases/${activeCase.id}/case-timeline` : '/case-timeline';
  const eventLogPath     = activeCase ? `/cases/${activeCase.id}/timeline` : '/cases';
  const graphPath        = activeCase ? `/cases/${activeCase.id}/graphs` : '/graphs';
  const chatPath         = activeCase ? `/cases/${activeCase.id}/chat` : '/cases';

  const workspaceNav = [
    { path: '/', icon: LayoutDashboard, label: 'Dashboard' },
    {
      path: '/cases',
      icon: FolderOpen,
      label: 'Cases',
      badge: cases.length > 0 ? cases.length : undefined,
    },
    ...(activeCase ? [{ path: caseDashboardPath, icon: LayoutDashboard, label: 'Case Dashboard' }] : []),
    { path: evidencePath, matchPrefix: '/evidence', icon: Upload, label: 'Evidence' },
    { path: entitiesPath, icon: Users, label: 'Entities' },
    { path: graphPath, matchPrefix: '/graphs', icon: Network, label: 'Graphs' },
    { path: '/reports', icon: FileText, label: 'Reports' },
    { path: '/analytics', icon: BarChart3, label: 'Analytics' },
    { path: '/cross-case-intelligence', icon: GitBranch, label: 'Cross-Case Intelligence' },
  ];

  const caseToolsNav = [
    { path: timelinePath, matchPrefix: 'case-timeline', icon: Clock, label: 'Case Timeline' },
    { path: eventLogPath, matchPrefix: '/timeline',     icon: FileText, label: 'Event Log' },
    { path: chatPath,     icon: MessageSquare,           label: 'Ask VERITECH' },
    { path: activeCase ? `/cases/${activeCase.id}/notes` : '/notes', icon: NotebookPen, label: 'Analyst Notes' },
    { path: '/cross-case-intelligence', icon: Bell, label: 'Alerts' },
  ];

  const themes = [
    { value: 'light' as const, label: 'Light' },
    { value: 'dark' as const, label: 'Dark' },
    { value: 'cyber' as const, label: 'Cyber' },
  ];

  const isActive = (path: string, matchPrefix?: string) => {
    if (path === '/' || path === '/cases') return location.pathname === path;
    if (activeCase && path === `/cases/${activeCase.id}`) return location.pathname === path;
    if (matchPrefix && location.pathname.includes(matchPrefix)) return true;
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  };

  return (
    <aside
      className={`fixed left-0 top-0 h-screen w-64 flex flex-col z-[60] overflow-y-auto transition-transform duration-200 lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
      style={{
        background: isLight ? '#ffffff' : 'var(--color-surface)',
        borderRight: `1px solid ${isLight ? '#e5e7eb' : 'var(--color-border-subtle)'}`,
      }}
    >
      {/* Logo */}
      <div
        className="px-4 py-4"
        style={{
          borderBottom: `1px solid ${isLight ? '#e5e7eb' : 'var(--color-border-subtle)'}`,
        }}
      >
        <BrandLogo size="md" lightText={!isLight} />
      </div>

      {/* Active Case Selector */}
      <div
        className="px-4 py-3"
        style={{
          borderBottom: `1px solid ${isLight ? '#e5e7eb' : 'var(--color-border-subtle)'}`,
        }}
      >
        <div
          className="text-[10px] font-semibold tracking-widest uppercase mb-2"
          style={{ color: '#6b7280' }}
        >
          FORENSIC WORKSPACE
        </div>

        {cases.length > 0 ? (
          <div className="relative">
            <select
              value={activeCase?.id ?? ''}
              onChange={(e) => {
                const nextId = e.target.value;
                setActiveCaseId(nextId || null);
                if (nextId) navigate(`/cases/${nextId}/evidence`);
              }}
              aria-label="Active investigation case"
              className="w-full appearance-none pl-3 pr-8 py-2 rounded-lg text-xs font-medium outline-none cursor-pointer transition"
              style={{
                background: isLight ? '#f3f4f6' : 'var(--color-surface-2)',
                border: `1px solid var(--color-border)`,
                color: isLight ? '#111827' : 'var(--color-foreground)',
              }}
            >
              {!activeCase && <option value="">No active case</option>}
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.case_name}
                </option>
              ))}
            </select>
            <ChevronDown
              size={13}
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
              style={{ color: '#6b7280' }}
            />
            {activeCase?.case_number && (
              <div className="text-[10px] mt-1.5 ml-1 font-mono" style={{ color: '#6b7280' }}>
                {activeCase.case_number}
              </div>
            )}
          </div>
        ) : (
          <Link
            to="/cases"
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition"
            style={{
              background: isLight ? '#f3f4f6' : 'var(--color-surface-2)',
              border: `1px solid var(--color-border)`,
              color: '#6b7280',
            }}
          >
            <span>No active case · Create one</span>
            <ChevronDown size={12} />
          </Link>
        )}
      </div>

      {/* Workspace Nav */}
      <div className="px-3 py-3">
        <div
          className="text-[10px] font-semibold tracking-widest uppercase mb-2 px-1"
          style={{ color: '#6b7280' }}
        >
          WORKSPACE
        </div>
        <nav className="space-y-0.5">
          {workspaceNav.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path, item.matchPrefix);
            return (
              <Link
                key={item.label}
                to={item.path}
                onClick={onNavigate}
                className="flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-all"
                style={{
                  background: active ? 'var(--color-gold-dim)' : 'transparent',
                  color: active
                    ? 'var(--color-gold)'
                    : isLight
                      ? '#374151'
                      : '#9ca3af',
                  borderLeft: active ? '2px solid var(--color-gold)' : '2px solid transparent',
                }}
              >
                <span className="flex items-center gap-2.5">
                  <Icon size={15} />
                  <span className="font-medium">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                    style={{
                      background: 'var(--color-gold-dim)',
                      color: 'var(--color-gold)',
                    }}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Case Tools */}
      <div className="px-3 py-2">
        <div
          className="text-[10px] font-semibold tracking-widest uppercase mb-2 px-1"
          style={{ color: '#6b7280' }}
        >
          CASE TOOLS
        </div>
        <nav className="space-y-0.5">
          {caseToolsNav.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path);
            return (
              <Link
                key={item.label}
                to={item.path}
                onClick={onNavigate}
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-all"
                style={{
                  background: active ? 'var(--color-gold-dim)' : 'transparent',
                  color: active
                    ? 'var(--color-gold)'
                    : isLight
                      ? '#374151'
                      : '#9ca3af',
                }}
              >
                <Icon size={15} />
                <span className="font-medium">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="flex-1" />

      {/* Secure Workspace Badge */}
      <div className="px-3 pb-3">
        <div
          className="rounded-lg px-3 py-2 flex items-center gap-2"
          style={{
            background: isLight ? '#f3f4f6' : 'var(--color-surface-2)',
            border: `1px solid var(--color-border)`,
          }}
        >
          <HardDrive size={14} style={{ color: 'var(--color-success)' }} />
          <div>
            <div
              className="text-xs font-medium"
              style={{ color: isLight ? '#374151' : 'var(--color-foreground)' }}
            >
              Local PostgreSQL Auth
            </div>
            <div className="text-[10px]" style={{ color: '#6b7280' }}>
              Accounts stored locally
            </div>
          </div>
        </div>
      </div>

      {/* Settings Link */}
      <div className="px-3 pb-2">
        <Link
          to="/settings"
          onClick={onNavigate}
          className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition"
          style={{ color: '#6b7280' }}
        >
          <Settings size={15} />
          <span className="font-medium">Settings</span>
        </Link>
      </div>

      {/* Appearance Theme Toggle */}
      <div
        className="px-4 pb-3"
        style={{
          borderTop: `1px solid ${isLight ? '#e5e7eb' : 'var(--color-border-subtle)'}`,
        }}
      >
        <div
          className="text-[10px] font-semibold tracking-widest uppercase mt-3 mb-2"
          style={{ color: '#6b7280' }}
        >
          APPEARANCE
        </div>
        <div className="flex gap-1.5">
          {themes.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => setTheme(t.value)}
              className="flex-1 py-1 rounded text-[11px] font-medium transition cursor-pointer"
              style={{
                background:
                  theme === t.value
                    ? 'var(--color-gold)'
                    : isLight
                      ? '#f3f4f6'
                      : 'var(--color-surface-2)',
                color: theme === t.value ? '#111111' : '#6b7280',
                border: `1px solid ${theme === t.value ? 'var(--color-gold)' : 'var(--color-border)'}`,
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* User Profile + Sign Out */}
      <div
        className="px-4 py-3 flex items-center gap-3"
        style={{
          borderTop: `1px solid ${isLight ? '#e5e7eb' : 'var(--color-border-subtle)'}`,
        }}
      >
        <div
          className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
          style={{ background: 'var(--color-gold)', color: '#111111' }}
        >
          {(user?.fullName ?? user?.email ?? 'U').charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <div
            className="text-xs font-semibold truncate"
            style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}
          >
            {user?.fullName || 'Investigator'}
          </div>
          <div className="text-[10px] truncate" style={{ color: '#6b7280' }}>
            {user?.email ?? ''}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="p-1.5 rounded-md transition cursor-pointer hover:opacity-80"
          style={{
            color: '#6b7280',
            border: `1px solid var(--color-border)`,
          }}
          title="Sign out"
          aria-label="Sign out"
        >
          <LogOut size={13} />
        </button>
      </div>
    </aside>
  );
}

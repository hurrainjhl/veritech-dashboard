import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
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

interface NavItem {
  path: string;
  icon: LucideIcon;
  label: string;
  matchPrefix?: string;
  badge?: number;
}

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

  const overviewNav: NavItem[] = [
    { path: '/', icon: LayoutDashboard, label: 'Overview' },
    {
      path: '/cases',
      icon: FolderOpen,
      label: 'Cases',
      badge: cases.length > 0 ? cases.length : undefined,
    },
    ...(activeCase ? [{ path: caseDashboardPath, icon: LayoutDashboard, label: 'Case dashboard' }] : []),
  ];

  const investigationNav: NavItem[] = [
    { path: evidencePath, matchPrefix: '/evidence', icon: Upload, label: 'Evidence' },
    { path: entitiesPath, icon: Users, label: 'Entities' },
    { path: graphPath, matchPrefix: '/graphs', icon: Network, label: 'Knowledge graphs' },
    { path: timelinePath, matchPrefix: 'case-timeline', icon: Clock, label: 'Case timeline' },
    { path: eventLogPath, matchPrefix: '/timeline', icon: FileText, label: 'Event log' },
  ];

  const analysisNav: NavItem[] = [
    { path: chatPath, icon: MessageSquare, label: 'Ask VERITECH' },
    { path: activeCase ? `/cases/${activeCase.id}/notes` : '/notes', icon: NotebookPen, label: 'Analyst notes' },
    { path: '/reports', icon: FileText, label: 'Reports' },
    { path: '/analytics', icon: BarChart3, label: 'Analytics' },
    { path: '/cross-case-intelligence', icon: GitBranch, label: 'Cross-case intelligence' },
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
        background: 'var(--color-surface)',
        borderRight: '1px solid var(--color-border-subtle)',
      }}
    >
      {/* Logo */}
      <div
        className="px-4 py-4"
        style={{
          borderBottom: '1px solid var(--color-border-subtle)',
        }}
      >
        <BrandLogo size="md" lightText={!isLight} />
      </div>

      {/* Active Case Selector */}
      <div
        className="px-4 py-3"
        style={{
          borderBottom: '1px solid var(--color-border-subtle)',
        }}
      >
        <div
          className="text-[10px] font-semibold tracking-widest uppercase mb-2"
          style={{ color: 'var(--color-muted-foreground)' }}
        >
          Current case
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
                background: 'var(--color-surface-2)',
                border: `1px solid var(--color-border)`,
                color: 'var(--color-foreground)',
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
              style={{ color: 'var(--color-muted-foreground)' }}
            />
            {activeCase?.case_number && (
              <div className="text-[10px] mt-1.5 ml-1 font-mono" style={{ color: 'var(--color-muted-foreground)' }}>
                {activeCase.case_number}
              </div>
            )}
          </div>
        ) : (
          <Link
            to="/cases"
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition"
            style={{
              background: 'var(--color-surface-2)',
              border: `1px solid var(--color-border)`,
              color: 'var(--color-muted-foreground)',
            }}
          >
            <span>No active case · Create one</span>
            <ChevronDown size={12} />
          </Link>
        )}
      </div>

      {/* Overview navigation */}
      <div className="px-3 py-3">
        <div className="px-2 mb-2 text-[10px] font-semibold tracking-[0.14em] uppercase" style={{ color: 'var(--color-muted-foreground)' }}>
          Overview
        </div>
        <nav aria-label="Overview navigation" className="space-y-1">
          {overviewNav.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path, item.matchPrefix);
            return (
              <Link
                key={item.label}
                to={item.path}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className="flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-all"
                style={{
                  background: active ? 'var(--color-gold-dim)' : 'transparent',
                  color: active ? 'var(--color-gold)' : 'var(--color-muted-foreground)',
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

      {/* Investigation navigation */}
      <div className="px-3 pt-2 pb-1">
        <div className="px-2 mb-2 text-[10px] font-semibold tracking-[0.14em] uppercase" style={{ color: 'var(--color-muted-foreground)' }}>
          Investigation
        </div>
        <nav aria-label="Investigation navigation" className="space-y-1">
          {investigationNav.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path, item.matchPrefix);
            return (
              <Link
                key={item.label}
                to={item.path}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className="group flex items-center gap-3 rounded-md border-l-2 px-3 py-2 text-[13px] transition-colors"
                style={{
                  background: active ? 'var(--color-gold-dim)' : 'transparent',
                  color: active ? 'var(--color-gold)' : 'var(--color-muted-foreground)',
                  borderLeftColor: active ? 'var(--color-gold)' : 'transparent',
                }}
              >
                <Icon size={15} strokeWidth={active ? 2.2 : 1.8} />
                <span className="font-medium">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Analysis and review navigation */}
      <div className="px-3 pt-3 pb-2">
        <div className="px-2 mb-2 text-[10px] font-semibold tracking-[0.14em] uppercase" style={{ color: 'var(--color-muted-foreground)' }}>
          Analysis &amp; review
        </div>
        <nav aria-label="Analysis and review navigation" className="space-y-1">
          {analysisNav.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path);
            return (
              <Link
                key={item.label}
                to={item.path}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className="group flex items-center gap-3 rounded-md border-l-2 px-3 py-2 text-[13px] transition-colors"
                style={{
                  background: active ? 'var(--color-gold-dim)' : 'transparent',
                  color: active ? 'var(--color-gold)' : 'var(--color-muted-foreground)',
                  borderLeftColor: active ? 'var(--color-gold)' : 'transparent',
                }}
              >
                <Icon size={15} strokeWidth={active ? 2.2 : 1.8} />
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
            background: 'var(--color-surface-2)',
            border: `1px solid var(--color-border)`,
          }}
        >
          <HardDrive size={14} style={{ color: 'var(--color-success)' }} />
          <div>
            <div
              className="text-xs font-medium"
              style={{ color: 'var(--color-foreground)' }}
            >
              Authenticated workspace
            </div>
            <div className="text-[10px]" style={{ color: 'var(--color-muted-foreground)' }}>
              Case access is account-scoped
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
          style={{ color: 'var(--color-muted-foreground)' }}
        >
          <Settings size={15} />
          <span className="font-medium">Settings</span>
        </Link>
      </div>

      {/* Appearance Theme Toggle */}
      <div
        className="px-4 pb-3"
        style={{
          borderTop: '1px solid var(--color-border-subtle)',
        }}
      >
        <div
          className="text-[10px] font-semibold tracking-widest uppercase mt-3 mb-2"
          style={{ color: 'var(--color-muted-foreground)' }}
        >
          Appearance
        </div>
        <div className="flex gap-1.5">
          {themes.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => setTheme(t.value)}
              aria-pressed={theme === t.value}
              title={`Use ${t.label} theme`}
              className="flex-1 py-1 rounded text-[11px] font-medium transition cursor-pointer"
              style={{
                background:
                  theme === t.value
                    ? 'var(--color-gold)'
                    : 'var(--color-surface-2)',
                color: theme === t.value ? 'var(--color-primary-foreground)' : 'var(--color-muted-foreground)',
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
          borderTop: '1px solid var(--color-border-subtle)',
        }}
      >
        <div
          className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
          style={{ background: 'var(--color-gold)', color: 'var(--color-primary-foreground)' }}
        >
          {(user?.fullName ?? user?.email ?? 'U').charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <div
            className="text-xs font-semibold truncate"
            style={{ color: 'var(--color-foreground)' }}
          >
            {user?.fullName || 'Investigator'}
          </div>
          <div className="text-[10px] truncate" style={{ color: 'var(--color-muted-foreground)' }}>
            {user?.email ?? ''}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="p-1.5 rounded-md transition cursor-pointer hover:opacity-80"
          style={{
            color: 'var(--color-muted-foreground)',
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

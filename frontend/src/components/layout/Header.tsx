import { Search, Bell, ShieldCheck } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useCases } from '../../context/CaseContext';

export function Header() {
  const { theme, setTheme } = useTheme();
  const { user } = useAuth();
  const { activeCase } = useCases();

  const isLight = theme === 'light';

  const themes = [
    { value: 'light' as const, label: 'Light' },
    { value: 'dark' as const, label: 'Dark' },
    { value: 'cyber' as const, label: 'Cyber' },
  ];

  return (
    <header
      className="fixed top-0 left-64 right-0 h-14 z-40 flex items-center px-6 gap-4"
      style={{
        background: isLight ? '#ffffff' : 'var(--color-surface)',
        borderBottom: `1px solid ${isLight ? '#e5e7eb' : 'var(--color-border-subtle)'}`,
      }}
    >
      {/* Active Case Breadcrumb */}
      <div className="flex items-center gap-2 text-xs flex-shrink-0">
        <span style={{ color: '#6b7280' }}>CASE</span>
        <span
          className="font-semibold"
          style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}
        >
          {activeCase
            ? activeCase.case_number || activeCase.case_name
            : 'No case selected'}
        </span>
      </div>

      {/* Search bar */}
      <div className="flex-1 max-w-lg mx-auto relative">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2"
          style={{ color: '#6b7280' }}
        />
        <input
          type="text"
          placeholder="Search evidence, entities, cases..."
          className="w-full pl-9 pr-10 py-1.5 rounded-lg text-xs outline-none transition"
          style={{
            background: isLight ? '#f3f4f6' : 'var(--color-surface-2)',
            border: `1px solid var(--color-border)`,
            color: isLight ? '#374151' : 'var(--color-foreground)',
          }}
        />
        <span
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] px-1.5 py-0.5 rounded"
          style={{
            background: isLight ? '#e5e7eb' : 'var(--color-surface-3)',
            color: '#6b7280',
          }}
        >
          ⌘K
        </span>
      </div>

      {/* Right section */}
      <div className="flex items-center gap-3 ml-auto">
        <div
          className="hidden md:flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md"
          style={{ color: 'var(--color-success)' }}
        >
          <ShieldCheck size={13} />
          <span>Secure session</span>
        </div>

        {/* Theme toggle */}
        <div
          className="flex items-center rounded-lg overflow-hidden p-0.5"
          style={{
            background: isLight ? '#f3f4f6' : 'var(--color-surface-2)',
            border: `1px solid var(--color-border)`,
          }}
        >
          {themes.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => setTheme(t.value)}
              className="px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer"
              style={{
                background: theme === t.value ? 'var(--color-gold)' : 'transparent',
                color: theme === t.value ? '#111111' : '#6b7280',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Notifications */}
        <button
          type="button"
          className="p-2 rounded-lg transition hover:opacity-80"
          style={{ color: '#6b7280' }}
          aria-label="Notifications"
        >
          <Bell size={16} />
        </button>

        {/* User badge */}
        <div
          className="flex items-center gap-2 px-2.5 py-1 rounded-lg"
          style={{
            background: isLight ? '#f3f4f6' : 'var(--color-surface-2)',
            border: `1px solid var(--color-border)`,
          }}
        >
          <div
            className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold"
            style={{ background: 'var(--color-gold)', color: '#111111' }}
          >
            {(user?.fullName ?? user?.email ?? 'U').charAt(0).toUpperCase()}
          </div>
          <div className="hidden sm:block leading-tight">
            <div
              className="text-xs font-medium"
              style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}
            >
              {user?.fullName || user?.email?.split('@')[0] || 'Investigator'}
            </div>
            <div className="text-[10px]" style={{ color: '#6b7280' }}>
              Lead analyst
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

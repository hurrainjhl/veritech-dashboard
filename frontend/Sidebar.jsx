import {
  LayoutDashboard,
  UploadCloud,
  Users,
  Activity,
  FileText,
  Search,
  Bell,
  GitCompare,
  Settings,
  LogOut,
} from 'lucide-react'
import Logo from './Logo'

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'evidence', label: 'Evidence Upload', icon: UploadCloud },
  { id: 'entities', label: 'Entities', icon: Users },
  { id: 'analysis', label: 'Analysis', icon: Activity },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'cross-case', label: 'Cross-Case', icon: GitCompare },
  { id: 'settings', label: 'Settings', icon: Settings },
]

export default function Sidebar({ active, onSelect, onLogout }) {
  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-panel">
      <div className="flex h-14 items-center border-b border-line px-4">
        <Logo />
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = active === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                isActive
                  ? 'bg-accent/15 font-medium text-ink'
                  : 'text-mute hover:bg-sunken hover:text-ink'
              }`}
            >
              <Icon size={16} className={isActive ? 'text-accent' : ''} />
              {label}
            </button>
          )
        })}
      </nav>

      <div className="border-t border-line p-3">
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-mute transition-colors hover:bg-sunken hover:text-ink"
        >
          <LogOut size={16} />
          Sign out
        </button>
      </div>
    </aside>
  )
}

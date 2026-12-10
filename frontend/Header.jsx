import { ChevronRight, User } from 'lucide-react'
import ThemeSwitch from './ThemeSwitch'

export default function Header({ theme, setTheme }) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-panel px-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm">
        <span className="text-mute">Case: CASE-2024-0421</span>
        <ChevronRight size={14} className="text-mute" />
        <span className="font-medium text-ink">Session_01</span>
      </nav>

      <div className="flex items-center gap-5">
        <ThemeSwitch theme={theme} setTheme={setTheme} />

        <div className="flex items-center gap-2 text-xs text-mute">
          <span className="h-2 w-2 rounded-full bg-ok" />
          Operational
        </div>

        <div
          className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-sunken text-mute"
          aria-label="User avatar"
        >
          <User size={16} />
        </div>
      </div>
    </header>
  )
}

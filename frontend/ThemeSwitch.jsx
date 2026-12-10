const THEMES = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'cyber', label: 'Cyber' },
]

export default function ThemeSwitch({ theme, setTheme }) {
  return (
    <div
      role="group"
      aria-label="Theme"
      className="inline-flex rounded-lg border border-line bg-sunken p-0.5"
    >
      {THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => setTheme(t.id)}
          aria-pressed={theme === t.id}
          className={`rounded-md px-3 py-1 text-xs transition-colors ${
            theme === t.id
              ? 'bg-panel font-medium text-ink shadow-sm'
              : 'text-mute hover:text-ink'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

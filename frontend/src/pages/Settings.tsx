import { useState } from 'react';
import { Download, Eraser, Save } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useForensics } from '../context/ForensicsContext';
import { useToast } from '../context/ToastContext';
import {
  defaultAppSettings,
  getAppSettings,
  normalizeApiBaseUrl,
  saveAppSettings,
} from '../lib/appSettings';

const DATA_KEY_PREFIXES = ['vt_cases_', 'vt_evidence_'];
const DATA_KEYS = [
  'vt_forensic_results',
  'vt_workspaces',
  'vt_entity_store',
  'veritech-active-case-id',
  'veritech-theme',
  'veritech-app-settings',
];

export function Settings() {
  const initialSettings = getAppSettings();
  const { theme, setTheme } = useTheme();
  const { clearAnalysisCache } = useForensics();
  const { notify } = useToast();
  const [apiBaseUrl, setApiBaseUrl] = useState(initialSettings.apiBaseUrl);
  const [notificationsEnabled, setNotificationsEnabled] = useState(initialSettings.notificationsEnabled);
  const [error, setError] = useState<string | null>(null);

  const saveSettings = () => {
    try {
      saveAppSettings({
        apiBaseUrl: normalizeApiBaseUrl(apiBaseUrl),
        notificationsEnabled,
      });
      setError(null);
      notify('Settings saved on this device.', 'success');
    } catch (saveError: unknown) {
      const message = saveError instanceof Error ? saveError.message : 'Settings could not be saved.';
      setError(message);
      notify(message, 'error');
    }
  };

  const clearCache = () => {
    if (!window.confirm(
      'Clear saved analysis results, processing statuses, and cross-case matching cache? Cases and evidence metadata will be kept.',
    )) return;
    try {
      clearAnalysisCache();
      notify('Local analysis cache cleared. Case and evidence records were kept.', 'success');
    } catch (clearError: unknown) {
      notify(clearError instanceof Error ? clearError.message : 'Could not clear local analysis cache.', 'error');
    }
  };

  const exportData = () => {
    try {
      const exported: Record<string, unknown> = {};
      for (let index = 0; index < localStorage.length; index++) {
        const key = localStorage.key(index);
        if (!key) continue;
        if (DATA_KEYS.includes(key) || DATA_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) {
          const value = localStorage.getItem(key);
          if (value !== null) {
            try {
              exported[key] = JSON.parse(value);
            } catch {
              exported[key] = value;
            }
          }
        }
      }

      const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `veritech-local-data-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      notify('Local case data exported as JSON.', 'success');
    } catch (exportError: unknown) {
      notify(exportError instanceof Error ? exportError.message : 'Could not export local data.', 'error');
    }
  };

  const resetEndpoints = () => {
    const defaults = defaultAppSettings();
    setApiBaseUrl(defaults.apiBaseUrl);
  };

  const sectionStyle = {
    background: 'var(--color-surface)',
    borderColor: 'var(--color-border)',
  };
  const inputStyle = {
    background: 'var(--color-surface-2)',
    borderColor: 'var(--color-border)',
    color: 'var(--color-foreground)',
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 animate-fadein">
      <header>
        <h1 className="text-3xl font-bold text-foreground tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage local appearance, endpoints, and saved case data.</p>
      </header>

      <section className="space-y-4 rounded-xl border p-5" style={sectionStyle}>
        <div>
          <h2 className="text-sm font-semibold text-foreground">Appearance</h2>
          <p className="mt-1 text-xs text-muted-foreground">Choose the theme used by this browser.</p>
        </div>
        <label className="flex items-center justify-between gap-4 text-sm">
          <span className="text-foreground">Theme</span>
          <select
            value={theme}
            onChange={(event) => setTheme(event.target.value as typeof theme)}
            className="rounded-lg border px-3 py-2 text-sm"
            style={inputStyle}
          >
            <option value="dark">Dark</option>
            <option value="light">Light</option>
            <option value="cyber">Cyber</option>
          </select>
        </label>
      </section>

      <section className="space-y-4 rounded-xl border p-5" style={sectionStyle}>
        <div>
          <h2 className="text-sm font-semibold text-foreground">VERITECH API Endpoint</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Chat and evidence requests go through the local backend. Ollama is managed by the backend.
          </p>
        </div>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-foreground">VERITECH API base URL</span>
          <input
            type="url"
            value={apiBaseUrl}
            onChange={(event) => setApiBaseUrl(event.target.value)}
            className="w-full rounded-lg border px-3 py-2 text-sm"
            style={inputStyle}
            placeholder="http://127.0.0.1:8000"
          />
        </label>
        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={saveSettings}
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold"
            style={{ background: 'var(--color-gold)', color: '#111' }}
          >
            <Save size={14} /> Save Settings
          </button>
          <button
            type="button"
            onClick={resetEndpoints}
            className="rounded-lg border px-4 py-2 text-xs font-medium text-foreground"
            style={{ borderColor: 'var(--color-border)' }}
          >
            Restore defaults
          </button>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border p-5" style={sectionStyle}>
        <div>
          <h2 className="text-sm font-semibold text-foreground">Data Management</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Export your browser-local case data or clear derived analysis cache. Clear Cache keeps cases and evidence metadata.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportData}
            className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium text-foreground"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <Download size={14} /> Export Local Data
          </button>
          <button
            type="button"
            onClick={clearCache}
            className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium text-red-400"
            style={{ borderColor: 'rgba(239,68,68,0.35)' }}
          >
            <Eraser size={14} /> Clear Analysis Cache
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border p-5" style={sectionStyle}>
        <div>
          <h2 className="text-sm font-semibold text-foreground">User Preferences</h2>
          <p className="mt-1 text-xs text-muted-foreground">Notification preference applies to local toast messages.</p>
        </div>
        <label className="flex items-center justify-between gap-4 text-sm">
          <span className="text-foreground">Enable notifications</span>
          <input
            type="checkbox"
            checked={notificationsEnabled}
            onChange={(event) => {
              const enabled = event.target.checked;
              setNotificationsEnabled(enabled);
              const current = getAppSettings();
              saveAppSettings({ ...current, notificationsEnabled: enabled });
            }}
            className="h-4 w-4 accent-amber-400"
          />
        </label>
      </section>
    </div>
  );
}

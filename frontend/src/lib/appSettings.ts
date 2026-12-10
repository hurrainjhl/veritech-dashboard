export interface AppSettings {
  apiBaseUrl: string;
  notificationsEnabled: boolean;
}

const SETTINGS_KEY = 'veritech-app-settings';

export function defaultAppSettings(): AppSettings {
  return {
    apiBaseUrl: import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000',
    notificationsEnabled: true,
  };
}

export function getAppSettings(): AppSettings {
  const defaults = defaultAppSettings();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
    if (typeof saved !== 'object' || saved === null) return defaults;
    const values = saved as Partial<AppSettings>;
    return {
      apiBaseUrl: typeof values.apiBaseUrl === 'string' ? values.apiBaseUrl : defaults.apiBaseUrl,
      notificationsEnabled: typeof values.notificationsEnabled === 'boolean'
        ? values.notificationsEnabled
        : defaults.notificationsEnabled,
    };
  } catch {
    return defaults;
  }
}

export function saveAppSettings(settings: AppSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function normalizeApiBaseUrl(value: string): string {
  const url = parseBaseUrl(value);
  return url.toString().replace(/\/+$/, '');
}

function parseBaseUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('Enter a valid URL, including http:// or https://.');
  }
  if (
    !['http:', 'https:'].includes(url.protocol)
    || !url.hostname
    || (url.pathname !== '' && url.pathname !== '/')
    || url.username
    || url.password
    || url.search
    || url.hash
  ) {
    throw new Error('URL must use HTTP or HTTPS and must not contain credentials, a query, or a fragment.');
  }
  return url;
}

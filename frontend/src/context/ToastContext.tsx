import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, CheckCircle2, Info, LoaderCircle, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import { getAppSettings } from '../lib/appSettings';

type ToastKind = 'success' | 'error' | 'info' | 'warning' | 'loading';

interface ToastMessage {
  id: string;
  message: string;
  kind: ToastKind;
}

interface ToastContextValue {
  notify: (message: string, kind?: ToastKind) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const TOAST_STYLE: Record<ToastKind, { color: string; background: string; Icon: LucideIcon }> = {
  success: {
    color: '#06b6d4',
    background: 'rgba(6,182,212,0.12)',
    Icon: CheckCircle2,
  },
  error: {
    color: '#dc2626',
    background: 'rgba(220,38,38,0.12)',
    Icon: AlertCircle,
  },
  info: {
    color: '#e8b84b',
    background: 'rgba(232,184,75,0.12)',
    Icon: Info,
  },
  warning: {
    color: '#f97316',
    background: 'rgba(249,115,22,0.12)',
    Icon: TriangleAlert,
  },
  loading: {
    color: '#06b6d4',
    background: 'rgba(6,182,212,0.12)',
    Icon: LoaderCircle,
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Map<string, number>());

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) window.clearTimeout(timer);
    timers.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = `${Date.now()}-${nextId.current++}`;
    if (!getAppSettings().notificationsEnabled) return id;
    setToasts((current) => [...current.slice(-3), { id, message, kind }]);
    if (kind !== 'loading') {
      timers.current.set(id, window.setTimeout(() => {
        timers.current.delete(id);
        setToasts((current) => current.filter((toast) => toast.id !== id));
      }, 5000));
    }
    return id;
  }, []);

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current.clear();
  }, []);

  return (
    <ToastContext.Provider value={{ notify, dismiss }}>
      {children}
      <div
        className="fixed right-4 top-4 z-[2000] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
        aria-live="polite"
        aria-relevant="additions removals"
      >
        {toasts.map((toast) => {
          const style = TOAST_STYLE[toast.kind];
          const Icon = style.Icon;
          return (
            <div
              key={toast.id}
              role={toast.kind === 'error' || toast.kind === 'warning' ? 'alert' : 'status'}
              className="flex items-start gap-3 rounded-lg border px-4 py-3 shadow-lg"
              style={{
                background: 'var(--color-surface)',
                borderColor: `${style.color}88`,
                color: 'var(--color-foreground)',
              }}
            >
              <span className="mt-0.5 rounded-full p-1" style={{ background: style.background, color: style.color }}>
                <Icon size={15} className={toast.kind === 'loading' ? 'animate-spin' : undefined} />
              </span>
              <p className="flex-1 text-sm leading-5">{toast.message}</p>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="rounded p-1 text-muted-foreground hover:opacity-70"
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within ToastProvider');
  return context;
}

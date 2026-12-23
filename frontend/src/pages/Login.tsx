import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Fingerprint, LockKeyhole, ShieldCheck, HardDrive, Network } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from '../components/common/BrandLogo';

type Mode = 'login' | 'signup';

export function Login() {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const { signIn, signUp, authError } = useAuth();
  const border = 'var(--color-border)';
  const fieldStyle = {
    background: 'var(--color-surface-2)',
    border: `1px solid ${border}`,
    color: 'var(--color-foreground)',
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const result = await signIn(email.trim(), password);
        if (result.error) {
          setError(result.error);
          return;
        }
      } else {
        const result = await signUp(email.trim(), password, fullName.trim());
        if (result.error) {
          setError(result.error);
          return;
        }
      }
      navigate('/');
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const changeMode = () => {
    setMode((current) => current === 'login' ? 'signup' : 'login');
    setError(null);
  };

  return (
    <main
      className="min-h-screen flex items-center justify-center p-3 sm:p-6"
      style={{ background: 'var(--color-background)', color: 'var(--color-foreground)' }}
    >
      <section
        className="w-full max-w-[1120px] min-h-[660px] grid overflow-hidden rounded-xl border shadow-2xl"
        style={{
          borderColor: border,
          background: 'var(--color-surface)',
          boxShadow: theme === 'light' ? '0 24px 70px rgba(15,23,42,.12)' : '0 24px 80px rgba(0,0,0,.35)',
          gridTemplateColumns: 'minmax(0, 1.08fr) minmax(390px, .92fr)',
        }}
      >
        <aside
          className="hidden md:flex flex-col justify-between p-8 lg:p-11 border-r"
          style={{ borderColor: border, background: 'var(--color-surface-2)' }}
        >
          <div>
            <BrandLogo size="lg" />
            <div className="mt-14 max-w-[470px]">
              <div className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[.16em]"
                style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-fg)' }}>
                <Fingerprint size={14} style={{ color: 'var(--color-gold)' }} />
                Digital forensics workstation
              </div>
              <h1 className="mt-6 text-[32px] leading-[1.15] font-semibold tracking-tight">
                Evidence first.<br />Every finding accountable.
              </h1>
              <p className="mt-4 max-w-[410px] text-sm leading-6" style={{ color: 'var(--color-muted-fg)' }}>
                A local investigation environment for examining digital evidence, reconstructing events and connecting intelligence across cases.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {[
                { icon: HardDrive, label: 'Evidence', detail: 'Integrity & extraction' },
                { icon: Network, label: 'Intelligence', detail: 'Entities & connections' },
                { icon: ShieldCheck, label: 'Audit trail', detail: 'Traceable findings' },
              ].map(({ icon: Icon, label, detail }) => (
                <div key={label} className="rounded-lg border p-3" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
                  <Icon size={17} style={{ color: 'var(--color-gold)' }} />
                  <p className="mt-3 text-xs font-semibold">{label}</p>
                  <p className="mt-1 text-[10px] leading-4" style={{ color: 'var(--color-muted-fg)' }}>{detail}</p>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between border-t pt-4 text-[10px]" style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted)' }}>
              <span>VERITECH · AI-Powered Forensics Analyst</span>
              <span>LOCAL WORKSPACE</span>
            </div>
          </div>
        </aside>

        <div className="flex flex-col justify-between p-6 sm:p-9 lg:p-12">
          <header className="flex items-center justify-between md:justify-end">
            <div className="md:hidden"><BrandLogo size="md" /></div>
            <div className="inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-[10px] font-medium"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-muted-fg)' }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--color-success)' }} />
              LOCAL INSTANCE
            </div>
          </header>

          <div className="w-full max-w-[390px] mx-auto py-10">
            <div className="mb-8">
              <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.16em]" style={{ color: 'var(--color-muted-fg)' }}>
                <LockKeyhole size={13} style={{ color: 'var(--color-gold)' }} />
                Analyst authentication
              </div>
              <h2 className="mt-4 text-[26px] font-semibold tracking-tight">
                {mode === 'login' ? 'Welcome back' : 'Create analyst account'}
              </h2>
              <p className="mt-2 text-sm leading-6" style={{ color: 'var(--color-muted-fg)' }}>
                {mode === 'login'
                  ? 'Sign in to continue to your investigation workspace.'
                  : 'Create credentials for this VERITECH installation.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label htmlFor="login-fullname" className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--color-muted-fg)' }}>Full name</label>
                  <input id="login-fullname" type="text" autoComplete="name" value={fullName}
                    onChange={(event) => setFullName(event.target.value)} placeholder="Enter your full name"
                    className="w-full rounded-md px-3.5 py-3 text-sm outline-none focus:ring-2 focus:ring-amber-400/30"
                    style={fieldStyle} required />
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="mb-1.5 block text-xs font-medium" style={{ color: 'var(--color-muted-fg)' }}>Email address</label>
                <input id="login-email" type="email" autoComplete="email" value={email}
                  onChange={(event) => setEmail(event.target.value)} placeholder="analyst@organization.local"
                  className="w-full rounded-md px-3.5 py-3 text-sm outline-none focus:ring-2 focus:ring-amber-400/30"
                  style={fieldStyle} required />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="login-password" className="text-xs font-medium" style={{ color: 'var(--color-muted-fg)' }}>Password</label>
                  {mode === 'signup' && <span className="text-[10px]" style={{ color: 'var(--color-muted)' }}>12 characters minimum</span>}
                </div>
                <div className="relative">
                  <input id="login-password" type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password}
                    onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password"
                    className="w-full rounded-md px-3.5 py-3 pr-11 text-sm outline-none focus:ring-2 focus:ring-amber-400/30"
                    style={fieldStyle} minLength={mode === 'signup' ? 12 : 6} required />
                  <button type="button" onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1"
                    style={{ color: 'var(--color-muted-fg)' }}>
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {(error || authError) && (
                <div role="alert" className="rounded-md border px-3 py-2.5 text-xs"
                  style={{ color: 'var(--color-danger)', borderColor: 'rgba(239,68,68,.3)', background: 'rgba(239,68,68,.08)' }}>
                  {error || authError}
                </div>
              )}

              <button type="submit" disabled={loading}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60"
                style={{ background: 'var(--color-gold)', color: '#171717' }}>
                {loading ? 'Authenticating…' : mode === 'login' ? 'Sign in to workspace' : 'Create account'}
                {!loading && <ArrowRight size={15} />}
              </button>
            </form>

            <div className="mt-6 flex items-center justify-between gap-3 border-t pt-5" style={{ borderColor: 'var(--color-border)' }}>
              <p className="text-xs" style={{ color: 'var(--color-muted-fg)' }}>
                {mode === 'login' ? 'First time using VERITECH?' : 'Already have an account?'}
              </p>
              <button type="button" onClick={changeMode} className="text-xs font-semibold"
                style={{ color: 'var(--color-gold)' }}>
                {mode === 'login' ? 'Create account' : 'Sign in'}
              </button>
            </div>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-3 border-t pt-4" style={{ borderColor: 'var(--color-border)' }}>
            <span className="text-[10px]" style={{ color: 'var(--color-muted)' }}>Session protected · Local analyst access</span>
            <div className="flex items-center gap-1 rounded-md border p-1" style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface-2)' }}>
              {(['light', 'dark', 'cyber'] as const).map((appearance) => (
                <button key={appearance} type="button" onClick={() => setTheme(appearance)}
                  aria-pressed={theme === appearance}
                  className="rounded px-2.5 py-1 text-[10px] font-medium capitalize transition"
                  style={{
                    background: theme === appearance ? 'var(--color-gold)' : 'transparent',
                    color: theme === appearance ? '#171717' : 'var(--color-muted-fg)',
                  }}>
                  {appearance}
                </button>
              ))}
            </div>
          </footer>
        </div>
      </section>
    </main>
  );
}

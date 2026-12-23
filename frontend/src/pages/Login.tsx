import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Fingerprint, LockKeyhole } from 'lucide-react';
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

  const isLight = theme === 'light';
  const borderColor = 'var(--color-border)';
  const fieldStyle = {
    background: 'var(--color-surface-2)',
    border: `1px solid ${borderColor}`,
    color: 'var(--color-foreground)',
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        const { error: signInError } = await signIn(email.trim(), password);
        if (signInError) {
          setError(signInError);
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
      className="min-h-screen flex flex-col items-center justify-center px-4 py-8 sm:px-6"
      style={{ background: 'var(--color-background)', color: 'var(--color-foreground)' }}
    >
      <div className="w-full max-w-[900px]">
        <header className="flex items-center justify-between mb-5 px-1">
          <BrandLogo size="md" />
          <div className="flex items-center gap-2 text-[10px] font-semibold tracking-[0.16em] uppercase" style={{ color: 'var(--color-muted-fg)' }}>
            <span className="h-2 w-2 rounded-full" style={{ background: 'var(--color-success)' }} />
            Local workspace
          </div>
        </header>

        <section
          className="grid overflow-hidden rounded-xl border shadow-2xl"
          style={{
            borderColor,
            background: 'var(--color-surface)',
            boxShadow: isLight ? '0 18px 55px rgba(15,23,42,0.10)' : '0 22px 65px rgba(0,0,0,0.28)',
            gridTemplateColumns: 'minmax(0, 0.92fr) minmax(0, 1.08fr)',
          }}
        >
          <aside
            className="hidden md:flex flex-col justify-between p-8 lg:p-10 border-r"
            style={{ borderColor, background: 'var(--color-surface-2)' }}
          >
            <div>
              <div className="flex items-center gap-2 mb-10">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg" style={{ background: 'var(--color-gold-dim)', color: 'var(--color-gold)' }}>
                  <Fingerprint size={19} strokeWidth={1.8} />
                </div>
                <span className="text-[11px] font-semibold tracking-[0.14em] uppercase" style={{ color: 'var(--color-muted-fg)' }}>
                  Digital forensics
                </span>
              </div>

              <h1 className="text-[25px] leading-tight font-semibold tracking-tight mb-3">
                Investigation workspace
              </h1>
              <p className="text-sm leading-6 max-w-[290px]" style={{ color: 'var(--color-muted-fg)' }}>
                Review evidence, reconstruct events and examine connections across cases in one secure desktop workspace.
              </p>
            </div>

            <div className="space-y-0">
              {[
                ['01', 'Evidence management', 'Preserve files and verify integrity'],
                ['02', 'Forensic analysis', 'Extract entities and timeline events'],
                ['03', 'Case intelligence', 'Review links between investigations'],
              ].map(([number, title, description]) => (
                <div key={number} className="flex gap-3 py-4 border-t" style={{ borderColor }}>
                  <span className="text-[11px] font-semibold tabular-nums pt-0.5" style={{ color: 'var(--color-gold)' }}>{number}</span>
                  <div>
                    <div className="text-sm font-medium">{title}</div>
                    <div className="text-xs mt-1" style={{ color: 'var(--color-muted-fg)' }}>{description}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="text-[10px] tracking-[0.12em] uppercase" style={{ color: 'var(--color-muted)' }}>
              VERITECH · Analyst environment
            </div>
          </aside>

          <div className="flex flex-col justify-center p-6 sm:p-9 lg:p-11">
            <div className="mb-8">
              <div className="flex items-center gap-2 mb-5" style={{ color: 'var(--color-muted-fg)' }}>
                <LockKeyhole size={14} />
                <span className="text-[10px] font-semibold tracking-[0.15em] uppercase">Secure sign in</span>
              </div>
              <h2 className="text-2xl font-semibold tracking-tight mb-2">
                {mode === 'login' ? 'Sign in to VERITECH' : 'Create analyst account'}
              </h2>
              <p className="text-sm" style={{ color: 'var(--color-muted-fg)' }}>
                {mode === 'login'
                  ? 'Enter your credentials to open your workspace.'
                  : 'Register your account to access the forensic workspace.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label htmlFor="login-fullname" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--color-muted-fg)' }}>Full name</label>
                  <input
                    id="login-fullname"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="Your full name"
                    className="w-full rounded-md px-3.5 py-3 text-sm outline-none transition focus:ring-2 focus:ring-amber-400/40"
                    style={fieldStyle}
                    required
                  />
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--color-muted-fg)' }}>Email address</label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="analyst@example.com"
                  className="w-full rounded-md px-3.5 py-3 text-sm outline-none transition focus:ring-2 focus:ring-amber-400/40"
                  style={fieldStyle}
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="login-password" className="text-xs font-medium" style={{ color: 'var(--color-muted-fg)' }}>Password</label>
                  {mode === 'signup' && <span className="text-[11px]" style={{ color: 'var(--color-muted)' }}>At least 12 characters</span>}
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-md px-3.5 py-3 pr-11 text-sm outline-none transition focus:ring-2 focus:ring-amber-400/40"
                    style={fieldStyle}
                    minLength={mode === 'signup' ? 12 : 6}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1"
                    style={{ color: 'var(--color-muted-fg)' }}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {(error || authError) && (
                <div role="alert" className="rounded-md border px-3 py-2.5 text-xs" style={{ color: 'var(--color-danger)', borderColor: 'rgba(239,68,68,.3)', background: 'rgba(239,68,68,.08)' }}>
                  {error || authError}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60"
                style={{ background: 'var(--color-gold)', color: '#171717' }}
              >
                {loading ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
                {!loading && <ArrowRight size={16} />}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3" style={{ borderColor }}>
              <p className="text-xs" style={{ color: 'var(--color-muted-fg)' }}>
                {mode === 'login' ? 'New to VERITECH?' : 'Already have an account?'}
              </p>
              <button type="button" onClick={changeMode} className="text-xs font-semibold text-left" style={{ color: 'var(--color-gold)' }}>
                {mode === 'login' ? 'Create an account' : 'Return to sign in'}
              </button>
            </div>
          </div>
        </section>

        <footer className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 px-1">
          <span className="text-[10px]" style={{ color: 'var(--color-muted)' }}>VERITECH · AI-Powered Forensics Analyst</span>
          <div className="flex items-center gap-1 rounded-md border p-1" style={{ borderColor, background: 'var(--color-surface)' }}>
            {(['light', 'dark', 'cyber'] as const).map((appearance) => (
              <button
                key={appearance}
                type="button"
                onClick={() => setTheme(appearance)}
                aria-pressed={theme === appearance}
                className="rounded px-2.5 py-1 text-[10px] font-medium capitalize transition"
                style={{
                  background: theme === appearance ? 'var(--color-gold)' : 'transparent',
                  color: theme === appearance ? '#171717' : 'var(--color-muted-fg)',
                }}
              >
                {appearance}
              </button>
            ))}
          </div>
        </footer>
      </div>
    </main>
  );
}

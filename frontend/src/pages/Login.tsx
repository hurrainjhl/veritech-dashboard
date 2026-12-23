import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, LockKeyhole, ShieldCheck } from 'lucide-react';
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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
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

  const fieldStyle = {
    background: isLight ? '#ffffff' : '#111b2c',
    border: `1px solid ${isLight ? '#d7dce4' : '#334155'}`,
    color: 'var(--color-foreground)',
  };

  return (
    <main
      className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10"
      style={{
        background: isLight
          ? 'radial-gradient(ellipse at 50% 0%, #ffffff 0%, #edf1f6 62%, #e5eaf1 100%)'
          : 'radial-gradient(ellipse at 50% -20%, #26364d 0%, #111c2d 42%, #0b1220 100%)',
        color: 'var(--color-foreground)',
      }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.12]"
        style={{
          backgroundImage: 'linear-gradient(rgba(148,163,184,.18) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.18) 1px, transparent 1px)',
          backgroundSize: '42px 42px',
          maskImage: 'linear-gradient(to bottom, black, transparent 78%)',
        }}
      />

      <div className="relative z-10 flex w-full max-w-[440px] flex-col items-center">
        <div className="mb-7 flex flex-col items-center text-center">
          <BrandLogo size="lg" />
          <div className="mt-5 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[.15em]"
            style={{
              borderColor: isLight ? '#d8dee8' : 'rgba(148,163,184,.24)',
              background: isLight ? 'rgba(255,255,255,.75)' : 'rgba(15,23,42,.55)',
              color: 'var(--color-muted-fg)',
            }}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--color-success)' }} />
            Local forensic workstation
          </div>
        </div>

        <section className="w-full overflow-hidden rounded-xl border shadow-2xl"
          style={{
            borderColor: isLight ? '#dce2ea' : '#334155',
            background: 'var(--color-surface)',
            boxShadow: isLight ? '0 24px 70px rgba(15,23,42,.12)' : '0 28px 90px rgba(0,0,0,.38)',
          }}>
          <div className="h-1 w-full" style={{ background: 'var(--color-gold)' }} />
          <div className="px-6 py-8 sm:px-9 sm:py-9">
            <div className="mb-7 text-center">
              <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-lg"
                style={{ background: 'var(--color-gold-dim)', color: 'var(--color-gold)' }}>
                {mode === 'login' ? <LockKeyhole size={21} /> : <ShieldCheck size={21} />}
              </div>
              <h1 className="text-[25px] font-semibold tracking-tight sm:text-[27px]">
                {mode === 'login' ? 'Welcome to VERITECH' : 'Create your account'}
              </h1>
              <p className="mt-2 text-sm leading-6" style={{ color: 'var(--color-muted-fg)' }}>
                {mode === 'login'
                  ? 'Sign in to access your digital forensics workspace.'
                  : 'Register an analyst account for this installation.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label htmlFor="login-fullname" className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--color-muted-fg)' }}>Full name</label>
                  <input id="login-fullname" type="text" autoComplete="name" value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="Enter your full name"
                    className="w-full rounded-md px-3.5 py-3 text-sm outline-none transition focus:ring-2 focus:ring-amber-400/40"
                    style={fieldStyle} required />
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--color-muted-fg)' }}>Username / Email</label>
                <input id="login-email" type="email" autoComplete="username" value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="Enter your email address"
                  className="w-full rounded-md px-3.5 py-3 text-sm outline-none transition focus:ring-2 focus:ring-amber-400/40"
                  style={fieldStyle} required />
              </div>

              <div>
                <label htmlFor="login-password" className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--color-muted-fg)' }}>Password</label>
                <div className="relative">
                  <input id="login-password" type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password} onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-md px-3.5 py-3 pr-11 text-sm outline-none transition focus:ring-2 focus:ring-amber-400/40"
                    style={fieldStyle} minLength={mode === 'signup' ? 12 : 6} required />
                  <button type="button" onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1"
                    style={{ color: 'var(--color-muted-fg)' }}>
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {mode === 'signup' && (
                  <p className="mt-1.5 text-[10px]" style={{ color: 'var(--color-muted-fg)' }}>
                    Use at least 12 characters.
                  </p>
                )}
              </div>

              {(error || authError) && (
                <div role="alert" className="rounded-md border px-3 py-2.5 text-xs"
                  style={{
                    color: 'var(--color-danger)',
                    borderColor: 'rgba(239,68,68,.3)',
                    background: 'rgba(239,68,68,.08)',
                  }}>
                  {error || authError}
                </div>
              )}

              <button type="submit" disabled={loading}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-semibold transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
                style={{ background: 'var(--color-gold)', color: '#171717' }}>
                {loading ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
                {!loading && <ArrowRight size={16} />}
              </button>
            </form>

            <div className="mt-6 border-t pt-5 text-center" style={{ borderColor: 'var(--color-border)' }}>
              <span className="text-xs" style={{ color: 'var(--color-muted-fg)' }}>
                {mode === 'login' ? 'New to VERITECH?' : 'Already have an account?'}
              </span>
              {' '}
              <button type="button" onClick={changeMode} className="text-xs font-semibold hover:underline"
                style={{ color: 'var(--color-gold)' }}>
                {mode === 'login' ? 'Create an account' : 'Sign in instead'}
              </button>
            </div>
          </div>
        </section>

        <footer className="mt-6 flex w-full flex-wrap items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-2 text-[10px]" style={{ color: 'var(--color-muted-fg)' }}>
            <ShieldCheck size={13} />
            <span>VERITECH · AI-Powered Forensics Analyst</span>
          </div>
          <div className="flex items-center gap-1 rounded-md border p-1"
            style={{ borderColor: 'var(--color-border)', background: 'var(--color-surface)' }}>
            {(['light', 'dark', 'cyber'] as const).map((appearance) => (
              <button key={appearance} type="button" onClick={() => setTheme(appearance)}
                aria-pressed={theme === appearance}
                className="rounded px-2 py-1 text-[10px] font-medium capitalize transition"
                style={{
                  background: theme === appearance ? 'var(--color-gold)' : 'transparent',
                  color: theme === appearance ? '#171717' : 'var(--color-muted-fg)',
                }}>
                {appearance}
              </button>
            ))}
          </div>
        </footer>
        <p className="mt-3 text-[10px]" style={{ color: 'var(--color-muted-fg)', opacity: 0.7 }}>
          Authorized access only · Local investigation environment
        </p>
      </div>
    </main>
  );
}

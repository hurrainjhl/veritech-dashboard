import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = mode === 'login'
        ? await signIn(email.trim(), password)
        : await signUp(email.trim(), password, fullName.trim());

      if (result.error) {
        setError(result.error);
        return;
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

  const isLight = theme === 'light';
  const inputStyle = {
    background: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    color: 'var(--color-foreground)',
    colorScheme: isLight ? 'light' as const : 'dark' as const,
  };

  return (
    <main
      className="flex min-h-screen flex-col items-center justify-center px-5 py-10"
      style={{ background: 'var(--color-background)', color: 'var(--color-foreground)' }}
    >
      <section className="w-full max-w-[340px]">
        <div className="mb-5 flex justify-center">
          <img
            src="/logo.png"
            alt="VERITECH logo"
            className="h-[104px] w-[104px] object-contain"
          />
        </div>

        <h1 className="mb-7 text-center text-[25px] font-semibold tracking-tight"
          style={{ color: 'var(--color-foreground)' }}>
          {mode === 'login' ? 'Welcome to VERITECH' : 'Create your VERITECH account'}
        </h1>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <input
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Full name"
              aria-label="Full name"
              className="h-[42px] w-full rounded-[3px] px-3 text-base outline-none transition focus:ring-2 focus:ring-[var(--color-ring)]"
              style={inputStyle}
              required
            />
          )}

          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Username / Email"
            aria-label="Username or email"
            className="h-[42px] w-full rounded-[3px] px-3 text-base outline-none transition focus:ring-2 focus:ring-[var(--color-ring)]"
            style={inputStyle}
            required
            autoFocus
          />

          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Password"
              aria-label="Password"
              className="h-[42px] w-full rounded-[3px] px-3 pr-11 text-base outline-none transition focus:ring-2 focus:ring-[var(--color-ring)]"
              style={inputStyle}
              minLength={mode === 'signup' ? 12 : 6}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--color-muted-fg)' }}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>

          {(error || authError) && (
            <div role="alert" className="rounded border px-3 py-2 text-xs"
              style={{
                color: 'var(--color-danger)',
                borderColor: 'rgba(239,68,68,.35)',
                background: 'rgba(239,68,68,.08)',
              }}>
              {error || authError}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="h-[42px] w-full rounded-[3px] text-base font-medium transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
            style={{ background: 'var(--color-gold)', color: '#171717' }}
          >
            {loading ? 'Signing in…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div className="mt-5 text-center text-sm">
          <span style={{ color: 'var(--color-muted-fg)' }}>
            {mode === 'login' ? 'New to VERITECH?' : 'Already have an account?'}
          </span>
          {' '}
          <button type="button" onClick={changeMode}
            className="font-medium hover:underline"
            style={{ color: 'var(--color-gold)' }}>
            {mode === 'login' ? 'Create an account' : 'Sign in'}
          </button>
        </div>

        <div className="mt-8 flex items-center justify-center gap-2 border-t pt-5"
          style={{ borderColor: 'var(--color-border)' }}>
          <span className="mr-1 text-xs" style={{ color: 'var(--color-muted-fg)' }}>Appearance</span>
          {(['light', 'dark', 'cyber'] as const).map((appearance) => (
            <button
              key={appearance}
              type="button"
              onClick={() => setTheme(appearance)}
              aria-pressed={theme === appearance}
              className="rounded px-2.5 py-1.5 text-xs font-medium capitalize transition"
              style={{
                background: theme === appearance ? 'var(--color-gold)' : 'var(--color-surface)',
                color: theme === appearance ? '#171717' : 'var(--color-muted-fg)',
                border: '1px solid var(--color-border)',
              }}
            >
              {appearance}
            </button>
          ))}
        </div>

        <p className="mt-5 text-center text-[11px]" style={{ color: 'var(--color-muted-fg)' }}>
          VERITECH · AI-Powered Forensics Analyst
        </p>
      </section>
    </main>
  );
}

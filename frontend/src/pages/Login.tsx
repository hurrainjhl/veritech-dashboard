import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, ArrowRight, Building2 } from 'lucide-react';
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
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const { signIn, signUp } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        const { error: err } = await signIn(email, password, rememberMe);
        if (err) {
          setError(err);
          return;
        }
        navigate('/');
      } else if (mode === 'signup') {
        const result = await signUp(email, password, fullName);
        if (result.error) {
          setError(result.error);
          return;
        }
        navigate('/');
      }
    } finally {
      setLoading(false);
    }
  };

  const themes = [
    { value: 'light' as const, label: 'Light' },
    { value: 'dark' as const, label: 'Dark' },
    { value: 'cyber' as const, label: 'Cyber' },
  ];

  const isLight = theme === 'light';
  const inputStyle = {
    background: isLight ? '#ffffff' : '#1a1a1a',
    border: `1px solid ${isLight ? '#e5e7eb' : '#2e2e2e'}`,
    color: isLight ? '#111827' : '#f0f0f0',
  };

  return (
    <div className="min-h-screen flex" style={{ background: 'var(--color-background)' }}>
      {/* ── LEFT PANEL (Hero Branding, matching Screenshot 01) ── */}
      <div
        className="hidden lg:flex flex-col justify-between w-[46%] relative overflow-hidden"
        style={{ background: 'linear-gradient(155deg, #12151c 0%, #171b24 55%, #0e1117 100%)' }}
      >
        <div
          className="absolute left-0 top-0 h-full w-1"
          style={{
            background:
              'linear-gradient(to bottom, transparent, #3b82f6 35%, #3b82f6 65%, transparent)',
          }}
        />

        {/* Brand Logo Header */}
        <div className="p-10">
          <BrandLogo size="lg" lightText />
        </div>

        {/* Hero Copy */}
        <div className="px-10 pb-6 max-w-xl">
          <div className="mb-3">
            <span
              className="text-[11px] font-semibold tracking-widest uppercase"
              style={{ color: 'var(--color-gold)' }}
            >
              Precision in every investigation
            </span>
          </div>
          <h1 className="text-5xl font-bold text-white leading-[1.12] mb-4">
            Every trace.
            <br />A clearer truth.
          </h1>
          <p className="text-base mb-9 leading-relaxed" style={{ color: '#9ca3af' }}>
            Connect the evidence. Uncover the relationships.
            <br />
            Build a case that stands up to scrutiny.
          </p>

          {/* Feature Card */}
          <div
            className="rounded-xl p-6 space-y-5"
            style={{
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <div
              className="text-[11px] font-semibold tracking-widest uppercase"
              style={{ color: '#6b7280' }}
            >
              From fragments to findings
            </div>
            {[
              {
                n: '01',
                title: 'Preserve the source',
                desc: 'Integrity-checked evidence. A complete chain of custody.',
              },
              {
                n: '02',
                title: 'See the connection',
                desc: 'Entities, timelines and cross-case intelligence in one view.',
              },
              {
                n: '03',
                title: 'Report with confidence',
                desc: 'Trace every finding back to its supporting evidence.',
              },
            ].map((item) => (
              <div key={item.n} className="flex gap-4">
                <span
                  className="text-xs font-bold mt-0.5 tabular-nums"
                  style={{ color: 'var(--color-gold)', minWidth: 20 }}
                >
                  {item.n}
                </span>
                <div>
                  <div className="text-sm font-semibold text-white">{item.title}</div>
                  <div className="text-xs mt-0.5" style={{ color: '#9ca3af' }}>
                    {item.desc}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="px-10 pb-8">
          <div className="w-8 h-0.5 mb-4" style={{ background: 'var(--color-gold)' }} />
          <div className="text-xs" style={{ color: '#9ca3af' }}>
            Built for analysts. Grounded in evidence.
          </div>
          <div className="text-[10px] tracking-widest uppercase mt-1.5" style={{ color: '#4b5563' }}>
            VERITECH / SECURE INVESTIGATION PLATFORM
          </div>
        </div>
      </div>

      {/* ── RIGHT PANEL (Auth Form) ── */}
      <div
        className="flex flex-col justify-between flex-1 px-6 sm:px-10"
        style={{ background: isLight ? '#ffffff' : 'var(--color-background)' }}
      >
        <div className="pt-6 flex items-center justify-between lg:justify-end">
          <div className="lg:hidden">
            <BrandLogo size="md" lightText={!isLight} />
          </div>
          <span
            className="text-[11px] font-semibold tracking-widest uppercase"
            style={{ color: '#6b7280' }}
          >
            RESTRICTED ACCESS
          </span>
        </div>

        {/* Centered Form */}
        <div className="flex-1 flex flex-col justify-center max-w-md mx-auto w-full py-8">
          <div className="mb-7">
            <h2
              className="text-3xl sm:text-4xl font-bold mb-2"
              style={{ color: isLight ? '#111827' : 'var(--color-foreground)' }}
            >
              {mode === 'login' ? 'Welcome back.' : 'Create account.'}
            </h2>
            <p className="text-sm" style={{ color: '#6b7280' }}>
              {mode === 'login'
                ? 'Sign in to your investigation workspace.'
                : 'Create a local investigator account to get started.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="login-fullname"
                  className="block text-sm font-medium mb-1.5"
                  style={{ color: isLight ? '#374151' : '#d1d5db' }}
                >
                  Full name
                </label>
                <input
                  id="login-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Maya Reynolds"
                  className="w-full px-4 py-2.5 rounded-lg text-sm outline-none focus:ring-2 focus:ring-amber-400/50 transition"
                  style={inputStyle}
                  required
                />
              </div>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="block text-sm font-medium mb-1.5"
                style={{ color: isLight ? '#374151' : '#d1d5db' }}
              >
                Work email
              </label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="analyst@agency.gov"
                className="w-full px-4 py-2.5 rounded-lg text-sm outline-none focus:ring-2 focus:ring-amber-400/50 transition"
                style={inputStyle}
                required
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label
                  htmlFor="login-password"
                  className="text-sm font-medium"
                  style={{ color: isLight ? '#374151' : '#d1d5db' }}
                >
                  Password
                </label>
                <span className="text-xs" style={{ color: '#6b7280' }}>
                  Min. 6 characters
                </span>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-4 py-2.5 pr-11 rounded-lg text-sm outline-none focus:ring-2 focus:ring-amber-400/50 transition"
                  style={inputStyle}
                  minLength={6}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {mode === 'login' && (
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded accent-amber-400"
                />
                <span className="text-xs sm:text-sm" style={{ color: '#6b7280' }}>
                  Remember this device
                </span>
              </label>
            )}

            {error && (
              <div
                className="px-4 py-3 rounded-lg text-xs sm:text-sm"
                style={{
                  background: 'rgba(239,68,68,.12)',
                  color: '#ef4444',
                  border: '1px solid rgba(239,68,68,.25)',
                }}
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-lg font-semibold text-sm transition-all cursor-pointer disabled:opacity-60"
              style={{
                background: 'var(--color-gold)',
                color: '#111111',
              }}
            >
              {loading ? (
                <span>Please wait...</span>
              ) : (
                <>
                  <span>{mode === 'login' ? 'Login' : 'Create Account'}</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>

            <div className="relative flex items-center gap-3 py-1">
              <div
                className="flex-1 h-px"
                style={{ background: isLight ? '#e5e7eb' : '#2e2e2e' }}
              />
              <span className="text-[11px] uppercase tracking-wider" style={{ color: '#9ca3af' }}>
                {mode === 'login' ? 'New to VERITECH?' : 'Already registered?'}
              </span>
              <div
                className="flex-1 h-px"
                style={{ background: isLight ? '#e5e7eb' : '#2e2e2e' }}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'login' ? 'signup' : 'login');
                  setError(null);
                }}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs sm:text-sm font-medium transition cursor-pointer"
                style={{
                  background: isLight ? '#f9fafb' : '#1a1a1a',
                  border: `1px solid ${isLight ? '#e5e7eb' : '#2e2e2e'}`,
                  color: isLight ? '#111827' : '#e5e7eb',
                }}
              >
                {mode === 'login' ? 'Create Account (Sign Up)' : 'Back to Login'}
              </button>

              <button
                type="button"
                disabled
                title="Organization SSO is not configured"
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs sm:text-sm font-medium opacity-60 cursor-not-allowed"
                style={{
                  background: isLight ? '#f9fafb' : '#1a1a1a',
                  border: `1px solid ${isLight ? '#e5e7eb' : '#2e2e2e'}`,
                  color: isLight ? '#374151' : '#9ca3af',
                }}
              >
                <Building2 size={15} />
                Organization SSO
              </button>
            </div>
          </form>


        </div>

        {/* Bottom Appearance + Footer */}
        <div className="pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 max-w-md mx-auto w-full">
          <div>
            <div
              className="text-[10px] font-semibold tracking-widest uppercase mb-2"
              style={{ color: '#6b7280' }}
            >
              Appearance
            </div>
            <div
              className="inline-flex rounded-lg p-0.5"
              style={{
                background: isLight ? '#f3f4f6' : '#1a1a1a',
                border: `1px solid ${isLight ? '#e5e7eb' : '#2e2e2e'}`,
              }}
            >
              {themes.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setTheme(t.value)}
                  className="px-3.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer"
                  style={{
                    background:
                      theme === t.value
                        ? isLight
                          ? '#ffffff'
                          : 'var(--color-gold)'
                        : 'transparent',
                    color:
                      theme === t.value
                        ? '#111111'
                        : '#6b7280',
                    boxShadow: theme === t.value ? '0 1px 2px rgba(0,0,0,0.08)' : undefined,
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="text-xs" style={{ color: '#9ca3af' }}>
            Privacy · Security
          </div>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import Logo from './Logo'
import ThemeSwitch from './ThemeSwitch'

const inputClass =
  'w-full rounded-lg border border-line bg-sunken px-3 py-2.5 text-sm text-ink placeholder:text-mute/70 outline-none transition-colors focus:border-accent'

export default function Login({ onLogin, theme, setTheme }) {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const isLogin = mode === 'login'

  const handleSubmit = (e) => {
    e.preventDefault()
    onLogin() // any input is accepted for now
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-app px-6 py-10">
      <div className="w-full max-w-md rounded-lg border border-line bg-panel p-8">
        <Logo size={36} />

        <h1 className="mt-8 text-2xl font-semibold text-ink">Truth Through Technology</h1>
        <p className="mt-1.5 text-sm text-mute">
          {isLogin
            ? 'Sign in to your secure investigation workspace.'
            : 'Create an account to start an investigation workspace.'}
        </p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          {!isLogin && (
            <div>
              <label htmlFor="name" className="mb-1.5 block text-xs font-medium text-ink">
                Full name
              </label>
              <input
                id="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className={inputClass}
                required
              />
            </div>
          )}

          <div>
            <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-ink">
              Work email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="analyst@agency.gov"
              className={inputClass}
              required
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-ink">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className={`${inputClass} pr-10`}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-mute hover:text-ink"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink transition-opacity hover:opacity-90"
          >
            {isLogin ? 'Login' : 'Create account'}
            <ArrowRight size={16} />
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-mute">
          {isLogin ? "Don't have an account? " : 'Already have an account? '}
          <button
            type="button"
            onClick={() => setMode(isLogin ? 'signup' : 'login')}
            className="font-medium text-cyan hover:underline"
          >
            {isLogin ? 'Sign Up' : 'Login'}
          </button>
        </p>
      </div>

      <div className="mt-6">
        <ThemeSwitch theme={theme} setTheme={setTheme} />
      </div>
    </div>
  )
}

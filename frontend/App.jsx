import { useEffect, useState } from 'react'
import Login from './Login'
import Dashboard from './Dashboard'

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [theme, setTheme] = useState('dark')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  if (!isAuthenticated) {
    return (
      <Login
        theme={theme}
        setTheme={setTheme}
        onLogin={() => setIsAuthenticated(true)}
      />
    )
  }

  return (
    <Dashboard
      theme={theme}
      setTheme={setTheme}
      onLogout={() => setIsAuthenticated(false)}
    />
  )
}

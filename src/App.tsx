import { AppShell } from './components/layout/AppShell'
import { AuthPage } from './pages/AuthPage'
import { useAuth } from './hooks/useAuth'

function App() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <main className="app">
        <p className="app__loading">Sharpening pencils…</p>
      </main>
    )
  }

  if (!user) {
    return <AuthPage />
  }

  return <AppShell />
}

export default App
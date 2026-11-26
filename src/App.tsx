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

  return (
    <main className="app">
      <h1 className="app__title">WoW Timer</h1>
    </main>
  )
}

export default App
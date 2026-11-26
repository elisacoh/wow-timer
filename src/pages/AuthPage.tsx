import { MagicLinkForm } from '../components/auth/MagicLinkForm'
import { useAuth } from '../hooks/useAuth'

export function AuthPage() {
  const { configured, signInWithMagicLink } = useAuth()

  if (!configured) {
    return (
      <main className="auth-page">
        <h1 className="auth-page__title">WoW Timer</h1>
        <div className="auth-page__panel auth-page__panel--empty">
          <p className="auth-page__lede">Supabase isn&apos;t wired up yet.</p>
          <p className="auth-page__body">
            Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to a{' '}
            <code>.env</code> file (see <code>.env.example</code>), then restart the dev server.
          </p>
        </div>
      </main>
    )
  }

  return (
    <main className="auth-page">
      <h1 className="auth-page__title">WoW Timer</h1>
      <p className="auth-page__lede">Sign in with a magic link — no password doodle required.</p>
      <div className="auth-page__panel">
        <MagicLinkForm onSubmit={signInWithMagicLink} />
      </div>
    </main>
  )
}
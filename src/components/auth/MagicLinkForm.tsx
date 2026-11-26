import { useState, type FormEvent } from 'react'

type MagicLinkFormProps = {
  onSubmit: (email: string) => Promise<{ error: string | null }>
  disabled?: boolean
}

export function MagicLinkForm({ onSubmit, disabled }: MagicLinkFormProps) {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<'idle' | 'submitting' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled || status === 'submitting') return

    setStatus('submitting')
    setError(null)
    const result = await onSubmit(email)
    if (result.error) {
      setError(result.error)
      setStatus('idle')
      return
    }
    setStatus('sent')
  }

  if (status === 'sent') {
    return (
      <div className="auth-form auth-form--sent">
        <p className="auth-form__note">Magic link sketched — check your inbox.</p>
        <p className="auth-form__hint">{email.trim()}</p>
        <button
          type="button"
          className="auth-form__link"
          onClick={() => {
            setStatus('idle')
            setError(null)
          }}
        >
          Use another email
        </button>
      </div>
    )
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit} noValidate>
      <label className="auth-form__label" htmlFor="auth-email">
        Email
      </label>
      <input
        id="auth-email"
        className="auth-form__input"
        type="email"
        name="email"
        autoComplete="email"
        placeholder="you@example.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        disabled={disabled || status === 'submitting'}
        required
      />
      {error ? (
        <p className="auth-form__error" role="alert">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        className="auth-form__submit"
        disabled={disabled || status === 'submitting'}
      >
        {status === 'submitting' ? 'Sending…' : 'Send magic link'}
      </button>
    </form>
  )
}
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { createBrowserClient } from '../../lib/supabase/client'
import { useAuth } from '../../hooks/useAuth'

export type TrackerMemberRow = {
  id: string
  invited_email: string
  status: 'pending' | 'active' | 'revoked'
  member_user_id: string | null
  created_at: string
}

const OPEN_STATUSES = ['pending', 'active'] as const

async function loadMembers(ownerId: string): Promise<TrackerMemberRow[]> {
  const client = createBrowserClient()
  if (!client) return []
  const { data, error } = await client
    .from('tracker_members')
    .select('id, invited_email, status, member_user_id, created_at')
    .eq('tracker_owner_id', ownerId)
    .in('status', [...OPEN_STATUSES])
    .order('created_at', { ascending: false })
  if (error) {
    console.warn('tracker_members:', error.message)
    return []
  }
  return (data ?? []) as TrackerMemberRow[]
}

export function InviteViewerForm() {
  const { roleContext, refreshTrackerMemberships } = useAuth()
  const ownerId = roleContext?.userId ?? ''
  const [email, setEmail] = useState('')
  const [members, setMembers] = useState<TrackerMemberRow[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!ownerId) {
      setMembers([])
      setLoading(false)
      return
    }
    setLoading(true)
    const rows = await loadMembers(ownerId)
    setMembers(rows)
    setLoading(false)
  }, [ownerId])

  useEffect(() => {
    void reload()
  }, [reload])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    const client = createBrowserClient()
    if (!client) {
      setError('Supabase non configuré.')
      return
    }
  setSubmitting(true)
    setError(null)
    setNotice(null)
    const trimmed = email.trim()
    const { error: rpcError } = await client.rpc('invite_viewer', { p_email: trimmed })
    setSubmitting(false)
    if (rpcError) {
      setError(rpcError.message)
      return
    }
    setEmail('')
    setNotice(
      'Invitation enregistrée. Le viewer doit ouvrir l’app et se connecter avec ce même email (lien magique).',
    )
    await reload()
    await refreshTrackerMemberships()
  }

  async function handleRevoke(memberId: string) {
    const client = createBrowserClient()
    if (!client) return
    setError(null)
    const { error: rpcError } = await client.rpc('revoke_viewer', { p_member_id: memberId })
    if (rpcError) {
      setError(rpcError.message)
      return
    }
    await reload()
  }

  if (roleContext?.mode !== 'player') return null

  return (
    <section className="invite-viewer" aria-labelledby="invite-viewer-title">
      <h3 id="invite-viewer-title" className="invite-viewer__title">
        Inviter un viewer
      </h3>
      <form className="invite-viewer__form" onSubmit={handleSubmit} noValidate>
        <label className="invite-viewer__label" htmlFor="invite-email">
          Email
        </label>
        <input
          id="invite-email"
          className="invite-viewer__input"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="viewer@example.com"
          disabled={submitting}
          required
        />
        {error ? (
          <p className="invite-viewer__error" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? <p className="invite-viewer__notice">{notice}</p> : null}
        <button type="submit" className="invite-viewer__submit" disabled={submitting}>
          {submitting ? 'Envoi…' : 'Inviter'}
        </button>
      </form>

      <div className="invite-viewer__list-wrap">
        <h4 className="invite-viewer__list-title">Membres</h4>
        {loading ? (
          <p className="invite-viewer__hint">Chargement…</p>
        ) : members.length === 0 ? (
          <p className="invite-viewer__hint">Aucun viewer pour l&apos;instant.</p>
        ) : (
          <ul className="invite-viewer__list">
            {members.map((m) => (
              <li key={m.id} className="invite-viewer__row">
                <span className="invite-viewer__email">{m.invited_email}</span>
                <span className="invite-viewer__status" data-status={m.status}>
                  {m.status === 'pending' ? 'en attente' : 'actif'}
                </span>
                <button
                  type="button"
                  className="invite-viewer__revoke"
                  onClick={() => void handleRevoke(m.id)}
                >
                  Révoquer
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
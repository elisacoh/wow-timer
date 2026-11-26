import { useState } from 'react'
import {
  isoToJerusalemDateTime,
  jerusalemDateTimeToIso,
} from '../../lib/session/daySessions'
import { softDeleteSessionMutation, upsertSessionMutation } from '../../lib/session/mutations'
import type { Session } from '../../lib/session/types'

type SessionFormProps = {
  session: Session | null
  dayKey: string
  ownerId: string
  onDone: () => void
  onCancel: () => void
}

export function SessionForm({ session, dayKey, ownerId, onDone, onCancel }: SessionFormProps) {
  const initialStart = session
    ? isoToJerusalemDateTime(session.startedAt)
    : { date: dayKey, time: '12:00' }
  const initialEnd = session?.endedAt
    ? isoToJerusalemDateTime(session.endedAt)
    : { date: dayKey, time: '13:00' }

  const [startDate, setStartDate] = useState(initialStart.date)
  const [startTime, setStartTime] = useState(initialStart.time)
  const [endDate, setEndDate] = useState(initialEnd.date)
  const [endTime, setEndTime] = useState(initialEnd.time)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setError(null)
    const startedAt = jerusalemDateTimeToIso(startDate, startTime)
    const endedAt = jerusalemDateTimeToIso(endDate, endTime)
    if (new Date(endedAt).getTime() < new Date(startedAt).getTime()) {
      setError('La fin doit être après le début.')
      return
    }
    setBusy(true)
    try {
      await upsertSessionMutation({
        sessionId: session?.id ?? crypto.randomUUID(),
        startedAt,
        endedAt,
        version: session?.version,
        userId: ownerId,
      })
      onDone()
    } catch {
      setError('Erreur lors de l’enregistrement.')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!session) return
    setBusy(true)
    try {
      await softDeleteSessionMutation(session)
      onDone()
    } catch {
      setError('Erreur lors de la suppression.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="session-form"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <fieldset className="session-form__fieldset">
        <legend>Début (Jerusalem)</legend>
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          required
        />
        <input
          type="time"
          value={startTime}
          onChange={(e) => setStartTime(e.target.value)}
          required
        />
      </fieldset>
      <fieldset className="session-form__fieldset">
        <legend>Fin (Jerusalem)</legend>
        <input
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          required
        />
        <input
          type="time"
          value={endTime}
          onChange={(e) => setEndTime(e.target.value)}
          required
        />
      </fieldset>
      {error ? (
        <p className="session-form__error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="session-form__actions">
        <button type="button" className="session-form__secondary" onClick={onCancel} disabled={busy}>
          Annuler
        </button>
        {session ? (
          <button type="button" className="session-form__danger" onClick={() => void remove()} disabled={busy}>
            Supprimer
          </button>
        ) : null}
        <button type="submit" className="session-form__primary" disabled={busy}>
          Enregistrer
        </button>
      </div>
    </form>
  )
}
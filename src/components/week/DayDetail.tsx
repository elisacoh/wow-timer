import { useEffect, useState } from 'react'
import { formatTimeLabel, formatTotalDuration } from '../../lib/format/duration'
import { sessionsOverlappingDay } from '../../lib/session/daySessions'
import type { Session } from '../../lib/session/types'
import { endOfDayUtc, startOfDayUtc } from '../../lib/time/jerusalem'
import { totalMsForRange } from '../../lib/session/totals'
import { SessionForm } from './SessionForm'

type DayDetailProps = {
  dayKey: string
  sessions: Session[]
  nowMs: number
  canEdit: boolean
  ownerId: string
  onClose: () => void
  onMutated: () => void
}

function useWideLayout(): boolean {
  const [wide, setWide] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 640px)').matches : false,
  )
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)')
    const onChange = () => setWide(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return wide
}

function sessionDurationMs(s: Session, nowMs: number): number {
  const end = s.endedAt ? new Date(s.endedAt).getTime() : nowMs
  return Math.max(0, end - new Date(s.startedAt).getTime())
}

export function DayDetail({
  dayKey,
  sessions,
  nowMs,
  canEdit,
  ownerId,
  onClose,
  onMutated,
}: DayDetailProps) {
  const wide = useWideLayout()
  const daySessions = sessionsOverlappingDay(sessions, dayKey, nowMs)
  const [editing, setEditing] = useState<Session | 'new' | null>(null)

  const dayStart = new Date(startOfDayUtc(dayKey)).getTime()
  const dayEnd = new Date(endOfDayUtc(dayKey)).getTime()
  const dayTotal = totalMsForRange(sessions, dayStart, dayEnd, nowMs)

  const panel = (
    <div
      className={`day-detail${wide ? ' day-detail--popover' : ' day-detail--sheet'}`}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
    >
      <header className="day-detail__header">
        <h3 className="day-detail__title">{dayKey}</h3>
        <button type="button" className="day-detail__close" onClick={onClose} aria-label="Fermer">
          ×
        </button>
      </header>
      <p className="day-detail__total">Total : {formatTotalDuration(dayTotal)}</p>

      {editing ? (
        <SessionForm
          session={editing === 'new' ? null : editing}
          dayKey={dayKey}
          ownerId={ownerId}
          onCancel={() => setEditing(null)}
          onDone={() => {
            setEditing(null)
            onMutated()
          }}
        />
      ) : (
        <>
          <ul className="day-detail__list">
            {daySessions.map((s) => (
              <li
                key={s.id}
                className={`day-detail__item${s.needsReview ? ' day-detail__item--review' : ''}`}
              >
                <span>
                  {formatTimeLabel(s.startedAt)} –{' '}
                  {s.endedAt ? formatTimeLabel(s.endedAt) : 'en cours'}
                  {s.needsReview ? (
                    <span className="day-detail__review" title="Conflit de synchro">
                      {' '}
                      · à revoir
                    </span>
                  ) : null}
                </span>
                <span className="day-detail__dur">{formatTotalDuration(sessionDurationMs(s, nowMs))}</span>
                {canEdit ? (
                  <button type="button" onClick={() => setEditing(s)}>
                    Modifier
                  </button>
                ) : null}
              </li>
            ))}
            {daySessions.length === 0 ? (
              <li className="day-detail__empty">Aucune session ce jour.</li>
            ) : null}
          </ul>
          {canEdit ? (
            <button type="button" className="day-detail__add" onClick={() => setEditing('new')}>
              Ajouter une session
            </button>
          ) : null}
        </>
      )}
    </div>
  )

  if (wide) {
    return <div className="day-detail-backdrop" onClick={onClose} role="presentation">{panel}</div>
  }

  return (
    <div className="day-detail-backdrop day-detail-backdrop--sheet" onClick={onClose} role="presentation">
      {panel}
    </div>
  )
}
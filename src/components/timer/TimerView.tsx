import { useMemo, useState } from 'react'
import { useAuth } from '../../hooks/useAuth'
import { useSessions } from '../../hooks/useSessions'
import { useTimerContext } from '../../hooks/TimerContext'
import { formatTimeLabel } from '../../lib/format/duration'
import { totalMsForRange } from '../../lib/session/totals'
import { thisWeekRangeUtc, todayRangeUtc } from '../../lib/time/ranges'
import { ChronoDisplay } from './ChronoDisplay'
import { PlayPauseButton } from './PlayPauseButton'
import { TimerTotals } from './TimerTotals'
import { InviteViewerForm } from '../auth/InviteViewerForm'

type TimerViewProps = {
  refreshKey?: number
}

export function TimerView({ refreshKey = 0 }: TimerViewProps) {
  const { roleContext } = useAuth()
  const ownerId = roleContext?.focusedTrackerOwnerId ?? ''
  // Viewer live chrono / focus switching: Task 10 (viewerOwnerIds already on roleContext).
  const timer = useTimerContext()

  const { sessions } = useSessions(ownerId, refreshKey)

  const nowMs = Date.now()
  const today = todayRangeUtc(nowMs)
  const week = thisWeekRangeUtc(nowMs)

  const todayMs = useMemo(
    () => totalMsForRange(sessions, today.startMs, today.endMs, nowMs),
    [sessions, today.startMs, today.endMs, nowMs],
  )
  const weekMs = useMemo(
    () => totalMsForRange(sessions, week.startMs, week.endMs, nowMs),
    [sessions, week.startMs, week.endMs, nowMs],
  )

  const statusLabel = timer.isRunning ? 'en jeu' : "à l'arrêt"
  const [showInvites, setShowInvites] = useState(false)
  const isPlayerOnOwnTracker =
    roleContext?.mode === 'player' && ownerId === roleContext.userId

  return (
    <section className="timer-view" aria-label="Minuteur WoW">
      <p className="timer-view__status">
        <span className="timer-view__status-dot" data-running={timer.isRunning} />
        {statusLabel}
        {timer.isRunning && timer.startedAt ? (
          <span className="timer-view__since">
            {' '}
            — depuis {formatTimeLabel(timer.startedAt)}
          </span>
        ) : null}
      </p>

      <ChronoDisplay chrono={timer.chrono} running={timer.isRunning} />

      <PlayPauseButton
        isRunning={timer.isRunning}
        onPlay={() => void timer.play()}
        onPause={() => void timer.pause()}
        disabled={roleContext?.mode !== 'player'}
      />

      <TimerTotals todayMs={todayMs} weekMs={weekMs} />

      {isPlayerOnOwnTracker ? (
        <div className="timer-view__invites">
          <button
            type="button"
            className="timer-view__invites-toggle"
            aria-expanded={showInvites}
            onClick={() => setShowInvites((v) => !v)}
          >
            Viewers & invites
          </button>
          {showInvites ? <InviteViewerForm /> : null}
        </div>
      ) : null}
    </section>
  )
}
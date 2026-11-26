import { useEffect, useMemo, useState } from 'react'
import { formatTotalDuration } from '../../lib/format/duration'
import { firstSessionHourInWeek } from '../../lib/session/daySessions'
import { totalMsForRange } from '../../lib/session/totals'
import { weekRangeContaining } from '../../lib/time/week'
import { shiftWeekAnchor, weekDayKeysForAnchor } from '../../lib/time/weekDays'
import { useSessions } from '../../hooks/useSessions'
import { DayDetail } from './DayDetail'
import { WeekGrid } from './WeekGrid'
import { WeekNav } from './WeekNav'

type WeekViewProps = {
  ownerId: string
  canEdit: boolean
  refreshKey?: number
  onMutation?: () => void
}

export function WeekView({ ownerId, canEdit, refreshKey = 0, onMutation }: WeekViewProps) {
  const [anchorIso, setAnchorIso] = useState(() => new Date().toISOString())
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const { sessions, reload } = useSessions(ownerId, refreshKey)

  const { weekStartMs, weekEndMs } = useMemo(() => {
    const { weekStartUtc, weekEndUtc } = weekRangeContaining(anchorIso)
    return {
      weekStartMs: new Date(weekStartUtc).getTime(),
      weekEndMs: new Date(weekEndUtc).getTime(),
    }
  }, [anchorIso])

  const dayKeys = useMemo(() => weekDayKeysForAnchor(anchorIso), [anchorIso])

  const weekSessions = useMemo(
    () =>
      sessions.filter((s) => {
        if (s.deletedAt) return false
        const sStart = new Date(s.startedAt).getTime()
        const sEnd = s.endedAt ? new Date(s.endedAt).getTime() : nowMs
        return sStart <= weekEndMs && sEnd >= weekStartMs
      }),
    [sessions, weekStartMs, weekEndMs, nowMs],
  )

  const hasActive = sessions.some((s) => !s.deletedAt && !s.endedAt)

  useEffect(() => {
    if (!hasActive) return
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [hasActive])

  const weekTotalMs = useMemo(
    () => totalMsForRange(sessions, weekStartMs, weekEndMs, nowMs),
    [sessions, weekStartMs, weekEndMs, nowMs],
  )

  const scrollToHour = useMemo(() => {
    const h = firstSessionHourInWeek(sessions, weekStartMs, weekEndMs)
    return h ?? 8
  }, [sessions, weekStartMs, weekEndMs])

  const currentWeek = useMemo(() => {
    const now = new Date().toISOString()
    const a = weekRangeContaining(anchorIso).weekStartUtc
    const b = weekRangeContaining(now).weekStartUtc
    return a === b
  }, [anchorIso])

  const onMutated = () => {
    void reload()
    onMutation?.()
  }

  return (
    <section className="week-view" aria-label="Grille hebdomadaire">
      <WeekNav
        anchorIso={anchorIso}
        isCurrentWeek={currentWeek}
        onPrev={() => setAnchorIso(shiftWeekAnchor(anchorIso, -1))}
        onNext={() => setAnchorIso(shiftWeekAnchor(anchorIso, 1))}
        onThisWeek={() => setAnchorIso(new Date().toISOString())}
      />
      <p className="week-view__total">Semaine : {formatTotalDuration(weekTotalMs)}</p>
      <WeekGrid
        dayKeys={dayKeys}
        sessions={weekSessions}
        nowMs={nowMs}
        scrollToHour={scrollToHour}
        onDaySelect={(dk) => setSelectedDay(dk)}
      />
      {selectedDay ? (
        <DayDetail
          dayKey={selectedDay}
          sessions={sessions}
          nowMs={nowMs}
          canEdit={canEdit}
          ownerId={ownerId}
          onClose={() => setSelectedDay(null)}
          onMutated={onMutated}
        />
      ) : null}
    </section>
  )
}
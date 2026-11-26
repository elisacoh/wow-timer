import { fromZonedTime } from 'date-fns-tz'
import { endOfDayUtc, startOfDayUtc, TZ, toZonedParts } from '../time/jerusalem'
import type { Session } from './types'

export function sessionsOverlappingDay(
  sessions: Session[],
  dayKey: string,
  nowMs: number,
): Session[] {
  const startMs = new Date(startOfDayUtc(dayKey)).getTime()
  const endMs = new Date(endOfDayUtc(dayKey)).getTime()

  return sessions
    .filter((s) => {
      if (s.deletedAt) return false
      const sStart = new Date(s.startedAt).getTime()
      const sEnd = s.endedAt ? new Date(s.endedAt).getTime() : nowMs
      return sStart < endMs && sEnd > startMs
    })
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
}

export function firstSessionHourInWeek(
  sessions: Session[],
  weekStartMs: number,
  weekEndMs: number,
): number | null {
  let earliest: string | null = null
  for (const s of sessions) {
    if (s.deletedAt) continue
    const t = new Date(s.startedAt).getTime()
    if (t < weekStartMs || t > weekEndMs) continue
    if (!earliest || s.startedAt < earliest) earliest = s.startedAt
  }
  if (!earliest) return null
  const { hour } = toZonedParts(earliest)
  return hour
}

export function isoToJerusalemDateTime(iso: string): { date: string; time: string } {
  const { y, m, d, hour, minute } = toZonedParts(iso)
  const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  return { date, time }
}

export function jerusalemDateTimeToIso(date: string, time: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = time.split(':').map(Number)
  return fromZonedTime(new Date(y, m - 1, d, h, min, 0, 0), TZ).toISOString()
}
import { toZonedTime } from 'date-fns-tz'
import { endOfDayUtc, startOfDayUtc, TZ } from './jerusalem'

function jerusalemDateKey(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** Pure calendar y-m-d arithmetic (Jerusalem wall dates, not zoned Date mutation). */
function addJerusalemCalendarDays(
  y: number,
  m: number,
  d: number,
  delta: number,
): { y: number; m: number; d: number } {
  const base = new Date(Date.UTC(y, m - 1, d))
  base.setUTCDate(base.getUTCDate() + delta)
  return { y: base.getUTCFullYear(), m: base.getUTCMonth() + 1, d: base.getUTCDate() }
}

export function weekRangeContaining(utcIso: string): {
  weekStartUtc: string
  weekEndUtc: string
} {
  const zoned = toZonedTime(new Date(utcIso), TZ)
  const y = zoned.getFullYear()
  const m = zoned.getMonth() + 1
  const d = zoned.getDate()
  const daysFromSunday = zoned.getDay()

  const sunday = addJerusalemCalendarDays(y, m, d, -daysFromSunday)
  const saturday = addJerusalemCalendarDays(sunday.y, sunday.m, sunday.d, 6)

  const weekStartUtc = startOfDayUtc(jerusalemDateKey(sunday.y, sunday.m, sunday.d))
  const weekEndUtc = endOfDayUtc(jerusalemDateKey(saturday.y, saturday.m, saturday.d))

  return { weekStartUtc, weekEndUtc }
}
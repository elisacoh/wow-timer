import { addDays } from 'date-fns'
import { toZonedTime } from 'date-fns-tz'
import { endOfDayUtc, startOfDayUtc, TZ } from './jerusalem'

function jerusalemDateKeyFromZoned(zoned: Date): string {
  const y = zoned.getFullYear()
  const m = String(zoned.getMonth() + 1).padStart(2, '0')
  const d = String(zoned.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function weekRangeContaining(utcIso: string): {
  weekStartUtc: string
  weekEndUtc: string
} {
  const zoned = toZonedTime(new Date(utcIso), TZ)
  const daysFromSunday = zoned.getDay()
  const sunday = addDays(zoned, -daysFromSunday)
  const saturday = addDays(sunday, 6)

  const weekStartUtc = startOfDayUtc(jerusalemDateKeyFromZoned(sunday))
  const weekEndUtc = endOfDayUtc(jerusalemDateKeyFromZoned(saturday))

  return { weekStartUtc, weekEndUtc }
}
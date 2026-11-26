import { fromZonedTime, toZonedTime } from 'date-fns-tz'

export const TZ = 'Asia/Jerusalem'

export type ZonedParts = {
  y: number
  m: number
  d: number
  hour: number
  minute: number
}

export function toZonedParts(utcIso: string): ZonedParts {
  const zoned = toZonedTime(new Date(utcIso), TZ)
  return {
    y: zoned.getFullYear(),
    m: zoned.getMonth() + 1,
    d: zoned.getDate(),
    hour: zoned.getHours(),
    minute: zoned.getMinutes(),
  }
}

function parseJerusalemDate(jerusalemDate: string): { y: number; m: number; d: number } {
  const [y, m, d] = jerusalemDate.split('-').map(Number)
  return { y, m, d }
}

export function startOfDayUtc(jerusalemDate: string): string {
  const { y, m, d } = parseJerusalemDate(jerusalemDate)
  return fromZonedTime(new Date(y, m - 1, d, 0, 0, 0, 0), TZ).toISOString()
}

export function endOfDayUtc(jerusalemDate: string): string {
  const { y, m, d } = parseJerusalemDate(jerusalemDate)
  return fromZonedTime(new Date(y, m - 1, d, 23, 59, 59, 999), TZ).toISOString()
}

export function jerusalemHourBoundsUtc(
  dayKey: string,
  hour: number,
): { startMs: number; endMs: number } {
  const { y, m, d } = parseJerusalemDate(dayKey)
  const startMs = fromZonedTime(new Date(y, m - 1, d, hour, 0, 0, 0), TZ).getTime()
  const endMs = fromZonedTime(new Date(y, m - 1, d, hour + 1, 0, 0, 0), TZ).getTime()
  return { startMs, endMs }
}
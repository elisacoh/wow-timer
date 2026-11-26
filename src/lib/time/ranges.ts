import { endOfDayUtc, startOfDayUtc, toZonedParts } from './jerusalem'
import { weekRangeContaining } from './week'

function jerusalemDayKey(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function todayRangeUtc(nowMs: number = Date.now()): {
  startMs: number
  endMs: number
} {
  const { y, m, d } = toZonedParts(new Date(nowMs).toISOString())
  const dayKey = jerusalemDayKey(y, m, d)
  return {
    startMs: new Date(startOfDayUtc(dayKey)).getTime(),
    endMs: new Date(endOfDayUtc(dayKey)).getTime(),
  }
}

export function thisWeekRangeUtc(nowMs: number = Date.now()): {
  startMs: number
  endMs: number
} {
  const { weekStartUtc, weekEndUtc } = weekRangeContaining(new Date(nowMs).toISOString())
  return {
    startMs: new Date(weekStartUtc).getTime(),
    endMs: new Date(weekEndUtc).getTime(),
  }
}
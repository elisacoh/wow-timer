import { jerusalemHourBoundsUtc } from '../time/jerusalem'
import { mergeIntervals, unionDurationMs } from '../time/intervals'
import type { Session } from './types'

export function cellFillRatio(
  session: Session,
  dayKey: string,
  hour: number,
  nowMs: number = Date.now(),
): number {
  if (session.deletedAt) return 0

  const sessionStart = new Date(session.startedAt).getTime()
  const sessionEnd = session.endedAt ? new Date(session.endedAt).getTime() : nowMs
  const { startMs: cellStart, endMs: cellEnd } = jerusalemHourBoundsUtc(dayKey, hour)

  const overlapStart = Math.max(sessionStart, cellStart)
  const overlapEnd = Math.min(sessionEnd, cellEnd)
  if (overlapStart >= overlapEnd) return 0

  const cellDuration = cellEnd - cellStart
  return Math.min(1, (overlapEnd - overlapStart) / cellDuration)
}

/** Union of all sessions' overlap in one hour cell (for doodle grid). */
export function cellFillRatioAll(
  sessions: Session[],
  dayKey: string,
  hour: number,
  nowMs: number = Date.now(),
): number {
  const { startMs: cellStart, endMs: cellEnd } = jerusalemHourBoundsUtc(dayKey, hour)
  const intervals: { start: number; end: number }[] = []

  for (const s of sessions) {
    if (s.deletedAt) continue
    const sessionStart = new Date(s.startedAt).getTime()
    const sessionEnd = s.endedAt ? new Date(s.endedAt).getTime() : nowMs
    const overlapStart = Math.max(sessionStart, cellStart)
    const overlapEnd = Math.min(sessionEnd, cellEnd)
    if (overlapStart < overlapEnd) {
      intervals.push({ start: overlapStart, end: overlapEnd })
    }
  }

  const merged = mergeIntervals(intervals)
  const overlapMs = unionDurationMs(merged)
  const cellDuration = cellEnd - cellStart
  return cellDuration > 0 ? Math.min(1, overlapMs / cellDuration) : 0
}

function sessionIntervalsInRange(
  sessions: Session[],
  rangeStartMs: number,
  rangeEndMs: number,
  nowMs: number,
): { start: number; end: number }[] {
  const intervals: { start: number; end: number }[] = []

  for (const s of sessions) {
    if (s.deletedAt) continue

    const rawStart = new Date(s.startedAt).getTime()
    const rawEnd = s.endedAt ? new Date(s.endedAt).getTime() : nowMs
    const end = Math.min(rawEnd, nowMs, rangeEndMs)
    const start = Math.max(rawStart, rangeStartMs)

    if (start < end) {
      intervals.push({ start, end })
    }
  }

  return intervals
}

/** Drop sub-second remainder within each partial minute (display is minute-precise). */
function toMinutePreciseMs(raw: number): number {
  const fullMinutes = Math.floor(raw / 60_000)
  const remainder = raw % 60_000
  const remainderWholeSeconds = Math.floor(remainder / 1000) * 1000
  return fullMinutes * 60_000 + remainderWholeSeconds
}

export function totalMsForRange(
  sessions: Session[],
  rangeStartMs: number,
  rangeEndMs: number,
  nowMs: number,
): number {
  const intervals = sessionIntervalsInRange(sessions, rangeStartMs, rangeEndMs, nowMs)
  const merged = mergeIntervals(intervals)
  const raw = unionDurationMs(merged)
  return toMinutePreciseMs(raw)
}
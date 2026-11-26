import { describe, expect, it } from 'vitest'
import type { Session } from './types'
import { cellFillRatio, cellFillRatioAll, totalMsForRange } from './totals'

function session(partial: Partial<Session> & Pick<Session, 'startedAt'>): Session {
  return {
    id: 's1',
    userId: 'u1',
    endedAt: null,
    createdAt: partial.startedAt,
    updatedAt: partial.startedAt,
    deletedAt: null,
    version: 1,
    needsReview: false,
    ...partial,
  }
}

describe('cellFillRatio', () => {
  it('splits session across midnight into separate day cells', () => {
    // 23:30–00:30 Jerusalem on 2024-01-14 / 15 (UTC+2 winter)
    const s = session({
      startedAt: '2024-01-14T21:30:00.000Z',
      endedAt: '2024-01-14T22:30:00.000Z',
    })
    expect(cellFillRatio(s, '2024-01-14', 23)).toBeCloseTo(0.5, 5)
    expect(cellFillRatio(s, '2024-01-15', 0)).toBeCloseTo(0.5, 5)
    expect(cellFillRatio(s, '2024-01-14', 22)).toBe(0)
  })

  it('returns 0 when session does not touch the cell', () => {
    const s = session({
      startedAt: '2024-01-15T08:00:00.000Z',
      endedAt: '2024-01-15T09:00:00.000Z',
    })
    expect(cellFillRatio(s, '2024-01-15', 12)).toBe(0)
  })

  it('clips active session to nowMs for live grid fill', () => {
    const started = '2024-01-15T08:00:00.000Z' // 10:00 Jerusalem
    const nowMs = new Date('2024-01-15T08:30:00.000Z').getTime() // 10:30 Jerusalem
    const s = session({ startedAt: started, endedAt: null })

    expect(cellFillRatio(s, '2024-01-15', 10, nowMs)).toBeCloseTo(0.5, 5)
    expect(cellFillRatio(s, '2024-01-15', 11, nowMs)).toBe(0)
  })
})

describe('cellFillRatioAll', () => {
  it('unions overlaps in one hour cell instead of stacking', () => {
    const nowMs = Date.UTC(2024, 0, 15, 12)
    const sessions = [
      session({
        id: 'a',
        startedAt: '2024-01-15T08:00:00.000Z', // 10:00 Jerusalem
        endedAt: '2024-01-15T08:45:00.000Z',
      }),
      session({
        id: 'b',
        startedAt: '2024-01-15T08:30:00.000Z',
        endedAt: '2024-01-15T09:00:00.000Z',
      }),
    ]
    expect(cellFillRatioAll(sessions, '2024-01-15', 10, nowMs)).toBeCloseTo(1, 5)
  })

  it('counts midnight-crossing session in the late-evening cell only', () => {
    const nowMs = Date.UTC(2024, 0, 15, 12)
    const s = session({
      startedAt: '2024-01-14T21:30:00.000Z',
      endedAt: '2024-01-14T22:30:00.000Z',
    })
    expect(cellFillRatioAll([s], '2024-01-14', 23, nowMs)).toBeCloseTo(0.5, 5)
    expect(cellFillRatioAll([s], '2024-01-15', 0, nowMs)).toBeCloseTo(0.5, 5)
  })
})

describe('totalMsForRange', () => {
  it('includes active session clipped to nowMs', () => {
    const started = '2024-01-15T10:00:00.000Z'
    const nowMs = new Date('2024-01-15T10:45:00.000Z').getTime()
    const rangeStart = new Date('2024-01-15T00:00:00.000Z').getTime()
    const rangeEnd = new Date('2024-01-16T00:00:00.000Z').getTime()

    const total = totalMsForRange(
      [session({ startedAt: started, endedAt: null })],
      rangeStart,
      rangeEnd,
      nowMs,
    )
    expect(total).toBe(45 * 60_000)
  })

  it('uses union not sum for overlapping sessions', () => {
    const rangeStart = 0
    const rangeEnd = 100_000
    const nowMs = 100_000
    const sessions = [
      session({
        id: 'a',
        startedAt: new Date(0).toISOString(),
        endedAt: new Date(60_000).toISOString(),
      }),
      session({
        id: 'b',
        startedAt: new Date(30_000).toISOString(),
        endedAt: new Date(90_000).toISOString(),
      }),
    ]
    expect(totalMsForRange(sessions, rangeStart, rangeEnd, nowMs)).toBe(90_000)
  })

  it('totals are minute-precise (truncates sub-minute union)', () => {
    const rangeStart = 0
    const rangeEnd = 2 * 60 * 60_000
    const nowMs = 2 * 60 * 60_000
    const durationMs = 90 * 60_000 + 500
    const sessions = [
      session({
        startedAt: new Date(0).toISOString(),
        endedAt: new Date(durationMs).toISOString(),
      }),
    ]
    expect(totalMsForRange(sessions, rangeStart, rangeEnd, nowMs)).toBe(90 * 60_000)
  })

  it('ignores soft-deleted sessions', () => {
    const nowMs = 60_000
    const s = session({
      startedAt: new Date(0).toISOString(),
      endedAt: new Date(60_000).toISOString(),
      deletedAt: '2024-01-15T12:00:00.000Z',
    })
    expect(totalMsForRange([s], 0, 60_000, nowMs)).toBe(0)
  })
})
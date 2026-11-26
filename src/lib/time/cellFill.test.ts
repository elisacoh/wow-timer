import { describe, expect, it } from 'vitest'
import type { Session } from '../session/types'
import { cellFillRatio } from '../session/totals'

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

describe('cellFillRatio proportional fill', () => {
  it('20:15–20:45 Jerusalem fills half of the 20:00 cell', () => {
    const s = session({
      startedAt: '2024-01-15T18:15:00.000Z',
      endedAt: '2024-01-15T18:45:00.000Z',
    })
    expect(cellFillRatio(s, '2024-01-15', 20)).toBeCloseTo(0.5, 5)
    expect(cellFillRatio(s, '2024-01-15', 19)).toBe(0)
    expect(cellFillRatio(s, '2024-01-15', 21)).toBe(0)
  })
})
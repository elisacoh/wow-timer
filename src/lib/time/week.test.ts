import { describe, expect, it } from 'vitest'
import { endOfDayUtc, startOfDayUtc, toZonedParts, TZ } from './jerusalem'
import { weekRangeContaining } from './week'

describe('jerusalem helpers', () => {
  it('uses Asia/Jerusalem timezone constant', () => {
    expect(TZ).toBe('Asia/Jerusalem')
  })

  it('converts UTC ISO to Jerusalem calendar parts', () => {
    // 2024-01-14 22:30 UTC → 2024-01-15 00:30 Jerusalem (IST, UTC+2)
    const parts = toZonedParts('2024-01-14T22:30:00.000Z')
    expect(parts).toEqual({ y: 2024, m: 1, d: 15, hour: 0, minute: 30 })
  })

  it('startOfDayUtc and endOfDayUtc bound a Jerusalem calendar day', () => {
    const start = startOfDayUtc('2024-01-15')
    const end = endOfDayUtc('2024-01-15')
    expect(toZonedParts(start)).toMatchObject({ y: 2024, m: 1, d: 15, hour: 0, minute: 0 })
    expect(toZonedParts(end)).toMatchObject({ y: 2024, m: 1, d: 15, hour: 23, minute: 59 })
    expect(new Date(end).getTime()).toBeGreaterThan(new Date(start).getTime())
  })
})

describe('weekRangeContaining', () => {
  it('week containing a Jerusalem Saturday night still Sun-start', () => {
    // Saturday 2024-01-20 23:00 Jerusalem = 2024-01-20T21:00:00.000Z (winter)
    const { weekStartUtc, weekEndUtc } = weekRangeContaining('2024-01-20T21:00:00.000Z')

    expect(toZonedParts(weekStartUtc)).toMatchObject({
      y: 2024,
      m: 1,
      d: 14,
      hour: 0,
      minute: 0,
    })
    expect(toZonedParts(weekEndUtc)).toMatchObject({
      y: 2024,
      m: 1,
      d: 20,
      hour: 23,
      minute: 59,
    })
  })
})
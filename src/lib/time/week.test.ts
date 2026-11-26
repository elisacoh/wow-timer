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

  it('week boundaries stay Sun–Sat across Israel spring-forward (Mar 2024)', () => {
    // DST starts Fri 2024-03-29 02:00 Jerusalem → 03:00; instant is Thu in that week
    const { weekStartUtc, weekEndUtc } = weekRangeContaining('2024-03-28T12:00:00.000Z')

    expect(toZonedParts(weekStartUtc)).toMatchObject({
      y: 2024,
      m: 3,
      d: 24,
      hour: 0,
      minute: 0,
    })
    expect(toZonedParts(weekEndUtc)).toMatchObject({
      y: 2024,
      m: 3,
      d: 30,
      hour: 23,
      minute: 59,
    })
  })

  it('week boundaries stay Sun–Sat across Israel fall-back (Oct 2024)', () => {
    // DST ends Sun 2024-10-27 02:00 Jerusalem → 01:00
    const { weekStartUtc, weekEndUtc } = weekRangeContaining('2024-10-29T10:00:00.000Z')

    expect(toZonedParts(weekStartUtc)).toMatchObject({
      y: 2024,
      m: 10,
      d: 27,
      hour: 0,
      minute: 0,
    })
    expect(toZonedParts(weekEndUtc)).toMatchObject({
      y: 2024,
      m: 11,
      d: 2,
      hour: 23,
      minute: 59,
    })
  })
})
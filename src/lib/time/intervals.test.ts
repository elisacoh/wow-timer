import { describe, expect, it } from 'vitest'
import { mergeIntervals, unionDurationMs } from './intervals'

describe('mergeIntervals', () => {
  it('merges overlapping intervals (union not sum)', () => {
    const merged = mergeIntervals([
      { start: 0, end: 60 },
      { start: 30, end: 90 },
    ])
    expect(merged).toEqual([{ start: 0, end: 90 }])
    expect(
      unionDurationMs([
        { start: 0, end: 60_000 },
        { start: 30_000, end: 90_000 },
      ]),
    ).toBe(90_000)
  })

  it('keeps separate non-overlapping intervals', () => {
    expect(
      mergeIntervals([
        { start: 0, end: 10 },
        { start: 20, end: 30 },
      ]),
    ).toEqual([
      { start: 0, end: 10 },
      { start: 20, end: 30 },
    ])
  })

  it('returns empty array for empty input', () => {
    expect(mergeIntervals([])).toEqual([])
    expect(unionDurationMs([])).toBe(0)
  })
})
import { describe, expect, it } from 'vitest'
import { resolveEndedAtForUpsert } from './sessionFormSave'

describe('resolveEndedAtForUpsert', () => {
  it('keeps active session when end fields cleared on edit', () => {
    const r = resolveEndedAtForUpsert({
      endDate: '',
      endTime: '',
      isNewSession: false,
    })
    expect(r).toEqual({ ok: true, endedAt: null })
  })

  it('requires end for new session', () => {
    const r = resolveEndedAtForUpsert({
      endDate: '',
      endTime: '',
      isNewSession: true,
    })
    expect(r.ok).toBe(false)
  })

  it('parses Jerusalem end when both fields set', () => {
    const r = resolveEndedAtForUpsert({
      endDate: '2024-01-15',
      endTime: '13:00',
      isNewSession: false,
    })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.endedAt).toBe('2024-01-15T11:00:00.000Z')
    }
  })
})
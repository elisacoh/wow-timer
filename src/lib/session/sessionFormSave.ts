import { jerusalemDateTimeToIso } from './daySessions'

export type ResolveEndedAtInput = {
  endDate: string
  endTime: string
  isNewSession: boolean
}

export type ResolveEndedAtResult =
  | { ok: true; endedAt: string | null }
  | { ok: false; error: string }

/** End fields empty = active session (endedAt null). New sessions require an end. */
export function resolveEndedAtForUpsert(input: ResolveEndedAtInput): ResolveEndedAtResult {
  const endDate = input.endDate.trim()
  const endTime = input.endTime.trim()
  const endEmpty = !endDate && !endTime
  const endPartial = (!endDate && endTime) || (endDate && !endTime)

  if (endPartial) {
    return { ok: false, error: 'Renseigne la date et l’heure de fin, ou laisse vide pour une session en cours.' }
  }
  if (endEmpty) {
    if (input.isNewSession) {
      return { ok: false, error: 'La fin est requise pour une nouvelle session.' }
    }
    return { ok: true, endedAt: null }
  }
  return { ok: true, endedAt: jerusalemDateTimeToIso(endDate, endTime) }
}
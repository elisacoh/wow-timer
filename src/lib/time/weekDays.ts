import { startOfDayUtc, toZonedParts } from './jerusalem'
import { weekRangeContaining } from './week'

function jerusalemDayKey(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function addJerusalemCalendarDays(
  y: number,
  m: number,
  d: number,
  delta: number,
): { y: number; m: number; d: number } {
  const base = new Date(Date.UTC(y, m - 1, d))
  base.setUTCDate(base.getUTCDate() + delta)
  return { y: base.getUTCFullYear(), m: base.getUTCMonth() + 1, d: base.getUTCDate() }
}

/** Sunday → Saturday Jerusalem day keys for the week containing anchorIso. */
export function weekDayKeysForAnchor(anchorIso: string): string[] {
  const { weekStartUtc } = weekRangeContaining(anchorIso)
  const { y, m, d } = toZonedParts(weekStartUtc)
  const keys: string[] = []
  let cy = y
  let cm = m
  let cd = d
  for (let i = 0; i < 7; i++) {
    keys.push(jerusalemDayKey(cy, cm, cd))
    const next = addJerusalemCalendarDays(cy, cm, cd, 1)
    cy = next.y
    cm = next.m
    cd = next.d
  }
  return keys
}

const DAY_LABELS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']

export function formatDayHeader(dayKey: string, dayIndex: number): string {
  const d = Number(dayKey.split('-')[2])
  return `${DAY_LABELS[dayIndex]} ${d}`
}

export function formatWeekTitle(anchorIso: string): string {
  const keys = weekDayKeysForAnchor(anchorIso)
  const a = toZonedParts(startOfDayUtc(keys[0]))
  const b = toZonedParts(startOfDayUtc(keys[6]))
  if (a.m === b.m) {
    return `${a.d}–${b.d} ${monthLabel(a.m)} ${a.y}`
  }
  return `${a.d} ${monthLabel(a.m)} – ${b.d} ${monthLabel(b.m)} ${b.y}`
}

function monthLabel(m: number): string {
  const labels = [
    'jan',
    'fév',
    'mar',
    'avr',
    'mai',
    'juin',
    'juil',
    'août',
    'sep',
    'oct',
    'nov',
    'déc',
  ]
  return labels[m - 1] ?? ''
}

export function shiftWeekAnchor(anchorIso: string, deltaWeeks: number): string {
  const { weekStartUtc } = weekRangeContaining(anchorIso)
  const { y, m, d } = toZonedParts(weekStartUtc)
  const next = addJerusalemCalendarDays(y, m, d, deltaWeeks * 7)
  const mid = jerusalemDayKey(next.y, next.m, next.d)
  return `${mid}T12:00:00.000Z`
}
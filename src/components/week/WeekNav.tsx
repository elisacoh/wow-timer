import { formatWeekTitle } from '../../lib/time/weekDays'

type WeekNavProps = {
  anchorIso: string
  isCurrentWeek: boolean
  onPrev: () => void
  onNext: () => void
  onThisWeek: () => void
}

export function WeekNav({ anchorIso, isCurrentWeek, onPrev, onNext, onThisWeek }: WeekNavProps) {
  return (
    <div className="week-nav">
      <button type="button" className="week-nav__arrow" onClick={onPrev} aria-label="Semaine précédente">
        ‹
      </button>
      <div className="week-nav__center">
        <p className="week-nav__title">{formatWeekTitle(anchorIso)}</p>
        {!isCurrentWeek ? (
          <button type="button" className="week-nav__this-week" onClick={onThisWeek}>
            Cette semaine
          </button>
        ) : null}
      </div>
      <button type="button" className="week-nav__arrow" onClick={onNext} aria-label="Semaine suivante">
        ›
      </button>
    </div>
  )
}
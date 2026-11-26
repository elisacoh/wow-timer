import { formatTotalDuration } from '../../lib/format/duration'

type TimerTotalsProps = {
  todayMs: number
  weekMs: number
}

export function TimerTotals({ todayMs, weekMs }: TimerTotalsProps) {
  return (
    <dl className="timer-totals">
      <div className="timer-totals__row">
        <dt>Aujourd&apos;hui</dt>
        <dd>{formatTotalDuration(todayMs)}</dd>
      </div>
      <div className="timer-totals__row">
        <dt>Cette semaine</dt>
        <dd>{formatTotalDuration(weekMs)}</dd>
      </div>
    </dl>
  )
}
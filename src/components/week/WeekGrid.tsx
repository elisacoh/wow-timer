import { useEffect, useRef } from 'react'
import { cellFillRatioAll } from '../../lib/session/totals'
import type { Session } from '../../lib/session/types'
import { formatDayHeader } from '../../lib/time/weekDays'

type WeekGridProps = {
  dayKeys: string[]
  sessions: Session[]
  nowMs: number
  scrollToHour: number
  onDaySelect: (dayKey: string) => void
}

const HOURS = Array.from({ length: 24 }, (_, i) => i)

export function WeekGrid({ dayKeys, sessions, nowMs, scrollToHour, onDaySelect }: WeekGridProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const didScroll = useRef(false)

  useEffect(() => {
    if (didScroll.current || !scrollRef.current) return
    const row = scrollRef.current.querySelector(`[data-hour="${scrollToHour}"]`)
    if (row instanceof HTMLElement) {
      row.scrollIntoView({ block: 'start' })
      didScroll.current = true
    }
  }, [scrollToHour, dayKeys.join(',')])

  useEffect(() => {
    didScroll.current = false
  }, [dayKeys.join(',')])

  return (
    <div className="week-grid">
      <div className="week-grid__corner" aria-hidden />
      {dayKeys.map((dayKey, i) => (
        <button
          key={dayKey}
          type="button"
          className="week-grid__day-head"
          onClick={() => onDaySelect(dayKey)}
        >
          {formatDayHeader(dayKey, i)}
        </button>
      ))}
      <div className="week-grid__body" ref={scrollRef}>
        {HOURS.map((hour) => (
          <div key={hour} className="week-grid__row" data-hour={hour}>
            <span className="week-grid__hour-label">{String(hour).padStart(2, '0')}</span>
            {dayKeys.map((dayKey) => {
              const fill = cellFillRatioAll(sessions, dayKey, hour, nowMs)
              return (
                <button
                  key={`${dayKey}-${hour}`}
                  type="button"
                  className="week-grid__cell"
                  onClick={() => onDaySelect(dayKey)}
                  aria-label={`${formatDayHeader(dayKey, dayKeys.indexOf(dayKey))} ${hour}h`}
                >
                  {fill > 0 ? (
                    <span
                      className="week-grid__fill"
                      style={{ height: `${Math.round(fill * 100)}%` }}
                      data-fill={fill >= 0.99 ? 'full' : 'partial'}
                    />
                  ) : null}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
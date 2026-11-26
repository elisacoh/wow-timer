import { useEffect, useRef, useState } from 'react'

type ChronoDisplayProps = {
  chrono: string
  running: boolean
}

const A11Y_TICK_MS = 60_000

export function ChronoDisplay({ chrono, running }: ChronoDisplayProps) {
  const [announced, setAnnounced] = useState(chrono)
  const lastAnnounceRef = useRef(0)

  useEffect(() => {
    if (!running) {
      setAnnounced(chrono)
      lastAnnounceRef.current = Date.now()
      return
    }
    const now = Date.now()
    if (lastAnnounceRef.current === 0 || now - lastAnnounceRef.current >= A11Y_TICK_MS) {
      lastAnnounceRef.current = now
      setAnnounced(chrono)
    }
  }, [chrono, running])

  return (
    <div
      className={`chrono${running ? ' chrono--pulse' : ''}`}
      aria-live="off"
      aria-atomic="true"
    >
      {chrono}
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {announced}
      </span>
    </div>
  )
}
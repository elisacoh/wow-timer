type ChronoDisplayProps = {
  chrono: string
  running: boolean
}

export function ChronoDisplay({ chrono, running }: ChronoDisplayProps) {
  return (
    <div
      className={`chrono${running ? ' chrono--pulse' : ''}`}
      aria-live="polite"
      aria-atomic="true"
    >
      {chrono}
    </div>
  )
}
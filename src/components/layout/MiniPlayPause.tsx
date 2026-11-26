type MiniPlayPauseProps = {
  isRunning: boolean
  onPlay: () => void
  onPause: () => void
  hidden?: boolean
}

export function MiniPlayPause({ isRunning, onPlay, onPause, hidden }: MiniPlayPauseProps) {
  if (hidden) return null

  return (
    <button
      type="button"
      className="mini-play-pause"
      aria-label={isRunning ? 'Pause' : 'Play'}
      onClick={() => (isRunning ? onPause() : onPlay())}
    >
      {isRunning ? '❚❚' : '▶'}
    </button>
  )
}
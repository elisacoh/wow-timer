type PlayPauseButtonProps = {
  isRunning: boolean
  onPlay: () => void
  onPause: () => void
  disabled?: boolean
}

export function PlayPauseButton({
  isRunning,
  onPlay,
  onPause,
  disabled,
}: PlayPauseButtonProps) {
  if (disabled) return null

  const handleClick = () => {
    if (isRunning) onPause()
    else onPlay()
  }

  return (
    <button
      type="button"
      className={`play-pause${isRunning ? ' play-pause--pause' : ' play-pause--play'}`}
      onClick={handleClick}
      aria-pressed={isRunning}
    >
      {isRunning ? 'Pause' : 'Play'}
    </button>
  )
}
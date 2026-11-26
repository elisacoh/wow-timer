import { useAuth } from '../hooks/useAuth'
import { WeekView } from '../components/week/WeekView'

type WeekPageProps = {
  refreshKey?: number
  onMutation?: () => void
}

export function WeekPage({ refreshKey = 0, onMutation }: WeekPageProps) {
  const { roleContext } = useAuth()
  const ownerId = roleContext?.focusedTrackerOwnerId ?? ''
  const canEdit = roleContext?.mode === 'player'

  return (
    <WeekView ownerId={ownerId} canEdit={canEdit} refreshKey={refreshKey} onMutation={onMutation} />
  )
}
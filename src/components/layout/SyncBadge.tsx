import type { SyncStatus } from '../../lib/idb/queue'

const LABELS: Record<SyncStatus, string> = {
  synced: 'À jour',
  syncing: 'Synchronisation…',
  offline: 'Hors ligne, file locale',
  needs_review: 'Conflit — à revoir',
}

type SyncBadgeProps = {
  status: SyncStatus
  dataMayBeStale?: boolean
}

export function SyncBadge({ status, dataMayBeStale }: SyncBadgeProps) {
  return (
    <span className={`sync-badge sync-badge--${status}`} role="status">
      {LABELS[status]}
      {dataMayBeStale ? ' · données peut-être dépassées' : ''}
    </span>
  )
}
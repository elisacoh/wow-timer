import { useCallback, useEffect, useState } from 'react'
import { getDb } from '../lib/idb/db'
import {
  getStoredSyncStatus,
  type SyncStatus,
} from '../lib/idb/queue'
import {
  computeViewerStale,
  getRealtimeHealth,
  subscribeRealtimeHealth,
} from '../lib/supabase/realtime'

export type SyncStatusInput = {
  online: boolean
  pendingCount: number
  storedStatus: SyncStatus
  hasNeedsReviewSessions: boolean
}

/** Combine signals — never trust meta-only "synced" when the queue still has work. */
export function resolveSyncStatus({
  online,
  pendingCount,
  storedStatus,
  hasNeedsReviewSessions,
}: SyncStatusInput): SyncStatus {
  if (hasNeedsReviewSessions || storedStatus === 'needs_review') {
    return 'needs_review'
  }
  if (!online) {
    return 'offline'
  }
  if (pendingCount > 0 || storedStatus === 'syncing') {
    return 'syncing'
  }
  if (storedStatus === 'offline') {
    return 'offline'
  }
  if (pendingCount === 0 && storedStatus === 'synced') {
    return 'synced'
  }
  // Unknown meta with empty queue → treat as synced
  return pendingCount === 0 ? 'synced' : 'syncing'
}

async function countPendingMutations(): Promise<number> {
  const db = await getDb()
  const all = await db.getAll('mutations')
  return all.filter((m) => m.status === 'pending').length
}

async function hasNeedsReviewInSessions(): Promise<boolean> {
  const db = await getDb()
  const sessions = await db.getAll('sessions')
  return sessions.some((s) => s.needsReview)
}

async function hasActiveSessionForOwner(ownerId: string): Promise<boolean> {
  const db = await getDb()
  const sessions = await db.getAll('sessions')
  return sessions.some(
    (s) =>
      s.userId === ownerId &&
      s.endedAt === null &&
      s.deletedAt === null,
  )
}

export type UseSyncStatusOptions = {
  pollMs?: number
  /** Tracker whose sessions we display (focusedTrackerOwnerId). */
  ownerId?: string
  /** Viewer mode — stale hint only shown to viewers. */
  isViewer?: boolean
}

export function useSyncStatus(options: UseSyncStatusOptions = {}) {
  const { pollMs = 3000, ownerId = '', isViewer = false } = options
  const [status, setStatus] = useState<SyncStatus>('synced')
  const [pendingCount, setPendingCount] = useState(0)
  const [viewerDataStale, setViewerDataStale] = useState(false)

  const refresh = useCallback(async () => {
    const [pending, stored, needsReview, assumesRunning] = await Promise.all([
      countPendingMutations(),
      getStoredSyncStatus(),
      hasNeedsReviewInSessions(),
      ownerId ? hasActiveSessionForOwner(ownerId) : Promise.resolve(false),
    ])
    setPendingCount(pending)
    setStatus(
      resolveSyncStatus({
        online: typeof navigator !== 'undefined' ? navigator.onLine : true,
        pendingCount: pending,
        storedStatus: stored,
        hasNeedsReviewSessions: needsReview,
      }),
    )
    const health = getRealtimeHealth()
    setViewerDataStale(
      isViewer &&
        computeViewerStale(health, assumesRunning),
    )
  }, [ownerId, isViewer])

  useEffect(() => {
    void refresh()
    const id = window.setInterval(() => void refresh(), pollMs)
    const onOnline = () => void refresh()
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOnline)
    const unsubHealth = subscribeRealtimeHealth(() => {
      void refresh()
    })
    return () => {
      window.clearInterval(id)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOnline)
      unsubHealth()
    }
  }, [refresh, pollMs])

  return { status, pendingCount, viewerDataStale, refresh }
}
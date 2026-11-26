import { useCallback, useEffect, useState } from 'react'
import { getDb } from '../lib/idb/db'
import {
  getStoredSyncStatus,
  type SyncStatus,
} from '../lib/idb/queue'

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

export function useSyncStatus(pollMs = 3000) {
  const [status, setStatus] = useState<SyncStatus>('synced')
  const [pendingCount, setPendingCount] = useState(0)

  const refresh = useCallback(async () => {
    const [pending, stored, needsReview] = await Promise.all([
      countPendingMutations(),
      getStoredSyncStatus(),
      hasNeedsReviewInSessions(),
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
  }, [])

  useEffect(() => {
    void refresh()
    const id = window.setInterval(() => void refresh(), pollMs)
    const onOnline = () => void refresh()
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOnline)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOnline)
    }
  }, [refresh, pollMs])

  return { status, pendingCount, refresh }
}
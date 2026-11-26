import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import { getDb } from '../idb/db'
import type { SupabaseRpcClient } from '../idb/queue'
import type { Session } from '../session/types'
import { createBrowserClient, createSyncClient, isSupabaseConfigured } from './client'
import { isRpcSessionRow, mapSessionFromRow } from './mappers'
import { reconcileSessions, syncPendingMutations } from './sync'

export const REALTIME_STALE_MS = 30_000

export type RealtimeChannelState = 'connected' | 'disconnected' | 'unavailable'

export type RealtimeHealth = {
  channelState: RealtimeChannelState
  disconnectedAt: number | null
}

type HealthListener = (health: RealtimeHealth) => void

let currentHealth: RealtimeHealth = {
  channelState: 'unavailable',
  disconnectedAt: null,
}

const healthListeners = new Set<HealthListener>()

function emitHealth(next: RealtimeHealth) {
  currentHealth = next
  healthListeners.forEach((l) => l(currentHealth))
}

export function getRealtimeHealth(): RealtimeHealth {
  return currentHealth
}

export function subscribeRealtimeHealth(listener: HealthListener): () => void {
  healthListeners.add(listener)
  listener(currentHealth)
  return () => {
    healthListeners.delete(listener)
  }
}

export function computeViewerStale(
  health: RealtimeHealth,
  assumesRunning: boolean,
  now = Date.now(),
): boolean {
  if (!assumesRunning) return false
  if (health.channelState !== 'disconnected') return false
  if (!health.disconnectedAt) return false
  return now - health.disconnectedAt >= REALTIME_STALE_MS
}

export type MergeRealtimeResult = { kind: 'updated'; session: Session } | { kind: 'removed'; id: string }

export async function applyRealtimeRecordToIdb(
  record: unknown,
  db: Awaited<ReturnType<typeof getDb>>,
): Promise<MergeRealtimeResult | null> {
  if (!record || typeof record !== 'object') return null
  const partial = record as Record<string, unknown>
  const id = typeof partial.id === 'string' ? partial.id : null
  if (!id) return null

  if (isRpcSessionRow(record)) {
    const session = mapSessionFromRow(record)
    await db.put('sessions', session)
    return { kind: 'updated', session }
  }

  const existing = await db.get('sessions', id)
  const deletedAt =
    typeof partial.deleted_at === 'string'
      ? partial.deleted_at
      : new Date().toISOString()

  if (existing) {
    const tombstone: Session = {
      ...existing,
      deletedAt,
      updatedAt: deletedAt,
    }
    await db.put('sessions', tombstone)
    return { kind: 'updated', session: tombstone }
  }

  await db.delete('sessions', id)
  return { kind: 'removed', id }
}

/** Merge or tombstone/delete in IDB; returns whether local store changed. */
export async function mergeRealtimeRecord(record: unknown): Promise<boolean> {
  if (!record || typeof record !== 'object') return false
  const id = (record as Record<string, unknown>).id
  if (typeof id !== 'string') return false
  const db = await getDb()
  const result = await applyRealtimeRecordToIdb(record, db)
  return result !== null
}

export type RunFullSyncOptions = {
  ownerId: string
  rpcClient?: SupabaseRpcClient | null
  since?: string | null
}

export async function runFullSync(options: RunFullSyncOptions): Promise<void> {
  const client = options.rpcClient ?? createSyncClient()
  if (!client) return
  await syncPendingMutations(client)
  await reconcileSessions(client, options.since ?? null)
}

export function attachReconcileLifecycle(reconcile: () => void): () => void {
  if (typeof window === 'undefined') return () => {}

  const onOnline = () => reconcile()
  const onVisibility = () => {
    if (document.visibilityState === 'visible') reconcile()
  }

  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisibility)

  return () => {
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}

export type SessionsRealtimeDeps = {
  getClient: () => SupabaseClient | null
  getSyncClient: () => SupabaseRpcClient | null
  isConfigured: () => boolean
  runSync: (opts: RunFullSyncOptions) => Promise<void>
  mergeRecord: (record: unknown) => Promise<boolean>
  attachLifecycle: (reconcile: () => void) => () => void
}

const defaultDeps = (): SessionsRealtimeDeps => ({
  getClient: createBrowserClient,
  getSyncClient: createSyncClient,
  isConfigured: () => isSupabaseConfigured(),
  runSync: runFullSync,
  mergeRecord: mergeRealtimeRecord,
  attachLifecycle: attachReconcileLifecycle,
})

type OwnerSubscription = {
  refcount: number
  listeners: Set<() => void>
  teardown: () => void
}

const ownerSubscriptions = new Map<string, OwnerSubscription>()

function setChannelHealth(
  state: RealtimeChannelState,
  disconnectedAt: number | null,
): void {
  emitHealth({ channelState: state, disconnectedAt })
}

function handleRealtimeSubscribeStatus(
  _ownerId: string,
  status: string,
  reconcile: () => void,
): void {
  if (status === 'SUBSCRIBED') {
    const wasDisconnected = currentHealth.channelState === 'disconnected'
    setChannelHealth('connected', null)
    if (wasDisconnected) reconcile()
    return
  }
  if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
    setChannelHealth('disconnected', currentHealth.disconnectedAt ?? Date.now())
  }
}

function createOwnerChannel(
  ownerId: string,
  deps: SessionsRealtimeDeps,
  notify: () => void,
): () => void {
  const client = deps.getClient()
  if (!client) {
    setChannelHealth('unavailable', null)
    return () => {}
  }

  const reconcile = () => {
    void deps.runSync({ ownerId, rpcClient: deps.getSyncClient() }).then(notify)
  }

  void deps.runSync({ ownerId, rpcClient: deps.getSyncClient() }).then(notify)

  const channel: RealtimeChannel = client
    .channel(`sessions:${ownerId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'sessions',
        filter: `user_id=eq.${ownerId}`,
      },
      (payload) => {
        const record =
          payload.eventType === 'DELETE' ? payload.old : payload.new
        void deps.mergeRecord(record).then((changed) => {
          if (changed) notify()
        })
      },
    )
    .subscribe((status) => {
      handleRealtimeSubscribeStatus(ownerId, status, reconcile)
    })

  const lifecycleCleanup = deps.attachLifecycle(reconcile)

  return () => {
    lifecycleCleanup()
    void client.removeChannel(channel)
    setChannelHealth('unavailable', null)
  }
}

/** Ref-counted Realtime subscription + reconcile lifecycle for a tracker owner. */
export function watchSessionsRealtime(
  ownerId: string,
  onUpdated: () => void,
  depsOverride?: Partial<SessionsRealtimeDeps>,
): () => void {
  const deps = { ...defaultDeps(), ...depsOverride }

  if (!ownerId || !deps.isConfigured()) {
    setChannelHealth('unavailable', null)
    return () => {}
  }

  let sub = ownerSubscriptions.get(ownerId)
  if (!sub) {
    const listeners = new Set<() => void>()
    const notify = () => listeners.forEach((l) => l())
    const teardown = createOwnerChannel(ownerId, deps, notify)
    sub = { refcount: 0, listeners, teardown }
    ownerSubscriptions.set(ownerId, sub)
  }

  sub.listeners.add(onUpdated)
  sub.refcount += 1

  return () => {
    const current = ownerSubscriptions.get(ownerId)
    if (!current) return
    current.listeners.delete(onUpdated)
    current.refcount -= 1
    if (current.refcount <= 0) {
      current.teardown()
      ownerSubscriptions.delete(ownerId)
    }
  }
}

/** Reset module state — unit tests only. */
export function resetSessionsRealtimeForTests(): void {
  for (const sub of ownerSubscriptions.values()) {
    sub.teardown()
  }
  ownerSubscriptions.clear()
  emitHealth({ channelState: 'unavailable', disconnectedAt: null })
}
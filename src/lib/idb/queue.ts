import { getDb } from './db'
import { isRpcSessionRow, mapSessionFromRow, type RpcSessionRow } from '../supabase/mappers'
import type { Session } from '../session/types'

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'needs_review'

export type MutationType =
  | 'start_session'
  | 'stop_session'
  | 'upsert_session'
  | 'soft_delete_session'

export type MutationStatus = 'pending' | 'acked'

export type StartSessionPayload = {
  sessionId: string
  startedAt: string
  /** Owner tracker id (auth user for Player). Used for optimistic IDB row. */
  userId?: string
}

export type StopSessionPayload = {
  sessionId: string
  endedAt: string
  version: number
}

export type UpsertSessionPayload = {
  sessionId: string
  startedAt: string
  endedAt: string | null
  version?: number
  userId?: string
}

export type SoftDeleteSessionPayload = {
  sessionId: string
  version: number
}

export type MutationPayload =
  | StartSessionPayload
  | StopSessionPayload
  | UpsertSessionPayload
  | SoftDeleteSessionPayload

export interface Mutation {
  id: string
  type: MutationType
  payload: MutationPayload
  clientTimestamp: number
  status: MutationStatus
}

export type SyncResult = {
  status: SyncStatus
  applied: number
  needsReviewSessionIds?: string[]
}

export type SupabaseRpcClient = {
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): Promise<{ data: unknown; error: { message: string } | null }>
}

export interface QueueDeps {
  listPendingMutations(): Promise<Mutation[]>
  putMutation(m: Mutation): Promise<void>
  putSession(s: Session): Promise<void>
  getSession(id: string): Promise<Session | undefined>
  deleteSession(id: string): Promise<void>
  setSyncStatus(status: SyncStatus): Promise<void>
  getSessions(): Map<string, Session>
}

export async function createIdbQueueDeps(): Promise<QueueDeps> {
  const db = await getDb()
  return {
    async listPendingMutations() {
      const all = await db.getAll('mutations')
      return all
        .filter((m) => m.status === 'pending')
        .sort((a, b) => a.clientTimestamp - b.clientTimestamp)
    },
    async putMutation(m) {
      await db.put('mutations', m)
    },
    async putSession(s) {
      await db.put('sessions', s)
    },
    async getSession(id) {
      const s = await db.get('sessions', id)
      return s ?? undefined
    },
    async deleteSession(id) {
      await db.delete('sessions', id)
    },
    async setSyncStatus(status) {
      await db.put('meta', status, 'syncStatus')
    },
    getSessions() {
      throw new Error('getSessions is only for in-memory test deps')
    },
  }
}

function sessionIdFromMutation(m: Mutation): string {
  return (m.payload as { sessionId: string }).sessionId
}

/** Local session snapshot so the UI can read IDB immediately before flush. */
function optimisticSessionFromMutation(m: Mutation, existing?: Session): Session | null {
  const ts = new Date(m.clientTimestamp).toISOString()
  switch (m.type) {
    case 'start_session': {
      const p = m.payload as StartSessionPayload
      return {
        id: p.sessionId,
        userId: p.userId ?? existing?.userId ?? '',
        startedAt: p.startedAt,
        endedAt: null,
        createdAt: existing?.createdAt ?? p.startedAt,
        updatedAt: ts,
        deletedAt: null,
        version: existing?.version ?? 1,
        needsReview: false,
      }
    }
    case 'stop_session': {
      const p = m.payload as StopSessionPayload
      if (!existing) return null
      return {
        ...existing,
        endedAt: p.endedAt,
        version: p.version,
        updatedAt: ts,
      }
    }
    case 'upsert_session': {
      const p = m.payload as UpsertSessionPayload
      return {
        id: p.sessionId,
        userId: p.userId ?? existing?.userId ?? '',
        startedAt: p.startedAt,
        endedAt: p.endedAt,
        createdAt: existing?.createdAt ?? p.startedAt,
        updatedAt: ts,
        deletedAt: existing?.deletedAt ?? null,
        version: p.version ?? existing?.version ?? 0,
        needsReview: false,
      }
    }
    case 'soft_delete_session': {
      const p = m.payload as SoftDeleteSessionPayload
      if (!existing) return null
      return {
        ...existing,
        deletedAt: ts,
        version: p.version,
        updatedAt: ts,
      }
    }
    default:
      return null
  }
}

export async function enqueueMutationWithDeps(m: Mutation, deps: QueueDeps): Promise<void> {
  await deps.putMutation({ ...m, status: m.status ?? 'pending' })
  const existing = await deps.getSession(sessionIdFromMutation(m))
  const optimistic = optimisticSessionFromMutation(m, existing)
  if (optimistic) {
    await deps.putSession(optimistic)
  }
}

export async function enqueueMutation(m: Mutation): Promise<void> {
  await enqueueMutationWithDeps(m, await createIdbQueueDeps())
}

export async function applyCanonicalSessionsWithDeps(
  sessions: Session[],
  deps: QueueDeps,
): Promise<void> {
  for (const s of sessions) {
    await deps.putSession(s)
  }
}

export async function applyCanonicalSessions(sessions: Session[]): Promise<void> {
  await applyCanonicalSessionsWithDeps(sessions, await createIdbQueueDeps())
}

function rpcArgsForMutation(m: Mutation): { fn: string; args: Record<string, unknown> } {
  switch (m.type) {
    case 'start_session': {
      const p = m.payload as StartSessionPayload
      return {
        fn: 'start_session',
        args: { p_id: p.sessionId, p_started_at: p.startedAt },
      }
    }
    case 'stop_session': {
      const p = m.payload as StopSessionPayload
      return {
        fn: 'stop_session',
        args: { p_id: p.sessionId, p_ended_at: p.endedAt, p_version: p.version },
      }
    }
    case 'upsert_session': {
      const p = m.payload as UpsertSessionPayload
      const args: Record<string, unknown> = {
        p_id: p.sessionId,
        p_started_at: p.startedAt,
        p_ended_at: p.endedAt,
      }
      if (p.version !== undefined) {
        args.p_version = p.version
      }
      return { fn: 'upsert_session', args }
    }
    case 'soft_delete_session': {
      const p = m.payload as SoftDeleteSessionPayload
      return {
        fn: 'soft_delete_session',
        args: { p_id: p.sessionId, p_version: p.version },
      }
    }
    default: {
      const _exhaustive: never = m.type
      throw new Error(`unknown mutation type: ${_exhaustive}`)
    }
  }
}

async function applyRpcSession(deps: QueueDeps, data: unknown): Promise<Session | null> {
  if (!isRpcSessionRow(data)) return null
  const session = mapSessionFromRow(data as RpcSessionRow)
  await deps.putSession(session)
  return session
}

function isTransientRpcError(message: string): boolean {
  const m = message.toLowerCase()
  return (
    m.includes('failed to fetch') ||
    m.includes('network') ||
    m.includes('timeout') ||
    m.includes('connection') ||
    m.includes('econnreset') ||
    m.includes('fetch error')
  )
}

async function refreshMutationVersionFromLocal(m: Mutation, deps: QueueDeps): Promise<Mutation> {
  const local = await deps.getSession(sessionIdFromMutation(m))
  if (!local) return m
  switch (m.type) {
    case 'stop_session': {
      const p = m.payload as StopSessionPayload
      return { ...m, payload: { ...p, version: local.version } }
    }
    case 'soft_delete_session': {
      const p = m.payload as SoftDeleteSessionPayload
      return { ...m, payload: { ...p, version: local.version } }
    }
    case 'upsert_session': {
      const p = m.payload as UpsertSessionPayload
      if (p.version !== undefined) {
        return { ...m, payload: { ...p, version: local.version } }
      }
      return m
    }
    default:
      return m
  }
}

async function remapPendingMutationsSessionId(
  deps: QueueDeps,
  fromId: string,
  toId: string,
): Promise<void> {
  const pending = await deps.listPendingMutations()
  for (const m of pending) {
    if (sessionIdFromMutation(m) !== fromId) continue
    const payload = m.payload as { sessionId: string }
    await deps.putMutation({
      ...m,
      payload: { ...payload, sessionId: toId } as MutationPayload,
    })
  }
}

async function resolveStartSessionJoin(
  deps: QueueDeps,
  mutation: Mutation,
  canonical: Session,
): Promise<void> {
  if (mutation.type !== 'start_session') return
  const optimisticId = (mutation.payload as StartSessionPayload).sessionId
  if (optimisticId === canonical.id) return
  await deps.deleteSession(optimisticId)
  await remapPendingMutationsSessionId(deps, optimisticId, canonical.id)
}

let flushInFlight: Promise<SyncResult> | null = null

export async function flushQueueWithDeps(
  client: SupabaseRpcClient,
  deps: QueueDeps,
): Promise<SyncResult> {
  await deps.setSyncStatus('syncing')
  const initialPending = await deps.listPendingMutations()
  if (initialPending.length === 0) {
    await deps.setSyncStatus('synced')
    return { status: 'synced', applied: 0 }
  }

  let applied = 0
  const needsReviewSessionIds: string[] = []

  while (true) {
    const pending = await deps.listPendingMutations()
    const mutation = pending[0]
    if (!mutation) break
    const effective = await refreshMutationVersionFromLocal(mutation, deps)
    const { fn, args } = rpcArgsForMutation(effective)
    const { data, error } = await client.rpc(fn, args)

    if (error) {
      if (isTransientRpcError(error.message)) {
        await deps.setSyncStatus('offline')
        return { status: 'offline', applied }
      }
      await deps.putMutation({ ...mutation, status: 'acked' })
      applied += 1
      continue
    }

    if (!isRpcSessionRow(data)) {
      await deps.putMutation({ ...mutation, status: 'acked' })
      applied += 1
      continue
    }

    const session = await applyRpcSession(deps, data)
    if (!session) {
      await deps.putMutation({ ...mutation, status: 'acked' })
      applied += 1
      continue
    }

    await resolveStartSessionJoin(deps, mutation, session)

    if (session.needsReview) {
      needsReviewSessionIds.push(session.id)
      await deps.putMutation({ ...mutation, status: 'acked' })
      applied += 1
      continue
    }

    await deps.putMutation({ ...mutation, status: 'acked' })
    applied += 1
  }

  const status: SyncStatus =
    needsReviewSessionIds.length > 0 ? 'needs_review' : 'synced'
  await deps.setSyncStatus(status)

  return {
    status,
    applied,
    needsReviewSessionIds: needsReviewSessionIds.length ? needsReviewSessionIds : undefined,
  }
}

export async function flushQueue(client: SupabaseRpcClient): Promise<SyncResult> {
  if (flushInFlight) return flushInFlight
  flushInFlight = (async () => {
    try {
      return await flushQueueWithDeps(client, await createIdbQueueDeps())
    } finally {
      flushInFlight = null
    }
  })()
  return flushInFlight
}

export async function getStoredSyncStatus(): Promise<SyncStatus> {
  const db = await getDb()
  const v = await db.get('meta', 'syncStatus')
  if (v === 'synced' || v === 'syncing' || v === 'offline' || v === 'needs_review') {
    return v
  }
  return 'synced'
}